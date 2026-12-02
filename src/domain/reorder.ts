import type { Container, ContainerLot, ContainerPurchaseOption, Formula, Ingredient, IngredientLot, MeasureUnit, PurchaseOption, Supplier } from "../types";
import { isExpiredOn } from "./batch";
import { minStockGrams, optionGrams, packPhrase } from "./catalog";
import { round, todayISO } from "./format";
import { latestVersion } from "./versions";
import { scaleFormula } from "./scale";
import { quoteShipping, type ShippingQuote } from "./suppliers";
import { densityGPerMl } from "./units";

export interface PlannedBatch {
  formulaId: string;
  versionId?: string;
  mode: "weight" | "count";
  /** Batch weight in grams when mode is weight. */
  weightG: number;
  containerId: string | null;
  containerCount: number;
  overagePct: number;
  /** How many times this batch is made. */
  count: number;
}

export interface PackOffer {
  id: string;
  supplierId: string;
  grams: number;
  priceUSD: number;
  sizeValue: number;
  sizeUnit: MeasureUnit;
  url: string;
  /** How the pack reads to the owner, e.g. "1 lb" or "48-pack". Falls back to size and unit. */
  label?: string;
}

export interface PackLine {
  optionId: string;
  supplierId: string;
  qty: number;
  gramsEach: number;
  priceEach: number;
  sizeValue: number;
  sizeUnit: MeasureUnit;
  url: string;
  label?: string;
}

/** Display name for a pack: "1 lb", "48-pack". */
export function packLabel(pack: { sizeValue: number; sizeUnit: MeasureUnit; label?: string }): string {
  return pack.label || packPhrase(pack.sizeValue, pack.sizeUnit);
}

export interface PackSolution {
  lines: PackLine[];
  purchasedG: number;
  usableG: number;
  priceUSD: number;
  costPerUsableG: number | null;
}

/**
 * Grams to buy for one material.
 *
 * required = max(plannedDemand, plannedDemand + minStock) - onHand, floored at 0.
 * "max(plannedDemand, minStock gap) - onHand" is ambiguous about whether the gap
 * already subtracts on-hand stock, so this is the explicit form. When minStock is
 * non-negative it equals max(0, plannedDemand + minStock - onHand): buy enough that
 * stock left after the planned batches is at least minStock.
 */
export function requiredPurchaseGrams(plannedDemand: number, minStock: number, onHand: number): number {
  const demand = Number.isFinite(plannedDemand) ? plannedDemand : 0;
  const stock = Number.isFinite(minStock) ? minStock : 0;
  const have = Number.isFinite(onHand) ? onHand : 0;
  const target = Math.max(demand, demand + stock);
  return Math.max(0, target - have);
}

/**
 * Grams the plan can consume before a pack expires.
 * The planned demand is spread across the horizon, then extended at that rate for the shelf life.
 * Null means shelf life is unknown (or there is no rate): treat every purchased gram as usable.
 */
export function consumableGrams(plannedDemandG: number, shelfLifeMonths: number | null, horizonMonths: number): number | null {
  if (shelfLifeMonths == null) return null;
  if (!(plannedDemandG > 0) || !(horizonMonths > 0) || !Number.isFinite(shelfLifeMonths)) return null;
  return (plannedDemandG / horizonMonths) * Math.max(0, shelfLifeMonths);
}

/** Container packs as offers: "grams" is the container count, so the same pack search works on units. */
export function offersFromContainerOptions(options: ContainerPurchaseOption[]): PackOffer[] {
  return options
    .filter((option) => option.packQty > 0 && Number.isFinite(option.priceUSD) && option.priceUSD >= 0)
    .map((option) => ({
      id: option.id,
      supplierId: option.supplierId,
      grams: option.packQty,
      priceUSD: option.priceUSD,
      sizeValue: option.packQty,
      sizeUnit: "g" as MeasureUnit,
      url: option.url,
      label: `${option.packQty}-pack${option.notes ? ` (${option.notes.split(/[,.;]/)[0].trim()})` : ""}`,
    }));
}

/** First clause of a pack note without prices, short enough for a label: "Certified Organic Naturally Refined". */
export function shortNote(notes: string | undefined): string {
  const text = (notes ?? "")
    .replace(/\(.*?\)/g, "")
    .replace(/\$[\d.,]+(\/\w+)?/g, "")
    .split(/[.;]/)[0]
    .replace(/\s+/g, " ")
    .trim();
  return text.length > 36 ? `${text.slice(0, 35).trim()}…` : text;
}

