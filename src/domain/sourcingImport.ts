import type { AppState, Ingredient, MeasureUnit, PurchaseOption, Supplier } from "../types";
import { uid } from "./format";
import { blankSupplier, handlingFeeFrom } from "./suppliers";

export interface SourcingPack {
  supplierId: string;
  sizeValue: number;
  sizeUnit: MeasureUnit;
  priceUSD: number;
  url: string;
  checkedDate: string;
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

  const ingredients = state.ingredients.map((ingredient) => ({
    ...ingredient,
    purchaseOptions: ingredient.purchaseOptions.map((option) => ({ ...option })),
    minStock: { ...ingredient.minStock },
  }));

  for (const material of file.materials) {
    if (!material.materialName.trim() && !material.inci.trim()) {
      preview.unmatched.push({ label: "Blank material", reason: "Needs a material name or an INCI name." });
      continue;
    }
    const packs: PurchaseOption[] = [];
    for (const pack of material.packs) {
      if (!pack.supplierId || !knownSupplier(pack.supplierId, file, state.suppliers)) {
        const label = material.materialName.trim() || material.inci.trim();
        preview.unmatched.push({
          label,
          reason: pack.supplierId ? `Supplier ${pack.supplierId} is not in this file or the bench.` : "Pack is missing a supplier id.",
        });
        continue;
      }
      if (!suppliers.some((supplier) => supplier.id === pack.supplierId)) {
        suppliers.push(blankSupplier(pack.supplierId, pack.supplierId));
      }
      packs.push({
        id: uid("pack"),
        supplierId: pack.supplierId,
        sizeValue: pack.sizeValue,
        sizeUnit: pack.sizeUnit,
        priceUSD: pack.priceUSD,
        url: pack.url,
        checkedDate: pack.checkedDate,
      });
    }
    const existing = matchIngredient(ingredients, material);
    if (existing) {
      existing.purchaseOptions = packs;
      if (material.shelfLifeProvided) existing.shelfLifeMonths = material.shelfLifeMonths;
      preview.materialsUpdated += 1;
    } else {
      ingredients.push(newIngredient(material, packs));
      preview.materialsCreated += 1;
    }
  }

  return {
    state: { ...state, suppliers, ingredients },
    preview,
  };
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
