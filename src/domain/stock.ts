import type { Container, ContainerLot, ContainerPurchaseOption, Ingredient, IngredientLot, PurchaseOption, Supplier } from "../types";
import { isExpiredOn } from "./batch";
import { containerOptionUnitCost, minStockGrams, optionGrams } from "./catalog";
import { daysUntil, todayISO } from "./format";
import { choosePacks, offersFromContainerOptions, offersFromOptions, type PackOffer, type PackSolution } from "./reorder";
import { quoteShipping } from "./suppliers";
import { densityGPerMl } from "./units";

export type StockLevel = "out" | "low" | "ok";

export interface StockStatus {
  /** Grams in lots that have not expired. This is what a batch can use. */
  usableG: number;
  /** Grams still on the shelf but past their expiry. Batches skip these. */
  expiredG: number;
  /** Usable grams that expire within the warning window. */
  expiringSoonG: number;
  /** Earliest expiry among usable lots, or "" when none is dated. */
  nextExpiry: string;
  minStockG: number;
  level: StockLevel;
  /** True when the owner should look at this material: out, low, or holding expired or soon-to-expire stock. */
  attention: boolean;
}

export const EXPIRY_WARNING_DAYS = 60;

export function stockStatus(ingredient: Pick<Ingredient, "id" | "minStock" | "category">, lots: IngredientLot[], today = todayISO()): StockStatus {
  let usableG = 0;
  let expiredG = 0;
  let expiringSoonG = 0;
  let nextExpiry = "";
  for (const lot of lots) {
    if (lot.ingredientId !== ingredient.id || !(lot.qtyRemainingG > 0)) continue;
    if (isExpiredOn(lot.expirationDate, today)) {
      expiredG += lot.qtyRemainingG;
      continue;
    }
    usableG += lot.qtyRemainingG;
    if (lot.expirationDate) {
      if (!nextExpiry || lot.expirationDate < nextExpiry) nextExpiry = lot.expirationDate;
      if (daysUntil(lot.expirationDate, today) <= EXPIRY_WARNING_DAYS) expiringSoonG += lot.qtyRemainingG;
    }
  }
  const minStockG = minStockGrams(ingredient);
  const level: StockLevel = usableG <= 0.0005 ? "out" : minStockG > 0 && usableG <= minStockG ? "low" : "ok";
  return {
    usableG,
    expiredG,
    expiringSoonG,
    nextExpiry,
    minStockG,
    level,
    attention: level !== "ok" || expiredG > 0.0005 || expiringSoonG > 0.0005,
  };
}

export interface PackChoice {
  option: PurchaseOption;
  supplierId: string;
  supplierName: string;
  grams: number;
  priceUSD: number;
  /** Null when the pack has no size or price yet. */
  costPerG: number | null;
  /** Cheapest cost per gram across every supplier. */
  best: boolean;
  /** Cheapest cost per gram at this supplier. */
  bestAtSupplier: boolean;
  /** How much more per gram than the best pack, as a percentage. Null for the best pack or an unpriced one. */
  overBestPct: number | null;
  shippingNote: string;
}