export function offersFromOptions(options: PurchaseOption[], density = 1): PackOffer[] {
  // Two packs of the same size from one supplier are different grades; name the grade so they can be told apart.
  const sameSize = new Map<string, number>();
  for (const option of options) {
    const key = `${option.supplierId}|${option.sizeValue}|${option.sizeUnit}`;
    sameSize.set(key, (sameSize.get(key) ?? 0) + 1);
  }
  return options
    .map((option) => ({
      id: option.id,
      supplierId: option.supplierId,
      grams: optionGrams(option, density),
      priceUSD: option.priceUSD,
      sizeValue: option.sizeValue,
      sizeUnit: option.sizeUnit,
      url: option.url,
      label:
        (sameSize.get(`${option.supplierId}|${option.sizeValue}|${option.sizeUnit}`) ?? 0) > 1 && shortNote(option.notes)
          ? `${packPhrase(option.sizeValue, option.sizeUnit)} · ${shortNote(option.notes)}`
          : packPhrase(option.sizeValue, option.sizeUnit),
    }))
    .filter((offer) => offer.grams > 0 && Number.isFinite(offer.priceUSD) && offer.priceUSD >= 0);
}

function usableOf(purchasedG: number, consumableG: number | null): number {
  if (consumableG == null) return purchasedG;
  return Math.min(purchasedG, Math.max(0, consumableG));
}

function betterSolution(candidate: PackSolution, best: PackSolution): boolean {
  const score = (solution: PackSolution) => solution.costPerUsableG ?? Number.POSITIVE_INFINITY;
  const candidateScore = score(candidate);
  const bestScore = score(best);
  if (candidateScore < bestScore - 1e-9) return true;
  if (candidateScore > bestScore + 1e-9) return false;
  if (candidate.priceUSD < best.priceUSD - 1e-6) return true;
  if (candidate.priceUSD > best.priceUSD + 1e-6) return false;
  const packs = (solution: PackSolution) => solution.lines.reduce((sum, line) => sum + line.qty, 0);
  return packs(candidate) < packs(best);
}

/**
 * Pack mix that covers `requiredG` at the lowest price per usable gram.
 * Mixed sizes and multiple packs are allowed. The search is bounded by pack count.
 */
export function choosePacks(offers: PackOffer[], requiredG: number, consumableG: number | null): PackSolution | null {
  if (!(requiredG > 0.0005)) {
    return { lines: [], purchasedG: 0, usableG: 0, priceUSD: 0, costPerUsableG: null };
  }
  const viable = offers.filter((offer) => offer.grams > 0);
  if (!viable.length) return null;
  const ceiling = consumableG == null ? requiredG : Math.max(requiredG, consumableG);
  let pool = viable.map((offer) => ({
    offer,
    maxQty: Math.min(8, Math.max(1, Math.ceil((ceiling - 1e-9) / offer.grams))),
  }));
  const space = pool.reduce((count, item) => count * (item.maxQty + 1), 1);
  if (space > 20000) {
    const solo = (item: (typeof pool)[number]) => {
      const qty = Math.max(1, Math.ceil((requiredG - 1e-9) / item.offer.grams));
      const purchased = qty * item.offer.grams;
      const usable = usableOf(purchased, consumableG);
      return usable > 0 ? (qty * item.offer.priceUSD) / usable : Number.POSITIVE_INFINITY;
    };
    pool = [...pool].sort((a, b) => solo(a) - solo(b)).slice(0, 4);
  }

  let best: PackSolution | null = null;
  // The mixed search caps each pack at 8. A single pack size bought as many times as needed
  // is always a valid answer, so start from the best of those; a large need is never "uncovered".
  for (const offer of viable) {
    const qty = Math.max(1, Math.ceil((requiredG - 1e-9) / offer.grams));
    const solo = soloSolution(offer, qty, consumableG);
    if (!best || betterSolution(solo, best)) best = solo;
  }
  const counts = pool.map(() => 0);
  const consider = () => {
    let purchasedG = 0;
    let priceUSD = 0;
    const lines: PackLine[] = [];
    counts.forEach((qty, index) => {
      if (qty <= 0) return;
      const offer = pool[index].offer;
      purchasedG += qty * offer.grams;
      priceUSD += qty * offer.priceUSD;
      lines.push({
        optionId: offer.id,
        supplierId: offer.supplierId,
        qty,
        gramsEach: offer.grams,
        priceEach: offer.priceUSD,
        sizeValue: offer.sizeValue,
        sizeUnit: offer.sizeUnit,
        url: offer.url,
        label: offer.label,
      });
    });
    if (purchasedG + 1e-6 < requiredG) return;
    const usableG = usableOf(purchasedG, consumableG);
    const solution: PackSolution = {
      lines,
      purchasedG,
      usableG,
      priceUSD,
      costPerUsableG: usableG > 0 ? priceUSD / usableG : null,
    };
    if (!best || betterSolution(solution, best)) best = solution;
  };
  const walk = (index: number) => {
    if (index === pool.length) {
      consider();
      return;
    }
    for (let qty = 0; qty <= pool[index].maxQty; qty += 1) {
      counts[index] = qty;
      walk(index + 1);
    }
  };
  walk(0);
  return best;
}

