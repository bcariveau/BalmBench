import type { AppState, Container, ContainerPurchaseOption, Ingredient, MeasureUnit, PurchaseOption, Supplier } from "../types";
import { uid } from "./format";
import { displayToGrams } from "./units";
import { blankSupplier, handlingFeeFrom, supplierIdFromName } from "./suppliers";

export interface SourcingPack {
  supplierId: string;
  sizeValue: number;
  sizeUnit: MeasureUnit;
  priceUSD: number;
  url: string;
  checkedDate: string;
  /** Containers per pack. Present only on packaging rows; sizeValue is then the container's fill size. */
  packQty?: number;
  notes?: string;
}

export interface SourcingMaterial {
  materialName: string;
  inci: string;
  shelfLifeMonths: number | null;
  shelfLifeProvided: boolean;
  packs: SourcingPack[];
}

export interface SourcingFile {
  suppliers: Supplier[];
  materials: SourcingMaterial[];
  /** Notes from the catalog file. Ignored by the merge itself. */
  gaps: string[];
}

export interface UnmatchedRow {
  label: string;
  reason: string;
}

export interface ImportPreview {
  suppliersAdded: number;
  suppliersUpdated: number;
  materialsUpdated: number;
  materialsCreated: number;
  containersUpdated: number;
  /** Pack sizes added across materials and containers that the bench did not list before. */
  packsAdded: number;
  /** Packs the bench already listed whose price changed. */
  packsRepriced: number;
  unmatched: UnmatchedRow[];
  gaps: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function num(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isFinite(n) ? n : fallback;
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function moneyOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isFinite(n) ? n : null;
}

function asUnit(value: unknown): MeasureUnit {
  const text = str(value).trim().toLowerCase().replace(/\./g, "");
  if (text === "fl oz" || text === "floz" || text === "fluid oz" || text === "fluid ounce" || text === "fluid ounces") return "flOz";
  if (text === "ml" || text === "milliliter" || text === "milliliters") return "mL";
  if (text === "kg" || text === "kilogram" || text === "kilograms") return "kg";
  if (text === "lb" || text === "lbs" || text === "pound" || text === "pounds") return "lb";
  if (text === "oz" || text === "ounce" || text === "ounces") return "oz";
  return "g";
}

function norm(value: string): string {
  return value.trim().toLowerCase();
}

export function parseSourcingFile(value: unknown): { ok: true; file: SourcingFile } | { ok: false; error: string } {
  if (!isRecord(value)) return { ok: false, error: "Sourcing file must be a JSON object." };
  if (!Array.isArray(value.suppliers) || !Array.isArray(value.materials)) {
    return { ok: false, error: "Sourcing file needs suppliers and materials arrays." };
  }
  const suppliers: Supplier[] = [];
  for (const item of value.suppliers) {
    if (!isRecord(item) || !str(item.id)) continue;
    const id = str(item.id);
    const name = str(item.name, "Supplier");
    suppliers.push({
      id,
      name,
      flatShippingUSD: moneyOrNull(item.flatShippingUSD),
      freeShippingThresholdUSD: moneyOrNull(item.freeShippingThresholdUSD),
      handlingFeeUSD: handlingFeeFrom(item.handlingFeeUSD, id, name),
      userShippingEstimateUSD: moneyOrNull(item.userShippingEstimateUSD),
      notes: str(item.notes),
      sourceUrl: str(item.sourceUrl),
    });
  }
  const materials: SourcingMaterial[] = [];
  for (const item of value.materials) {
    if (!isRecord(item)) continue;
    const packs: SourcingPack[] = [];
    if (Array.isArray(item.packs)) {
      for (const pack of item.packs) {
        if (!isRecord(pack)) continue;
        packs.push({
          supplierId: str(pack.supplierId),
          sizeValue: num(pack.sizeValue),
          sizeUnit: asUnit(pack.sizeUnit),
          priceUSD: num(pack.priceUSD),
          url: str(pack.url),
          checkedDate: str(pack.checkedDate),
          packQty: Math.max(0, Math.round(num(pack.packQty))),
          notes: str(pack.notes),
        });
      }
    }
    const shelfProvided = "shelfLifeMonths" in item;
    materials.push({
      materialName: str(item.materialName),
      inci: str(item.inci),
      shelfLifeMonths: !shelfProvided || item.shelfLifeMonths == null || item.shelfLifeMonths === "" ? null : num(item.shelfLifeMonths),
      shelfLifeProvided: shelfProvided,
      packs,
    });
  }
  const gaps = Array.isArray(value.gaps) ? value.gaps.filter((item): item is string => typeof item === "string") : [];
  return { ok: true, file: { suppliers, materials, gaps } };
}

function namesCompatible(existingName: string, incomingName: string): boolean {
  const existing = norm(existingName);
  const incoming = norm(incomingName);
  if (!existing || !incoming) return true;
  return existing === incoming || existing.includes(incoming) || incoming.includes(existing);
}

function matchIngredient(ingredients: Ingredient[], material: SourcingMaterial): Ingredient | undefined {
  const name = norm(material.materialName);
  const inci = norm(material.inci);
  if (name) {
    const byName = ingredients.find((item) => norm(item.name) === name);
    if (byName) return byName;
  }
  if (!inci) return undefined;
  const candidates = ingredients.filter((item) => norm(item.inciName) === inci && namesCompatible(item.name, material.materialName));
  return candidates.length === 1 ? candidates[0] : undefined;
}

function knownSupplier(id: string, file: SourcingFile, existing: Supplier[]): boolean {
  return file.suppliers.some((supplier) => supplier.id === id) || existing.some((supplier) => supplier.id === id);
}

export function applySourcingImport(state: AppState, file: SourcingFile): { state: AppState; preview: ImportPreview } {
  const suppliers = state.suppliers.map((supplier) => ({ ...supplier }));
  const preview: ImportPreview = {
    suppliersAdded: 0,
    suppliersUpdated: 0,
    materialsUpdated: 0,
    materialsCreated: 0,
    containersUpdated: 0,
    packsAdded: 0,
    packsRepriced: 0,
    unmatched: [],
    gaps: file.gaps ?? [],
  };
  for (const incoming of file.suppliers) {
    const index = suppliers.findIndex((supplier) => supplier.id === incoming.id);
    if (index >= 0) {
      suppliers[index] = { ...incoming, userShippingEstimateUSD: suppliers[index].userShippingEstimateUSD };
      preview.suppliersUpdated += 1;
    } else {
      suppliers.push({ ...incoming });
      preview.suppliersAdded += 1;
    }
  }

  // Older benches made supplier ids from names ("sks-bottle-packaging"). Point those at the file's ids ("sks-bottle")
  // so the same supplier is not listed twice.
  const alias = new Map<string, string>();
  for (const supplier of file.suppliers) {
    const derived = supplierIdFromName(supplier.name);
    // Only when the bench has no supplier of its own under that id; a real supplier is never merged into another.
    if (derived !== supplier.id && !state.suppliers.some((item) => item.id === derived)) alias.set(derived, supplier.id);
  }
  const realias = <T extends { supplierId: string }>(option: T): T =>
    alias.has(option.supplierId) ? { ...option, supplierId: alias.get(option.supplierId) as string } : { ...option };
  const ingredients = state.ingredients.map((ingredient) => ({
    ...ingredient,
    purchaseOptions: ingredient.purchaseOptions.map(realias),
    minStock: { ...ingredient.minStock },
  }));
  const containers = state.containers.map((container) => ({
    ...container,
    purchaseOptions: (container.purchaseOptions ?? []).map(realias),
  }));

  for (const material of file.materials) {
    const label = material.materialName.trim() || material.inci.trim();
    if (!label) {
      preview.unmatched.push({ label: "Blank material", reason: "Needs a material name or an INCI name." });
      continue;
    }
    const usable = material.packs.filter((pack) => {
      if (pack.supplierId && knownSupplier(pack.supplierId, file, state.suppliers)) return true;
      preview.unmatched.push({
        label,
        reason: pack.supplierId ? `Supplier ${pack.supplierId} is not in this file or the bench.` : "Pack is missing a supplier id.",
      });
      return false;
    });
    for (const pack of usable) {
      if (!suppliers.some((supplier) => supplier.id === pack.supplierId)) suppliers.push(blankSupplier(pack.supplierId, pack.supplierId));
    }

    if (isPackaging(material)) {
      const container = matchContainer(containers, material);
      if (!container) {
        preview.unmatched.push({ label, reason: "No container in the bench matches this packaging. Add it under Inventory → Catalog, then import again." });
        continue;
      }
      const incoming = usable
        .filter((pack) => (pack.packQty ?? 0) > 0)
        .map((pack) => ({
          id: uid("cpack"),
          supplierId: pack.supplierId,
          packQty: pack.packQty ?? 0,
          priceUSD: pack.priceUSD,
          url: pack.url,
          checkedDate: pack.checkedDate,
          notes: pack.notes ?? "",
        }));
      const merged = mergeOptions(container.purchaseOptions, incoming, containerKey);
      container.purchaseOptions = merged.options;
      preview.packsAdded += merged.added;
      preview.packsRepriced += merged.repriced;
      preview.containersUpdated += 1;
      continue;
    }

    const packs: PurchaseOption[] = usable.map((pack) => ({
      id: uid("pack"),
      supplierId: pack.supplierId,
      sizeValue: pack.sizeValue,
      sizeUnit: pack.sizeUnit,
      priceUSD: pack.priceUSD,
      url: pack.url,
      checkedDate: pack.checkedDate,
      notes: pack.notes ?? "",
    }));
    const existing = matchIngredient(ingredients, material);
    if (existing) {
      const merged = mergeOptions(existing.purchaseOptions, packs, ingredientKey);
      existing.purchaseOptions = merged.options;
      preview.packsAdded += merged.added;
      preview.packsRepriced += merged.repriced;
      if (material.shelfLifeProvided) existing.shelfLifeMonths = material.shelfLifeMonths;
      preview.materialsUpdated += 1;
    } else {
      ingredients.push(newIngredient(material, packs));
      preview.packsAdded += packs.length;
      preview.materialsCreated += 1;
    }
  }

  return {
    state: { ...state, suppliers, ingredients, containers },
    preview,
  };
}

function ingredientKey(option: PurchaseOption): string {
  return `${option.supplierId}|${option.sizeValue}|${option.sizeUnit}|${option.url.trim().toLowerCase()}|${variantOf(option.notes ?? "")}`;
}

/** "Certified Organic Naturally Refined ($9.08/lb)." and "Naturally Refined." differ; prices inside a note do not count. */
export function variantOf(notes: string): string {
  return notes
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/\$[\d.,]+(\/\w+)?/g, "")
    .replace(/[^a-z]+/g, " ")
    .trim();
}