export function shippingNote(supplier: Supplier | undefined): string {
  if (!supplier) return "Shipping unknown";
  const parts: string[] = [];
  if (supplier.freeShippingThresholdUSD != null && Number.isFinite(supplier.freeShippingThresholdUSD)) {
    parts.push(`free over $${supplier.freeShippingThresholdUSD.toFixed(0)}`);
  }
  const quote = quoteShipping(0.01, supplier);
  if (quote.unknown) parts.push("rate unknown");
  else if (quote.estimated) parts.push(`~$${(quote.amount ?? 0).toFixed(2)} est.`);
  else parts.push(quote.amount ? `$${quote.amount.toFixed(2)} flat` : "free shipping");
  if (quote.handlingUSD > 0) parts.push(`+$${quote.handlingUSD.toFixed(2)} handling`);
  const text = parts.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Every purchase option for a material, cheapest per gram first, with the supplier's shipping terms. */
export function comparePacks(ingredient: Pick<Ingredient, "purchaseOptions" | "category">, suppliers: Supplier[]): PackChoice[] {
  const density = densityGPerMl(ingredient.category) ?? 1;
  const rows = ingredient.purchaseOptions.map((option) => {
    const grams = optionGrams(option, density);
    const supplier = suppliers.find((item) => item.id === option.supplierId);
    const costPerG = grams > 0 && Number.isFinite(option.priceUSD) && option.priceUSD > 0 ? option.priceUSD / grams : null;
    return {
      option,
      supplierId: option.supplierId,
      supplierName: supplier?.name ?? (option.supplierId || "Unknown supplier"),
      grams,
      priceUSD: option.priceUSD,
      costPerG,
      best: false,
      bestAtSupplier: false,
      overBestPct: null as number | null,
      shippingNote: shippingNote(supplier),
    };
  });
  const priced = rows.filter((row) => row.costPerG != null);
  const bestCost = priced.length ? Math.min(...priced.map((row) => row.costPerG as number)) : null;
  const bestBySupplier = new Map<string, number>();
  for (const row of priced) {
    const current = bestBySupplier.get(row.supplierId);
    if (current == null || (row.costPerG as number) < current) bestBySupplier.set(row.supplierId, row.costPerG as number);
  }
  let bestMarked = false;
  for (const row of rows) {
    if (row.costPerG == null || bestCost == null) continue;
    if (!bestMarked && Math.abs(row.costPerG - bestCost) < 1e-12) {
      row.best = true;
      bestMarked = true;
    } else {
      row.overBestPct = bestCost > 0 ? ((row.costPerG - bestCost) / bestCost) * 100 : null;
    }
    row.bestAtSupplier = Math.abs(row.costPerG - (bestBySupplier.get(row.supplierId) ?? Number.NaN)) < 1e-12;
  }
  return rows.sort((a, b) => {
    if (a.costPerG == null && b.costPerG == null) return a.supplierName.localeCompare(b.supplierName);
    if (a.costPerG == null) return 1;
    if (b.costPerG == null) return -1;
    return a.costPerG - b.costPerG || a.grams - b.grams;
  });
}

export interface SupplierAlternative {
  supplierId: string;
  supplierName: string;
  solution: PackSolution;
  shippingNote: string;
  /** Product cost plus this supplier's shipping and handling if this were the only item ordered there. */
  standaloneTotal: number | null;
}

/** The best pack mix at each supplier for one need, cheapest product cost first. Works on ingredient or container offers. */
export function supplierAlternatives(offers: PackOffer[], suppliers: Supplier[], requiredG: number, consumableG: number | null): SupplierAlternative[] {
  if (!(requiredG > 0.0005)) return [];
  const ids = [...new Set(offers.map((offer) => offer.supplierId))];
  const rows: SupplierAlternative[] = [];
  for (const supplierId of ids) {
    const solution = choosePacks(
      offers.filter((offer) => offer.supplierId === supplierId),
      requiredG,
      consumableG,
    );
    if (!solution || !solution.lines.length) continue;
    const supplier = suppliers.find((item) => item.id === supplierId);
    const quote = supplier ? quoteShipping(solution.priceUSD, supplier) : null;
    rows.push({
      supplierId,
      supplierName: supplier?.name ?? (supplierId || "Unknown supplier"),
      solution,
      shippingNote: shippingNote(supplier),
      standaloneTotal: quote && !quote.unknown ? solution.priceUSD + (quote.amount ?? 0) + quote.handlingUSD : null,
    });
  }
  return rows.sort((a, b) => a.solution.priceUSD - b.solution.priceUSD || a.supplierName.localeCompare(b.supplierName));
}

/** Offers for any reorder material, from its key. */
export function offersForMaterial(
  material: { kind: "ingredient" | "container"; itemId: string },
  ingredients: Ingredient[],
  containers: Container[],
): PackOffer[] {
  if (material.kind === "container") {
    const container = containers.find((item) => item.id === material.itemId);
    return container ? offersFromContainerOptions(container.purchaseOptions ?? []) : [];
  }
  const ingredient = ingredients.find((item) => item.id === material.itemId);
  return ingredient ? offersFromOptions(ingredient.purchaseOptions, densityGPerMl(ingredient.category) ?? 1) : [];
}

export interface ContainerStockStatus {
  onHand: number;
  minUnits: number;
  level: StockLevel;
}

export function containerStockStatus(container: Pick<Container, "id" | "reorderThresholdUnits">, lots: ContainerLot[]): ContainerStockStatus {
  const onHand = lots.filter((lot) => lot.containerId === container.id).reduce((sum, lot) => sum + Math.max(0, lot.qtyRemaining), 0);
  const minUnits = Math.max(0, container.reorderThresholdUnits || 0);
  return { onHand, minUnits, level: onHand <= 0 ? "out" : minUnits > 0 && onHand <= minUnits ? "low" : "ok" };
}

export interface ContainerPackChoice {
  option: ContainerPurchaseOption;
  supplierName: string;
  unitCost: number | null;
  best: boolean;
  overBestPct: number | null;
  shippingNote: string;
}

/** Every pack of a container from every supplier, cheapest per container first. */
export function compareContainerPacks(container: Pick<Container, "purchaseOptions">, suppliers: Supplier[]): ContainerPackChoice[] {
  const rows: ContainerPackChoice[] = (container.purchaseOptions ?? []).map((option) => {
    const supplier = suppliers.find((item) => item.id === option.supplierId);
    return {
      option,
      supplierName: supplier?.name ?? (option.supplierId || "Unknown supplier"),
      unitCost: containerOptionUnitCost(option),
      best: false,
      overBestPct: null,
      shippingNote: shippingNote(supplier),
    };
  });
  const priced = rows.filter((row) => row.unitCost != null);
  const bestCost = priced.length ? Math.min(...priced.map((row) => row.unitCost as number)) : null;
  let marked = false;
  for (const row of rows) {
    if (row.unitCost == null || bestCost == null) continue;
    if (!marked && Math.abs(row.unitCost - bestCost) < 1e-12) {
      row.best = true;
      marked = true;
    } else if (bestCost > 0) {
      row.overBestPct = ((row.unitCost - bestCost) / bestCost) * 100;
    }
  }
  return rows.sort((a, b) => {
    if (a.unitCost == null && b.unitCost == null) return a.supplierName.localeCompare(b.supplierName);
    if (a.unitCost == null) return 1;
    if (b.unitCost == null) return -1;
    return a.unitCost - b.unitCost || a.option.packQty - b.option.packQty;
  });
}