function soloSolution(offer: PackOffer, qty: number, consumableG: number | null): PackSolution {
  const purchasedG = qty * offer.grams;
  const priceUSD = qty * offer.priceUSD;
  const usableG = usableOf(purchasedG, consumableG);
  return {
    lines: [
      {
        optionId: offer.id,
        supplierId: offer.supplierId,
        qty,
        gramsEach: offer.grams,
        priceEach: offer.priceUSD,
        sizeValue: offer.sizeValue,
        sizeUnit: offer.sizeUnit,
        url: offer.url,
        label: offer.label,
      },
    ],
    purchasedG,
    usableG,
    priceUSD,
    costPerUsableG: usableG > 0 ? priceUSD / usableG : null,
  };
}

export function packWarnings(offers: PackOffer[], chosen: PackSolution, consumableG: number | null, shelfLifeMonths: number | null): string[] {
  if (shelfLifeMonths == null || consumableG == null) return [];
  const warnings: string[] = [];
  if (chosen.purchasedG > consumableG + 0.05) {
    warnings.push(
      `${round(chosen.purchasedG - consumableG, 1)} g of this purchase expires before the planned rate can use it.`,
    );
  }
  const chosenIds = new Set(chosen.lines.map((line) => line.optionId));
  const largestChosen = chosen.lines.reduce((max, line) => Math.max(max, line.gramsEach), 0);
  let larger: PackOffer | null = null;
  for (const offer of offers) {
    if (chosenIds.has(offer.id) || offer.grams <= largestChosen + 0.05 || offer.grams <= consumableG + 0.05) continue;
    if (!larger || offer.priceUSD / offer.grams < larger.priceUSD / larger.grams) larger = offer;
  }
  if (larger) warnings.push(`A larger ${packLabel(larger)} pack would expire before it is used up.`);
  return warnings;
}

export function demandByIngredient(
  formulas: Formula[],
  containers: Container[],
  plans: PlannedBatch[],
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const plan of plans) {
    const formula = formulas.find((item) => item.id === plan.formulaId);
    if (!formula) continue;
    const version = (plan.versionId ? formula.versions.find((item) => item.id === plan.versionId) : null) ?? latestVersion(formula);
    if (!version) continue;
    const containerId = plan.containerId ?? version.defaultContainerId;
    const container = containers.find((item) => item.id === containerId);
    const times = Math.max(0, Math.floor(plan.count));
    if (times === 0) continue;
    const scaled = scaleFormula(version.ingredients, {
      mode: plan.mode,
      weightValue: plan.mode === "weight" ? plan.weightG : 0,
      weightUnit: "g",
      containerCount: plan.mode === "count" ? plan.containerCount : 0,
      fillG: container?.approxFillG ?? 0,
      overagePct: plan.overagePct,
    });
    for (const line of scaled.lines) {
      totals.set(line.ingredientId, (totals.get(line.ingredientId) ?? 0) + line.grams * times);
    }
  }
  return totals;
}

export interface OrderLine {
  ingredientId: string;
  ingredientName: string;
  optionId: string;
  supplierId: string;
  qty: number;
  sizeValue: number;
  sizeUnit: MeasureUnit;
  priceEach: number;
  lineTotal: number;
  url: string;
  label?: string;
}