function containerKey(option: ContainerPurchaseOption): string {
  return `${option.supplierId}|${option.packQty}|${option.url.trim().toLowerCase()}`;
}

/**
 * Fresh supplier data replaces what the bench had from the same supplier, so prices and dropped sizes stay current.
 * Packs from suppliers the file does not cover are kept, and so is any pack checked more recently than the file.
 * A pack that matches an existing one keeps its id, so a reorder override that points at it still works.
 */
export function mergeOptions<T extends { id: string; supplierId: string; priceUSD: number; checkedDate: string }>(
  current: T[],
  incoming: T[],
  key: (option: T) => string,
): { options: T[]; added: number; repriced: number } {
  if (!incoming.length) return { options: current, added: 0, repriced: 0 };
  const covered = new Set(incoming.map((option) => option.supplierId));
  const byKey = new Map(current.map((option) => [key(option), option]));
  let added = 0;
  let repriced = 0;
  const refreshed = incoming.map((option) => {
    const previous = byKey.get(key(option));
    if (!previous) added += 1;
    else if (Math.abs(previous.priceUSD - option.priceUSD) > 0.0049) repriced += 1;
    return previous ? { ...option, id: previous.id } : option;
  });
  // Newest check date per supplier in the file. A pack the owner entered or re-checked after that is theirs to keep.
  const fileDate = new Map<string, string>();
  for (const option of incoming) if ((fileDate.get(option.supplierId) ?? "") < option.checkedDate) fileDate.set(option.supplierId, option.checkedDate);
  const incomingKeys = new Set(incoming.map(key));
  const kept = current.filter(
    (option) =>
      !covered.has(option.supplierId) ||
      (!incomingKeys.has(key(option)) && Boolean(option.checkedDate) && option.checkedDate > (fileDate.get(option.supplierId) ?? "")),
  );
  return { options: [...kept, ...refreshed], added, repriced };
}

