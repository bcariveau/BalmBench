import rawSeed from "../data/starter-sourcing.json";
import type {
  AppState,
  BulkPrice,
  Container,
  Formula,
  FormulaVersion,
  Ingredient,
  MeasureUnit,
  Phase,
  PhWindow,
  PreferredBatch,
  ProductType,
  PurchaseOption,
  Supplier,
} from "../types";
import packSizes from "../data/pack-sizes.json";
import recipeLibrary from "../data/recipe-library.json";
import { stamp } from "./format";
import { applySourcingImport, parseSourcingFile } from "./sourcingImport";
import { blankSupplier, supplierIdFromName, UNKNOWN_SUPPLIER_ID, unknownSupplier } from "./suppliers";
import { inferEntry } from "./units";

export const SCHEMA_VERSION = 3;
export const STORAGE_KEY = "balmbench.v1";

interface RawQuote {
  supplier: string;
  packSizeG?: number;
  packLabel?: string;
  packQty?: number;
  priceUsd: number;
  costPerG?: number;
  unitCostUsd?: number;
  url: string;
  checkedDate: string;
  unitBasis?: string;
  notes?: string;
}

interface RawIngredient {
  id: string;
  name: string;
  inciName: string;
  category: string;
  defaultPhase: Phase;
  typicalUsagePct: { min: number; max: number };
  maxSafePct: { lip: number | null; bodyLotion: number | null; notes?: string };
  lipSafe: boolean;
  shelfLifeMonths: number;
  phWindow: PhWindow | null;
  phototoxic?: boolean | null;
  notes?: string;
  pricingStatus?: string;
  quotes?: RawQuote[];
}

interface RawContainer {
  id: string;
  name: string;
  type: string;
  sizeLabel: string;
  approxFillG: number;
  notes?: string;
  quotes?: RawQuote[];
}

interface RawFormula {
  id: string;
  name: string;
  isAnhydrous: boolean;
  targetPhRange: PhWindow | null;
  recommendedContainerIds: string[];
  batchSizeDefaultG: number;
  estimatedShelfLifeMonths: number;
  phaseTempsC: FormulaVersion["phaseTempsC"];
  ingredients: { ingredientId: string; pct: number; phase: Phase }[];
  steps: string[];
  notes?: string;
}

interface RawFile {
  generatedDate: string;
  caveats: string[];
  ingredients: RawIngredient[];
  containers: RawContainer[];
  starterFormulas: RawFormula[];
  guardrailRules: { id: string; severity: string; message: string }[];
}

const seed = rawSeed as unknown as RawFile;

export function bundledSeed(): RawFile {
  return seed;
}

export function guardrailRuleIds(): string[] {
  return seed.guardrailRules.map((rule) => rule.id);
}

function cheapestQuote(quotes: RawQuote[] | undefined, cost: (quote: RawQuote) => number): RawQuote | null {
  let best: { quote: RawQuote; cost: number } | null = null;
  for (const quote of quotes ?? []) {
    const value = cost(quote);
    if (!Number.isFinite(value)) continue;
    if (!best || value < best.cost) best = { quote, cost: value };
  }
  return best?.quote ?? quotes?.[0] ?? null;
}

function ensureSeedSupplier(suppliers: Map<string, Supplier>, name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    if (!suppliers.has(UNKNOWN_SUPPLIER_ID)) suppliers.set(UNKNOWN_SUPPLIER_ID, unknownSupplier());
    return UNKNOWN_SUPPLIER_ID;
  }
  const existing = [...suppliers.values()].find((supplier) => supplier.name.trim().toLowerCase() === trimmed.toLowerCase());
  if (existing) return existing.id;
  const id = supplierIdFromName(trimmed);
  suppliers.set(id, blankSupplier(id, trimmed));
  return id;
}

function ingredientPack(raw: RawIngredient, suppliers: Map<string, Supplier>): PurchaseOption[] {
  const quote = cheapestQuote(raw.quotes, (item) => item.costPerG ?? (item.packSizeG ? item.priceUsd / item.packSizeG : Number.POSITIVE_INFINITY));
  if (!quote) return [];
  const packSizeG = quote.packSizeG ?? 0;
  const entry = inferEntry(quote.packLabel ?? "", packSizeG);
  return [
    {
      id: `${raw.id}-pack`,
      supplierId: ensureSeedSupplier(suppliers, quote.supplier ?? ""),
      sizeValue: entry.amount,
      sizeUnit: entry.unit,
      priceUSD: quote.priceUsd ?? 0,
      url: quote.url ?? "",
      checkedDate: quote.checkedDate ?? "",
    },
  ];
}

function containerBulk(raw: RawContainer): BulkPrice {
  const quote = cheapestQuote(raw.quotes, (item) => item.unitCostUsd ?? (item.packQty ? item.priceUsd / item.packQty : Number.POSITIVE_INFINITY));
  const packQty = quote?.packQty ?? 0;
  return {
    supplier: quote?.supplier ?? "",
    packLabel: quote?.packLabel ?? (packQty ? `Pack of ${packQty}` : ""),
    packSizeG: 0,
    packQty,
    priceUsd: quote?.priceUsd ?? 0,
    url: quote?.url ?? "",
    checkedDate: quote?.checkedDate ?? "",
    entryAmount: packQty,
    entryUnit: "g" satisfies MeasureUnit,
  };
}