export interface SupplierOrder {
  supplierId: string;
  supplierName: string;
  lines: OrderLine[];
  subtotal: number;
  /** Null when shipping is unknown and no estimate is stored. */
  shipping: number | null;
  shippingEstimated: boolean;
  shippingUnknown: boolean;
  handling: number;
  total: number;
}

export interface ConsolidationSuggestion {
  kind: "move" | "bump";
  ingredientId: string;
  message: string;
  extraCost: number;
  shippingSaved: number;
  netSavings: number;
}

export interface MaterialRecommendation {
  /** Ingredient id, or `container:<id>` for packaging. Used as the material's key everywhere in the plan. */
  ingredientId: string;
  kind: "ingredient" | "container";
  /** The ingredient or container id without the prefix. */
  itemId: string;
  /** For containers every amount below is a count of containers, not grams. */
  ingredientName: string;
  plannedDemandG: number;
  minStockG: number;
  /** Unexpired stock only. Expired grams cannot be used, so they never reduce what to buy. */
  onHandG: number;
  expiredG: number;
  requiredG: number;
  purchasedG: number;
  usableG: number;
  priceUSD: number;
  costPerUsableG: number | null;
  lines: PackLine[];
  warnings: string[];
  uncovered: boolean;
  /** True when the owner picked the packs; false when the planner did. */
  overridden: boolean;
  /** The planner's own pick, so the page can offer it back after an override. */
  auto: PackSolution | null;
}

/** One pack in a manual choice. A null qty scales with the need: just enough of this pack to cover what the other lines leave. */
export interface PackOverrideLine {
  optionId: string;
  qty: number | null;
}

/** Manual pack choices keyed by material key (ingredient id, or `container:<id>`). */
export type PackOverrides = Record<string, PackOverrideLine[]>;

export function containerKey(containerId: string): string {
  return `container:${containerId}`;
}

/**
 * Turn a manual choice into packs. Fixed quantities are kept as typed. Auto lines cover the rest of the need,
 * all of it on the largest auto pack, so a bigger plan buys more of the chosen size without re-picking it.
 */
export function resolveOverride(offers: PackOffer[], lines: PackOverrideLine[], requiredG: number, consumableG: number | null): PackSolution | null {
  const byId = new Map(offers.map((offer) => [offer.id, offer]));
  const valid = lines.filter((line) => byId.has(line.optionId));
  if (!valid.length) return null;
  const counts = new Map<string, number>();
  let fixedG = 0;
  for (const line of valid) {
    if (line.qty == null) continue;
    const qty = Math.max(0, Math.floor(line.qty));
    counts.set(line.optionId, (counts.get(line.optionId) ?? 0) + qty);
    fixedG += qty * (byId.get(line.optionId) as PackOffer).grams;
  }
  const autos = valid.filter((line) => line.qty == null).map((line) => byId.get(line.optionId) as PackOffer);
  const remaining = requiredG - fixedG;
  if (autos.length && remaining > 0.0005) {
    const largest = autos.reduce((best, offer) => (offer.grams > best.grams ? offer : best), autos[0]);
    counts.set(largest.id, (counts.get(largest.id) ?? 0) + Math.ceil((remaining - 1e-9) / largest.grams));
  }
  const packLines: PackLine[] = [];
  let purchasedG = 0;
  let priceUSD = 0;
  for (const [optionId, qty] of counts) {
    if (qty <= 0) continue;
    const offer = byId.get(optionId) as PackOffer;
    purchasedG += qty * offer.grams;
    priceUSD += qty * offer.priceUSD;
    packLines.push({
      optionId,
      supplierId: offer.supplierId,
      qty,
      gramsEach: offer.grams,
      priceEach: offer.priceUSD,
      sizeValue: offer.sizeValue,
      sizeUnit: offer.sizeUnit,
      url: offer.url,
      label: offer.label,
    });
  }
  const usableG = usableOf(purchasedG, consumableG);
  return { lines: packLines, purchasedG, usableG, priceUSD, costPerUsableG: usableG > 0 ? priceUSD / usableG : null };
}