function isPackaging(material: SourcingMaterial): boolean {
  if (material.packs.some((pack) => (pack.packQty ?? 0) > 0)) return true;
  return material.inci.trim().toLowerCase().startsWith("n/a");
}

function matchContainer(containers: Container[], material: SourcingMaterial): Container | undefined {
  const name = norm(material.materialName);
  const byName = containers.find((item) => norm(item.name) === name);
  if (byName) return byName;
  // Fall back to the same fill size and the same kind of container (tube, tin, jar) named in the material.
  const size = material.packs.find((pack) => pack.sizeValue > 0);
  if (!size) return undefined;
  const fillG = displayToGrams(size.sizeValue, size.sizeUnit);
  const candidates = containers.filter((item) => {
    const sameKind = item.type && name.includes(norm(item.type));
    const labelG = sizeLabelGrams(item.sizeLabel);
    return sameKind && labelG != null && Math.abs(labelG - fillG) <= Math.max(0.5, fillG * 0.05);
  });
  return candidates.length === 1 ? candidates[0] : undefined;
}

function sizeLabelGrams(label: string): number | null {
  const match = label.trim().toLowerCase().match(/^([\d.]+)\s*(fl\.?\s*oz|oz|g|ml)\b/);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return null;
  return displayToGrams(value, asUnit(match[2]));
}

function newIngredient(material: SourcingMaterial, packs: PurchaseOption[]): Ingredient {
  const name = material.materialName.trim() || material.inci.trim();
  return {
    id: uid("ing"),
    name,
    inciName: material.inci.trim(),
    category: "additive",
    defaultPhase: "oil",
    typicalUsagePct: { min: 0, max: 0 },
    maxSafePct: { lip: null, bodyLotion: null },
    lipSafe: true,
    shelfLifeMonths: material.shelfLifeProvided ? material.shelfLifeMonths : null,
    phWindow: null,
    phototoxic: null,
    notes: "",
    purchaseOptions: packs,
    minStock: { value: 0, unit: "g" },
    reorderThresholdG: 0,
  };
}

export function previewSourcingImport(state: AppState, file: SourcingFile): ImportPreview {
  return applySourcingImport(structuredClone(state), file).preview;
}