export function mapIngredient(raw: RawIngredient, suppliers: Map<string, Supplier> = new Map()): Ingredient {
  return {
    id: raw.id,
    name: raw.name,
    inciName: raw.inciName,
    category: raw.category,
    defaultPhase: raw.defaultPhase,
    typicalUsagePct: { min: raw.typicalUsagePct.min, max: raw.typicalUsagePct.max },
    maxSafePct: {
      lip: raw.maxSafePct.lip,
      bodyLotion: raw.maxSafePct.bodyLotion,
      notes: raw.maxSafePct.notes,
    },
    lipSafe: raw.lipSafe,
    shelfLifeMonths: raw.shelfLifeMonths,
    phWindow: raw.phWindow ? { min: raw.phWindow.min, max: raw.phWindow.max } : null,
    phototoxic: raw.phototoxic ?? null,
    notes: raw.notes ?? "",
    pricingStatus: raw.pricingStatus,
    purchaseOptions: ingredientPack(raw, suppliers),
    minStock: { value: 0, unit: "g" },
    reorderThresholdG: 0,
  };
}

export function mapContainer(raw: RawContainer): Container {
  return {
    id: raw.id,
    name: raw.name,
    type: raw.type,
    sizeLabel: raw.sizeLabel,
    approxFillG: raw.approxFillG,
    notes: raw.notes ?? "",
    bulk: containerBulk(raw),
    // Filled from the bundled supplier catalog, which lists every pack size.
    purchaseOptions: [],
    reorderThresholdUnits: 0,
  };
}

export function inferProductType(formula: { id: string; name: string; isAnhydrous: boolean }): ProductType {
  const blob = `${formula.id} ${formula.name}`.toLowerCase();
  if (blob.includes("lip")) return "lip";
  if (blob.includes("lotion") || blob.includes("body") || blob.includes("cream")) return "bodyLotion";
  return formula.isAnhydrous ? "lip" : "bodyLotion";
}

export function preferredBatchFor(version: Pick<FormulaVersion, "batchSizeDefaultG" | "defaultContainerId">): PreferredBatch {
  return {
    mode: "weight",
    containerId: version.defaultContainerId,
    containerCount: 24,
    weightG: version.batchSizeDefaultG,
    overagePct: 0,
  };
}

export function mapFormula(raw: RawFormula, createdAt: string): Formula {
  const productType = inferProductType(raw);
  const version: FormulaVersion = {
    id: "v1.0",
    versionLabel: "v1.0",
    createdAt,
    changeNote: "Starter formula from the 2026-11-23 sourcing seed.",
    name: raw.name,
    productType,
    isAnhydrous: raw.isAnhydrous,
    targetPhRange: raw.targetPhRange ? { ...raw.targetPhRange } : null,
    recommendedContainerIds: [...raw.recommendedContainerIds],
    defaultContainerId: raw.recommendedContainerIds[0] ?? null,
    batchSizeDefaultG: raw.batchSizeDefaultG,
    estimatedShelfLifeMonths: raw.estimatedShelfLifeMonths,
    phaseTempsC: structuredClone(raw.phaseTempsC),
    ingredients: raw.ingredients.map((line) => ({ ...line })),
    steps: [...raw.steps],
    notes: raw.notes ?? "",
    inciMinorOrder: [],
  };
  const art = (recipeLibrary.art as Record<string, { image: string; summary: string } | undefined>)[raw.id];
  return {
    id: raw.id,
    createdAt,
    versions: [version],
    draft: null,
    preferredBatch: preferredBatchFor(version),
    ...(art ? { image: art.image, summary: art.summary } : {}),
  };
}

export function defaultSettings(now = stamp()): AppState["settings"] {
  return {
    theme: "light",
    unitSystem: "imperial",
    temperatureUnit: "F",
    waterInciName: "Aqua",
    showCommonNames: false,
    githubToken: "",
    gistId: null,
    lastSyncedAt: null,
    lastSyncedRevision: null,
    localRevision: 1,
    syncedLocalRevision: 1,
    dataUpdatedAt: now,
  };
}

export function createSeedState(now = stamp()): AppState {
  const suppliers = new Map<string, Supplier>();
  const ingredients = seed.ingredients.map((item) => mapIngredient(item, suppliers));
  const base: AppState = {
    schemaVersion: SCHEMA_VERSION,
    suppliers: [...suppliers.values()].sort((a, b) => a.name.localeCompare(b.name)),
    ingredients,
    containers: seed.containers.map((item) => mapContainer(item)),
    formulas: seed.starterFormulas.map((item) => mapFormula(item, now)),
    ingredientLots: [],
    containerLots: [],
    batches: [],
    caveats: [...seed.caveats],
    settings: defaultSettings(now),
  };
  return mergeBundledCatalog(base);
}

/** First run and an empty supplier catalog both start from the bundled pack file. */
export function mergeBundledCatalog(state: AppState): AppState {
  const parsed = parseSourcingFile(packSizes);
  if (!parsed.ok) return state;
  return applySourcingImport(state, parsed.file).state;
}

export function catalogIsEmpty(state: AppState): boolean {
  return state.suppliers.length === 0 && state.ingredients.every((item) => item.purchaseOptions.length === 0);
}

export function blankVersion(partial?: Partial<FormulaVersion>): FormulaVersion {
  return {
    id: "draft",
    versionLabel: "draft",
    createdAt: stamp(),
    changeNote: "",
    name: "Untitled formula",
    productType: "lip",
    isAnhydrous: true,
    targetPhRange: null,
    recommendedContainerIds: [],
    defaultContainerId: null,
    batchSizeDefaultG: 100,
    estimatedShelfLifeMonths: 12,
    phaseTempsC: { melt: { min: 75, max: 80 }, coolDownAdd: { min: 60, max: 65 }, pour: { min: 58, max: 62 } },
    ingredients: [],
    steps: ["Weigh every ingredient."],
    notes: "",
    inciMinorOrder: [],
    ...partial,
  };
}