/** Containers each planned batch fills, by container id. */
export function demandByContainer(formulas: Formula[], containers: Container[], plans: PlannedBatch[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const plan of plans) {
    const formula = formulas.find((item) => item.id === plan.formulaId);
    if (!formula) continue;
    const version = (plan.versionId ? formula.versions.find((item) => item.id === plan.versionId) : null) ?? latestVersion(formula);
    if (!version) continue;
    const containerId = plan.containerId ?? version.defaultContainerId;
    const container = containers.find((item) => item.id === containerId);
    const times = Math.max(0, Math.floor(plan.count));
    if (!container || times === 0) continue;
    const scaled = scaleFormula([], {
      mode: plan.mode,
      weightValue: plan.mode === "weight" ? plan.weightG : 0,
      weightUnit: "g",
      containerCount: plan.mode === "count" ? plan.containerCount : 0,
      fillG: container.approxFillG,
      overagePct: plan.overagePct,
    });
    totals.set(container.id, (totals.get(container.id) ?? 0) + scaled.units * times);
  }
  return totals;
}

export interface ReorderPlan {
  horizonMonths: number;
  materials: MaterialRecommendation[];
  orders: SupplierOrder[];
  grandTotal: number;
  shippingTotal: number;
  /** True when at least one supplier's shipping was left out of the totals. */
  shippingUnknown: boolean;
  baselineTotal: number;
  savings: number;
  suggestions: ConsolidationSuggestion[];
}

function supplierById(suppliers: Supplier[], id: string): Supplier {
  return (
    suppliers.find((supplier) => supplier.id === id) ?? {
      id,
      name: id || "Supplier",
      // Not in the supplier list, so its shipping is unknown rather than free.
      flatShippingUSD: null,
      freeShippingThresholdUSD: null,
      handlingFeeUSD: 0,
      userShippingEstimateUSD: null,
      notes: "",
      sourceUrl: "",
    }
  );
}

function linesFromSolution(ingredientId: string, ingredientName: string, solution: PackSolution): OrderLine[] {
  return solution.lines.map((line) => ({
    ingredientId,
    ingredientName,
    optionId: line.optionId,
    supplierId: line.supplierId,
    qty: line.qty,
    sizeValue: line.sizeValue,
    sizeUnit: line.sizeUnit,
    priceEach: line.priceEach,
    lineTotal: line.qty * line.priceEach,
    url: line.url,
    label: line.label,
  }));
}

export function groupSupplierOrders(lines: OrderLine[], suppliers: Supplier[]): SupplierOrder[] {
  const grouped = new Map<string, OrderLine[]>();
  for (const line of lines) {
    const list = grouped.get(line.supplierId) ?? [];
    list.push(line);
    grouped.set(line.supplierId, list);
  }
  const orders: SupplierOrder[] = [];
  for (const [supplierId, group] of grouped) {
    const supplier = supplierById(suppliers, supplierId);
    const subtotal = group.reduce((sum, line) => sum + line.lineTotal, 0);
    const quote = subtotal > 0 ? quoteShipping(subtotal, supplier) : { amount: 0, estimated: false, unknown: false, handlingUSD: 0 };
    const shipping = quote.unknown ? null : quote.amount;
    orders.push({
      supplierId,
      supplierName: supplier.name,
      lines: group,
      subtotal,
      shipping,
      shippingEstimated: quote.estimated,
      shippingUnknown: quote.unknown,
      handling: quote.handlingUSD,
      total: subtotal + quote.handlingUSD + (shipping ?? 0),
    });
  }
  orders.sort((a, b) => a.supplierName.localeCompare(b.supplierName) || a.supplierId.localeCompare(b.supplierId));
  return orders;
}

function orderTotals(orders: SupplierOrder[]): { grand: number; shipping: number; shippingUnknown: boolean } {
  return {
    grand: orders.reduce((sum, order) => sum + order.total, 0),
    shipping: orders.reduce((sum, order) => sum + (order.shipping ?? 0), 0),
    shippingUnknown: orders.some((order) => order.shippingUnknown),
  };
}

/** Dollar change in shipping plus handling. Null when either side is unknown, so unknown is never treated as $0. */
function feeDelta(beforeSubtotal: number, afterSubtotal: number, supplier: Supplier): number | null {
  const before = beforeSubtotal > 0.0001 ? quoteShipping(beforeSubtotal, supplier) : zeroQuote();
  const after = afterSubtotal > 0.0001 ? quoteShipping(afterSubtotal, supplier) : zeroQuote();
  if (before.unknown || after.unknown) return null;
  return (before.amount ?? 0) + before.handlingUSD - ((after.amount ?? 0) + after.handlingUSD);
}

function zeroQuote(): ShippingQuote {
  return { amount: 0, estimated: false, unknown: false, handlingUSD: 0 };
}

function smallestCover(offers: PackOffer[], requiredG: number): PackSolution | null {
  const viable = offers.filter((offer) => offer.grams > 0);
  if (!viable.length || !(requiredG > 0)) return null;
  const smallest = Math.min(...viable.map((offer) => offer.grams));
  const packs = viable.filter((offer) => Math.abs(offer.grams - smallest) < 0.001);
  packs.sort((a, b) => a.priceUSD - b.priceUSD);
  const offer = packs[0];
  const qty = Math.max(1, Math.ceil((requiredG - 1e-9) / offer.grams));
  return {
    lines: [
      {
        optionId: offer.id,
        supplierId: offer.supplierId,
        qty,
        gramsEach: offer.grams,
        priceEach: offer.priceUSD,
        sizeValue: offer.sizeValue,
        sizeUnit: offer.sizeUnit,
        url: offer.url,
        label: offer.label,
      },
    ],
    purchasedG: qty * offer.grams,
    usableG: qty * offer.grams,
    priceUSD: qty * offer.priceUSD,
    costPerUsableG: offer.priceUSD / offer.grams,
  };
}

function describeLines(lines: PackLine[]): string {
  return lines.map((line) => `${packLabel(line)} × ${line.qty}`).join(", ");
}

export function suggestConsolidation(input: {
  materials: {
    ingredientId: string;
    ingredientName: string;
    requiredG: number;
    consumableG: number | null;
    offers: PackOffer[];
    chosen: PackSolution;
  }[];
  orders: SupplierOrder[];
  suppliers: Supplier[];
}): ConsolidationSuggestion[] {
  const suggestions: ConsolidationSuggestion[] = [];
  const orderOf = (supplierId: string) => input.orders.find((order) => order.supplierId === supplierId);

  for (const order of input.orders) {
    const supplier = supplierById(input.suppliers, order.supplierId);
    if (order.shippingUnknown || order.shipping == null || !(order.shipping > 0) || supplier.freeShippingThresholdUSD == null) continue;
    const gap = supplier.freeShippingThresholdUSD - order.subtotal;
    if (!(gap > 0.009)) continue;
    const shippingSaved = order.shipping;
    let best: ConsolidationSuggestion | null = null;
    for (const line of order.lines) {
      if (!(line.priceEach > 0)) continue;
      const extraQty = Math.max(1, Math.ceil((gap - 1e-9) / line.priceEach));
      const extraCost = extraQty * line.priceEach;
      if (extraCost + 1e-6 >= shippingSaved) continue;
      const netSavings = shippingSaved - extraCost;
      const candidate: ConsolidationSuggestion = {
        kind: "bump",
        ingredientId: line.ingredientId,
        extraCost,
        shippingSaved,
        netSavings,
        message: `Add ${extraQty} more ${packLabel(line)} of ${line.ingredientName} from ${order.supplierName} (${formatDollars(extraCost)}) to reach free shipping and save ${formatDollars(shippingSaved)}.`,
      };
      if (!best || candidate.netSavings > best.netSavings) best = candidate;
    }
    const materialIds = [...new Set(order.lines.map((line) => line.ingredientId))];
    for (const ingredientId of materialIds) {
      const material = input.materials.find((item) => item.ingredientId === ingredientId);
      if (!material) continue;
      const spentHere = order.lines.filter((line) => line.ingredientId === ingredientId).reduce((sum, line) => sum + line.lineTotal, 0);
      const sameSupplier = material.offers.filter((offer) => offer.supplierId === order.supplierId);
      for (const offer of sameSupplier) {
        const qty = Math.max(1, Math.ceil((material.requiredG - 1e-9) / offer.grams));
        const price = qty * offer.priceUSD;
        const extraCost = price - spentHere;
        if (extraCost + 1e-9 < gap) continue;
        if (extraCost + 1e-6 >= shippingSaved) continue;
        const candidate: ConsolidationSuggestion = {
          kind: "bump",
          ingredientId,
          extraCost,
          shippingSaved,
          netSavings: shippingSaved - extraCost,
          message: `Bump ${material.ingredientName} to ${packLabel(offer)} × ${qty} at ${order.supplierName} (${formatDollars(extraCost)} more) to reach free shipping and save ${formatDollars(shippingSaved)}.`,
        };
        if (!best || candidate.netSavings > best.netSavings) best = candidate;
      }
    }
    if (best) suggestions.push(best);
  }

  for (const material of input.materials) {
    if (!(material.requiredG > 0) || !material.chosen.lines.length) continue;
    const homes = new Map<string, number>();
    for (const line of material.chosen.lines) homes.set(line.supplierId, (homes.get(line.supplierId) ?? 0) + line.qty * line.priceEach);
    const supplierIds = [...new Set(material.offers.map((offer) => offer.supplierId))];
    for (const supplierId of supplierIds) {
      if (!orderOf(supplierId)) continue;
      if (homes.size === 1 && homes.has(supplierId)) continue;
      const alt = choosePacks(
        material.offers.filter((offer) => offer.supplierId === supplierId),
        material.requiredG,
        material.consumableG,
      );
      if (!alt || !alt.lines.length) continue;
      const extraCost = alt.priceUSD - material.chosen.priceUSD;
      let shippingSaved = 0;
      let shippingKnown = true;
      for (const [homeId, spent] of homes) {
        if (homeId === supplierId) continue;
        const home = orderOf(homeId);
        if (!home) continue;
        const supplier = supplierById(input.suppliers, homeId);
        const delta = feeDelta(home.subtotal, home.subtotal - spent, supplier);
        if (delta == null) {
          shippingKnown = false;
          break;
        }
        shippingSaved += delta;
      }
      const destination = orderOf(supplierId);
      if (!destination || !shippingKnown) continue;
      const destinationSupplier = supplierById(input.suppliers, supplierId);
      const alreadyThere = homes.get(supplierId) ?? 0;
      const nextSubtotal = destination.subtotal - alreadyThere + alt.priceUSD;
      const destinationDelta = feeDelta(destination.subtotal, nextSubtotal, destinationSupplier);
      if (destinationDelta == null) continue;
      shippingSaved += destinationDelta;
      const netSavings = shippingSaved - extraCost;
      if (netSavings <= 0.009 || shippingSaved <= 0) continue;
      suggestions.push({
        kind: "move",
        ingredientId: material.ingredientId,
        extraCost,
        shippingSaved,
        netSavings,
        message: `Move ${material.ingredientName} to ${destination.supplierName} (${describeLines(alt.lines)}). ${formatDollars(extraCost)} extra product saves ${formatDollars(shippingSaved)} shipping.`,
      });
    }
  }

  const bestByKey = new Map<string, ConsolidationSuggestion>();
  for (const suggestion of suggestions) {
    const key = `${suggestion.kind}:${suggestion.ingredientId}:${suggestion.message}`;
    const current = bestByKey.get(key);
    if (!current || suggestion.netSavings > current.netSavings) bestByKey.set(key, suggestion);
  }
  return [...bestByKey.values()].sort((a, b) => b.netSavings - a.netSavings).slice(0, 6);
}

function formatDollars(value: number): string {
  const sign = value < 0 ? "-" : "";
  return `${sign}$${Math.abs(value).toFixed(2)}`;
}

export function planReorder(input: {
  ingredients: Ingredient[];
  suppliers: Supplier[];
  formulas: Formula[];
  containers: Container[];
  ingredientLots: IngredientLot[];
  plans: PlannedBatch[];
  horizonMonths?: number;
  today?: string;
  containerLots?: ContainerLot[];
  overrides?: PackOverrides;
}): ReorderPlan {
  const today = input.today ?? todayISO();
  const horizonMonths = input.horizonMonths == null ? 3 : input.horizonMonths;
  const demand = demandByIngredient(input.formulas, input.containers, input.plans);
  const materials: MaterialRecommendation[] = [];
  const chosenLines: OrderLine[] = [];
  const baselineLines: OrderLine[] = [];
  const consolidationInputs: Parameters<typeof suggestConsolidation>[0]["materials"] = [];

  const overrides = input.overrides ?? {};

  const addMaterial = (spec: {
    key: string;
    kind: "ingredient" | "container";
    itemId: string;
    name: string;
    plannedDemandG: number;
    minStockG: number;
    onHandG: number;
    expiredG: number;
    offers: PackOffer[];
    consumableG: number | null;
    shelfLifeMonths: number | null;
  }) => {
    const { key, name, plannedDemandG, offers, consumableG } = spec;
    const requiredG = requiredPurchaseGrams(plannedDemandG, spec.minStockG, spec.onHandG);
    if (requiredG <= 0.0005 && plannedDemandG <= 0.0005) return;
    const needed = requiredG > 0.0005;
    const auto = needed ? choosePacks(offers, requiredG, consumableG) : null;
    const manual = overrides[key]?.length ? resolveOverride(offers, overrides[key], requiredG, consumableG) : null;
    const chosen = manual ?? auto;
    const baseline = needed ? smallestCover(offers, requiredG) : null;
    if (chosen && chosen.lines.length) {
      chosenLines.push(...linesFromSolution(key, name, chosen));
      // Never suggest moving or bumping packs the owner picked by hand.
      if (!manual) consolidationInputs.push({ ingredientId: key, ingredientName: name, requiredG, consumableG, offers, chosen });
    }
    if (baseline) baselineLines.push(...linesFromSolution(key, name, baseline));
    const warnings: string[] = [];
    if (manual && manual.purchasedG + 1e-6 < requiredG) {
      warnings.push(`Your packs cover ${round(manual.purchasedG, 1)} of the ${round(requiredG, 1)} ${spec.kind === "container" ? "containers" : "g"} needed.`);
    }
    if (chosen) warnings.push(...packWarnings(offers, chosen, consumableG, spec.shelfLifeMonths));
    else if (needed) warnings.push("No purchase option covers this material.");
    materials.push({
      ingredientId: key,
      kind: spec.kind,
      itemId: spec.itemId,
      ingredientName: name,
      plannedDemandG,
      minStockG: spec.minStockG,
      onHandG: spec.onHandG,
      expiredG: spec.expiredG,
      requiredG,
      purchasedG: chosen?.purchasedG ?? 0,
      usableG: chosen?.usableG ?? 0,
      priceUSD: chosen?.priceUSD ?? 0,
      costPerUsableG: chosen?.costPerUsableG ?? null,
      lines: chosen?.lines ?? [],
      warnings,
      uncovered: needed && !chosen,
      overridden: Boolean(manual),
      auto,
    });
  };

  for (const ingredient of input.ingredients) {
    const plannedDemandG = demand.get(ingredient.id) ?? 0;
    let onHandG = 0;
    let expiredG = 0;
    for (const lot of input.ingredientLots) {
      if (lot.ingredientId !== ingredient.id || !(lot.qtyRemainingG > 0)) continue;
      if (isExpiredOn(lot.expirationDate, today)) expiredG += lot.qtyRemainingG;
      else onHandG += lot.qtyRemainingG;
    }
    addMaterial({
      key: ingredient.id,
      kind: "ingredient",
      itemId: ingredient.id,
      name: ingredient.name,
      plannedDemandG,
      minStockG: minStockGrams(ingredient),
      onHandG,
      expiredG,
      offers: offersFromOptions(ingredient.purchaseOptions, densityGPerMl(ingredient.category) ?? 1),
      consumableG: consumableGrams(plannedDemandG, ingredient.shelfLifeMonths, horizonMonths),
      shelfLifeMonths: ingredient.shelfLifeMonths,
    });
  }

  const containerDemand = demandByContainer(input.formulas, input.containers, input.plans);
  for (const container of input.containers) {
    const onHand = (input.containerLots ?? []).filter((lot) => lot.containerId === container.id).reduce((sum, lot) => sum + Math.max(0, lot.qtyRemaining), 0);
    addMaterial({
      key: containerKey(container.id),
      kind: "container",
      itemId: container.id,
      name: container.name,
      plannedDemandG: containerDemand.get(container.id) ?? 0,
      minStockG: Math.max(0, container.reorderThresholdUnits || 0),
      onHandG: onHand,
      expiredG: 0,
      offers: offersFromContainerOptions(container.purchaseOptions ?? []),
      consumableG: null,
      shelfLifeMonths: null,
    });
  }

  const orders = groupSupplierOrders(chosenLines, input.suppliers);
  const baselineOrders = groupSupplierOrders(baselineLines, input.suppliers);
  const totals = orderTotals(orders);
  const baselineTotals = orderTotals(baselineOrders);
  const suggestions = suggestConsolidation({
    materials: consolidationInputs,
    orders,
    suppliers: input.suppliers,
  });
  return {
    horizonMonths,
    materials,
    orders,
    grandTotal: totals.grand,
    shippingTotal: totals.shipping,
    shippingUnknown: totals.shippingUnknown,
    baselineTotal: baselineTotals.grand,
    savings: baselineTotals.grand - totals.grand,
    suggestions,
  };
}
