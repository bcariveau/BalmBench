import type {
  AppSettings,
  AppState,
  BulkPrice,
  CompletedBatch,
  Container,
  ContainerLot,
  ContainerDimensions,
  ContainerPurchaseOption,
  Formula,
  FormulaVersion,
  Ingredient,
  IngredientLot,
  MeasureUnit,
  PreferredBatch,
  PurchaseOption,
  StockAmount,
  Supplier,
  UnitSystem,
} from "../types";
import { containerOptionsFromBulk } from "./catalog";
import { withRecipeArt } from "./recipeLibrary";
import { displayToGrams, densityGPerMl, inferEntry } from "./units";
import { SCHEMA_VERSION, createSeedState, defaultSettings } from "./seed";
import { blankSupplier, handlingFeeFrom, supplierIdFromName, UNKNOWN_SUPPLIER_ID, unknownSupplier } from "./suppliers";

interface LooseQuote {
  id?: string;
  supplier?: string;
  packSizeG?: number;
  packLabel?: string;
  packQty?: number;
  priceUsd?: number;
  costPerG?: number;
  unitCostUsd?: number;
  url?: string;
  checkedDate?: string;
}

interface LooseRecord {
  [key: string]: unknown;
}

function isRecord(value: unknown): value is LooseRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function num(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isFinite(n) ? n : fallback;
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function unitSystemFrom(settings: LooseRecord | undefined): UnitSystem {
  if (settings?.unitSystem === "imperial" || settings?.unitSystem === "metric") return settings.unitSystem;
  if (settings?.weightUnit === "oz") return "imperial";
  return "metric";
}

function pickQuote(quotes: LooseQuote[], activeId: unknown, costKey: "costPerG" | "unitCostUsd"): LooseQuote | null {
  if (!quotes.length) return null;
  const active = quotes.find((quote) => quote.id && quote.id === activeId);
  if (active) return active;
  let best: LooseQuote | null = null;
  let bestCost = Number.POSITIVE_INFINITY;
  for (const quote of quotes) {
    const cost = num(quote[costKey], Number.NaN);
    const derived =
      costKey === "costPerG"
        ? num(quote.packSizeG) > 0
          ? num(quote.priceUsd) / num(quote.packSizeG)
          : cost
        : num(quote.packQty) > 0
          ? num(quote.priceUsd) / num(quote.packQty)
          : cost;
    if (!Number.isFinite(derived)) continue;
    if (derived < bestCost) {
      best = quote;
      bestCost = derived;
    }
  }
  return best ?? quotes[0];
}

export function bulkFromIngredient(raw: LooseRecord): BulkPrice {
  if (isRecord(raw.bulk) && (num(raw.bulk.packSizeG) > 0 || num(raw.bulk.priceUsd) > 0 || str(raw.bulk.packLabel))) {
    return normalizeBulk(raw.bulk, "mass");
  }
  const quotes = Array.isArray(raw.quotes) ? (raw.quotes.filter(isRecord) as LooseQuote[]) : [];
  const quote = pickQuote(quotes, raw.activeQuoteId, "costPerG");
  const packSizeG = num(quote?.packSizeG);
  const priceUsd = num(quote?.priceUsd);
  const override = raw.costOverridePerG == null ? null : num(raw.costOverridePerG, Number.NaN);
  const entry = inferEntry(str(quote?.packLabel), packSizeG);
  const sized = packSizeG > 0 ? packSizeG : entry.unit === "g" ? 1 : packSizeG;
  const price = override != null && Number.isFinite(override) && sized > 0 ? override * sized : priceUsd;
  return {
    supplier: str(quote?.supplier),
    packLabel: str(quote?.packLabel) || (sized ? `${entry.amount} ${entry.unit === "flOz" ? "fl oz" : entry.unit}` : ""),
    packSizeG: sized,
    packQty: 0,
    priceUsd: price,
    url: str(quote?.url),
    checkedDate: str(quote?.checkedDate),
    entryAmount: sized === packSizeG && packSizeG > 0 ? entry.amount : sized,
    entryUnit: sized === packSizeG && packSizeG > 0 ? entry.unit : "g",
  };
}

export function bulkFromContainer(raw: LooseRecord): BulkPrice {
  if (isRecord(raw.bulk) && (num(raw.bulk.packQty) > 0 || num(raw.bulk.priceUsd) > 0 || str(raw.bulk.packLabel))) {
    return normalizeBulk(raw.bulk, "count");
  }
  const quotes = Array.isArray(raw.quotes) ? (raw.quotes.filter(isRecord) as LooseQuote[]) : [];
  const quote = pickQuote(quotes, raw.activeQuoteId, "unitCostUsd");
  const packQty = Math.max(0, Math.round(num(quote?.packQty)));
  const priceUsd = num(quote?.priceUsd);
  const override = raw.costOverrideUsd == null ? null : num(raw.costOverrideUsd, Number.NaN);
  const price = override != null && Number.isFinite(override) && packQty > 0 ? override * packQty : priceUsd;
  return {
    supplier: str(quote?.supplier),
    packLabel: str(quote?.packLabel) || (packQty ? `Pack of ${packQty}` : ""),
    packSizeG: 0,
    packQty,
    priceUsd: price,
    url: str(quote?.url),
    checkedDate: str(quote?.checkedDate),
    entryAmount: packQty,
    entryUnit: "g",
  };
}

function normalizeBulk(raw: LooseRecord, kind: "mass" | "count"): BulkPrice {
  const packSizeG = kind === "mass" ? num(raw.packSizeG) : 0;
  const packQty = kind === "count" ? Math.max(0, Math.round(num(raw.packQty))) : 0;
  const entryUnit = raw.entryUnit;
  const unit = entryUnit === "kg" || entryUnit === "oz" || entryUnit === "lb" || entryUnit === "mL" || entryUnit === "flOz" || entryUnit === "g" ? entryUnit : "g";
  const entryAmount = num(raw.entryAmount, kind === "count" ? packQty : packSizeG);
  return {
    supplier: str(raw.supplier),
    packLabel: str(raw.packLabel),
    packSizeG,
    packQty,
    priceUsd: num(raw.priceUsd),
    url: str(raw.url),
    checkedDate: str(raw.checkedDate),
    entryAmount,
    entryUnit: unit,
  };
}

function asUnit(value: unknown, fallback: MeasureUnit = "g"): MeasureUnit {
  return value === "kg" || value === "oz" || value === "lb" || value === "mL" || value === "flOz" || value === "g" ? value : fallback;
}

function readSuppliers(raw: unknown): Supplier[] {
  if (!Array.isArray(raw)) return [];
  const suppliers: Supplier[] = [];
  for (const item of raw) {
    if (!isRecord(item) || !str(item.id)) continue;
    const id = str(item.id);
    const name = str(item.name, "Supplier");
    const threshold = item.freeShippingThresholdUSD;
    suppliers.push({
      id,
      name,
      flatShippingUSD: "flatShippingUSD" in item ? (item.flatShippingUSD == null || item.flatShippingUSD === "" ? null : num(item.flatShippingUSD)) : 0,
      freeShippingThresholdUSD: threshold == null || threshold === "" ? null : num(threshold),
      handlingFeeUSD: handlingFeeFrom("handlingFeeUSD" in item ? item.handlingFeeUSD : undefined, id, name),
      userShippingEstimateUSD:
        item.userShippingEstimateUSD == null || item.userShippingEstimateUSD === "" ? null : num(item.userShippingEstimateUSD),
      notes: str(item.notes),
      sourceUrl: str(item.sourceUrl),
    });
  }
  return suppliers;
}

function ensureSupplier(suppliers: Supplier[], id: string, name: string): string {
  const found = suppliers.find((supplier) => supplier.id === id);
  if (found) return found.id;
  suppliers.push(id === UNKNOWN_SUPPLIER_ID ? unknownSupplier() : blankSupplier(id, name));
  return id;
}

/** Match a v2 bulk supplier name to a supplier record, or file the pack under Unknown supplier. */
export function supplierForBulkName(name: string, suppliers: Supplier[]): string {
  const trimmed = name.trim();
  if (!trimmed) return ensureSupplier(suppliers, UNKNOWN_SUPPLIER_ID, "Unknown supplier");
  const existing = suppliers.find((supplier) => supplier.name.trim().toLowerCase() === trimmed.toLowerCase() || supplier.id === trimmed);
  if (existing) return existing.id;
  let id = supplierIdFromName(trimmed);
  let n = 2;
  while (suppliers.some((supplier) => supplier.id === id && supplier.name.trim().toLowerCase() !== trimmed.toLowerCase())) {
    id = `${supplierIdFromName(trimmed)}-${n++}`;
  }
  return ensureSupplier(suppliers, id, trimmed);
}

export function purchaseOptionFromBulk(ingredientId: string, bulk: BulkPrice, supplierId: string): PurchaseOption {
  return {
    id: `${ingredientId}-bulk`,
    supplierId,
    sizeValue: bulk.entryAmount,
    sizeUnit: bulk.entryUnit,
    priceUSD: bulk.priceUsd,
    url: bulk.url,
    checkedDate: bulk.checkedDate,
  };
}

function optionFromRecord(raw: LooseRecord, ingredientId: string, index: number, suppliers: Supplier[]): PurchaseOption {
  const supplierId = str(raw.supplierId);
  const resolved = supplierId
    ? ensureSupplier(suppliers, supplierId, str(raw.supplier, supplierId))
    : supplierForBulkName(str(raw.supplier), suppliers);
  return {
    id: str(raw.id, `${ingredientId}-pack-${index + 1}`),
    supplierId: resolved,
    sizeValue: num(raw.sizeValue, num(raw.entryAmount)),
    sizeUnit: asUnit(raw.sizeUnit, asUnit(raw.entryUnit)),
    priceUSD: num(raw.priceUSD, num(raw.priceUsd)),
    url: str(raw.url),
    checkedDate: str(raw.checkedDate),
  };
}

function purchaseOptionsFrom(raw: LooseRecord, suppliers: Supplier[]): PurchaseOption[] {
  if (Array.isArray(raw.purchaseOptions)) {
    return raw.purchaseOptions.filter(isRecord).map((option, index) => optionFromRecord(option, str(raw.id), index, suppliers));
  }
  const bulk = bulkFromIngredient(raw);
  const hasPrice = bulk.packSizeG > 0 || bulk.priceUsd > 0 || Boolean(bulk.packLabel) || Boolean(bulk.supplier);
  if (!hasPrice) return [];
  return [purchaseOptionFromBulk(str(raw.id), bulk, supplierForBulkName(bulk.supplier, suppliers))];
}

function minStockFrom(raw: LooseRecord): StockAmount {
  if (isRecord(raw.minStock)) {
    return { value: num(raw.minStock.value), unit: asUnit(raw.minStock.unit) };
  }
  return { value: num(raw.reorderThresholdG), unit: "g" };
}

function migrateIngredient(raw: unknown, suppliers: Supplier[]): Ingredient | null {
  if (!isRecord(raw) || !str(raw.id)) return null;
  const ingredient = { ...(raw as unknown as Ingredient & { bulk?: unknown; quotes?: unknown; activeQuoteId?: unknown; costOverridePerG?: unknown }) };
  const minStock = minStockFrom(raw);
  const category = str(raw.category);
  delete ingredient.bulk;
  delete ingredient.quotes;
  delete ingredient.activeQuoteId;
  delete ingredient.costOverridePerG;
  return {
    ...ingredient,
    id: str(raw.id),
    name: str(raw.name),
    inciName: str(raw.inciName),
    category,
    notes: str(raw.notes),
    shelfLifeMonths: raw.shelfLifeMonths == null || raw.shelfLifeMonths === "" ? null : num(raw.shelfLifeMonths),
    purchaseOptions: purchaseOptionsFrom(raw, suppliers),
    minStock,
    reorderThresholdG: displayToGrams(minStock.value, minStock.unit, densityGPerMl(category) ?? 1),
  };
}

function migrateContainerOption(raw: unknown, index: number, containerId: string): ContainerPurchaseOption | null {
  if (!isRecord(raw)) return null;
  const packQty = Math.max(0, Math.round(num(raw.packQty)));
  if (!packQty) return null;
  return {
    id: str(raw.id) || `${containerId}-pack-${index}`,
    supplierId: str(raw.supplierId) || UNKNOWN_SUPPLIER_ID,
    packQty,
    priceUSD: num(raw.priceUSD, num(raw.priceUsd)),
    url: str(raw.url),
    checkedDate: str(raw.checkedDate),
    notes: str(raw.notes),
  };
}

function positiveOrNull(value: unknown): number | null {
  const n = num(value, Number.NaN);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function migrateDimensions(raw: unknown): ContainerDimensions | undefined {
  if (!isRecord(raw)) return undefined;
  return {
    bodyDiameterIn: positiveOrNull(raw.bodyDiameterIn),
    labelHeightIn: positiveOrNull(raw.labelHeightIn),
    lidDiameterIn: positiveOrNull(raw.lidDiameterIn),
    bottomDiameterIn: positiveOrNull(raw.bottomDiameterIn),
  };
}

function migrateContainer(raw: unknown, suppliers: Supplier[]): Container | null {
  if (!isRecord(raw) || !str(raw.id)) return null;
  const container = raw as unknown as Container;
  const bulk = bulkFromContainer(raw);
  const id = str(raw.id);
  const options = Array.isArray(raw.purchaseOptions)
    ? raw.purchaseOptions.map((item, index) => migrateContainerOption(item, index, id)).filter((item): item is ContainerPurchaseOption => Boolean(item))
    : containerOptionsFromBulk({ id, bulk }, suppliers);
  return {
    ...container,
    id: str(raw.id),
    name: str(raw.name),
    type: str(raw.type),
    sizeLabel: str(raw.sizeLabel),
    approxFillG: num(raw.approxFillG),
    notes: str(raw.notes),
    bulk,
    purchaseOptions: options,
    reorderThresholdUnits: num(raw.reorderThresholdUnits),
    dimensions: migrateDimensions(raw.dimensions),
  };
}

function preferredFrom(raw: LooseRecord, version: FormulaVersion | undefined): PreferredBatch {
  if (isRecord(raw.preferredBatch)) {
    const batch = raw.preferredBatch;
    const mode = batch.mode === "count" ? "count" : "weight";
    return {
      mode,
      containerId: typeof batch.containerId === "string" ? batch.containerId : null,
      containerCount: Math.max(0, Math.floor(num(batch.containerCount))),
      weightG: num(batch.weightG, version?.batchSizeDefaultG ?? 0),
      overagePct: num(batch.overagePct, mode === "count" ? 5 : 0),
    };
  }
  const weightG = version?.batchSizeDefaultG ?? 100;
  return {
    mode: "weight",
    containerId: version?.defaultContainerId ?? null,
    containerCount: 12,
    weightG,
    overagePct: 0,
  };
}

function migrateFormula(raw: unknown): Formula | null {
  if (!isRecord(raw) || !str(raw.id)) return null;
  const versions = Array.isArray(raw.versions) ? raw.versions.filter(isRecord).map(migrateVersion) : [];
  const draft = isRecord(raw.draft) ? migrateVersion(raw.draft) : null;
  const sources = Array.isArray(raw.sources)
    ? raw.sources.filter(isRecord).map((item) => ({ title: str(item.title), url: str(item.url) })).filter((item) => item.url)
    : undefined;
  return withRecipeArt({
    id: str(raw.id),
    createdAt: str(raw.createdAt),
    versions,
    draft,
    preferredBatch: preferredFrom(raw, versions.at(-1) ?? draft ?? undefined),
    image: typeof raw.image === "string" && raw.image ? raw.image : undefined,
    summary: typeof raw.summary === "string" && raw.summary ? raw.summary : undefined,
    sources,
  });
}

function migrateVersion(raw: LooseRecord): FormulaVersion {
  const version = raw as unknown as FormulaVersion;
  return {
    ...version,
    id: str(raw.id),
    versionLabel: str(raw.versionLabel),
    ingredients: Array.isArray(raw.ingredients) ? (raw.ingredients as FormulaVersion["ingredients"]) : [],
    steps: Array.isArray(raw.steps) ? raw.steps.filter((step): step is string => typeof step === "string") : [],
    notes: str(raw.notes),
    inciMinorOrder: Array.isArray(raw.inciMinorOrder) ? raw.inciMinorOrder.filter((item): item is string => typeof item === "string") : [],
    directions: typeof raw.directions === "string" ? raw.directions : undefined,
    warnings: typeof raw.warnings === "string" ? raw.warnings : undefined,
    batchSizeDefaultG: num(raw.batchSizeDefaultG),
    recommendedContainerIds: Array.isArray(raw.recommendedContainerIds)
      ? raw.recommendedContainerIds.filter((item): item is string => typeof item === "string")
      : [],
  };
}

function migrateIngredientLot(raw: unknown): IngredientLot | null {
  if (!isRecord(raw) || !str(raw.id)) return null;
  const qtyOriginalG = num(raw.qtyOriginalG, num(raw.qtyRemainingG));
  const unitCostPerG = num(raw.unitCostPerG);
  const paidUsd = raw.paidUsd == null ? unitCostPerG * qtyOriginalG : num(raw.paidUsd);
  return {
    ...(raw as unknown as IngredientLot),
    id: str(raw.id),
    ingredientId: str(raw.ingredientId),
    lotCode: str(raw.lotCode),
    supplier: str(raw.supplier),
    qtyRemainingG: num(raw.qtyRemainingG),
    qtyOriginalG,
    paidUsd,
    unitCostPerG: qtyOriginalG > 0 ? paidUsd / qtyOriginalG : unitCostPerG,
    purchaseDate: str(raw.purchaseDate),
    expirationDate: str(raw.expirationDate),
    notes: str(raw.notes),
  };
}

/**
 * The receive form once defaulted an unknown shelf life to "expires the day it was bought".
 * Those lots would now be skipped as expired, so clear that date when the material has no shelf life.
 */
export function repairSameDayExpiry(ingredients: Ingredient[], lots: IngredientLot[]): IngredientLot[] {
  const undated = new Set(ingredients.filter((item) => item.shelfLifeMonths == null).map((item) => item.id));
  return lots.map((lot) =>
    undated.has(lot.ingredientId) && lot.expirationDate && lot.expirationDate === lot.purchaseDate ? { ...lot, expirationDate: "" } : lot,
  );
}

/**
 * An earlier supplier import had no idea about containers, so packaging rows became raw materials
 * (for example "0.15 oz Twist-Up Lip Balm Tubes"). Drop those when nothing refers to them.
 */
function isPackagingInci(inci: string): boolean {
  const text = inci.trim().toLowerCase();
  return !text || text.startsWith("n/a");
}

export function withoutContainerLookalikes<
  T extends { ingredients: Ingredient[]; containers: Container[]; formulas: Formula[]; ingredientLots: IngredientLot[] },
>(state: T): T {
  const containerNames = new Set(state.containers.map((item) => item.name.trim().toLowerCase()).filter(Boolean));
  const used = new Set<string>();
  for (const formula of state.formulas) for (const version of formula.versions) for (const line of version.ingredients) used.add(line.ingredientId);
  for (const lot of state.ingredientLots) used.add(lot.ingredientId);
  const ingredients = state.ingredients.filter((item) => !(containerNames.has(item.name.trim().toLowerCase()) && isPackagingInci(item.inciName) && !used.has(item.id)));
  return ingredients.length === state.ingredients.length ? state : { ...state, ingredients };
}

function migrateContainerLot(raw: unknown): ContainerLot | null {
  if (!isRecord(raw) || !str(raw.id)) return null;
  const qtyOriginal = num(raw.qtyOriginal, num(raw.qtyRemaining));
  const unitCostUsd = num(raw.unitCostUsd);
  const paidUsd = raw.paidUsd == null ? unitCostUsd * qtyOriginal : num(raw.paidUsd);
  return {
    ...(raw as unknown as ContainerLot),
    id: str(raw.id),
    containerId: str(raw.containerId),
    lotCode: str(raw.lotCode),
    supplier: str(raw.supplier),
    qtyRemaining: num(raw.qtyRemaining),
    qtyOriginal,
    paidUsd,
    unitCostUsd: qtyOriginal > 0 ? paidUsd / qtyOriginal : unitCostUsd,
    purchaseDate: str(raw.purchaseDate),
    expirationDate: str(raw.expirationDate),
    notes: str(raw.notes),
  };
}

function migrateSettings(raw: LooseRecord | undefined, now: string): AppSettings {
  const base = defaultSettings(now);
  if (!raw) return base;
  return {
    ...base,
    theme: raw.theme === "dark" ? "dark" : "light",
    // Benches saved before the temperature setting existed switch once to US units (°F, oz), the new default.
    unitSystem: raw.temperatureUnit === "C" || raw.temperatureUnit === "F" ? unitSystemFrom(raw) : "imperial",
    temperatureUnit: raw.temperatureUnit === "C" ? "C" : "F",
    waterInciName: raw.waterInciName === "Water (Aqua)" ? "Water (Aqua)" : "Aqua",
    showCommonNames: Boolean(raw.showCommonNames),
    githubToken: str(raw.githubToken),
    gistId: typeof raw.gistId === "string" ? raw.gistId : null,
    lastSyncedAt: typeof raw.lastSyncedAt === "string" ? raw.lastSyncedAt : null,
    lastSyncedRevision: typeof raw.lastSyncedRevision === "string" ? raw.lastSyncedRevision : null,
    localRevision: num(raw.localRevision, 1),
    syncedLocalRevision: num(raw.syncedLocalRevision, 1),
    dataUpdatedAt: str(raw.dataUpdatedAt, now),
  };
}

export interface LooseBundle {
  schemaVersion?: number;
  app?: string;
  exportedAt?: string;
  dataUpdatedAt?: string;
  suppliers?: unknown[];
  ingredients?: unknown[];
  containers?: unknown[];
  formulas?: unknown[];
  ingredientLots?: unknown[];
  containerLots?: unknown[];
  batches?: unknown[];
  caveats?: unknown[];
  preferences?: LooseRecord;
}

export function migrateBundle(raw: LooseBundle, now = new Date().toISOString()): {
  schemaVersion: number;
  app: "BalmBench";
  exportedAt: string;
  dataUpdatedAt: string;
  suppliers: Supplier[];
  ingredients: Ingredient[];
  containers: Container[];
  formulas: Formula[];
  ingredientLots: IngredientLot[];
  containerLots: ContainerLot[];
  batches: CompletedBatch[];
  caveats: string[];
  preferences: Pick<AppSettings, "theme" | "unitSystem" | "temperatureUnit" | "waterInciName" | "showCommonNames"> & { weightUnit: "g" | "oz" };
} {
  const settings = migrateSettings(raw.preferences, str(raw.dataUpdatedAt, now));
  const suppliers = readSuppliers(raw.suppliers);
  const ingredients = (raw.ingredients ?? []).map((item) => migrateIngredient(item, suppliers)).filter((item): item is Ingredient => Boolean(item));
  return withoutContainerLookalikes({
    schemaVersion: SCHEMA_VERSION,
    app: "BalmBench",
    exportedAt: str(raw.exportedAt, now),
    dataUpdatedAt: settings.dataUpdatedAt,
    suppliers,
    ingredients,
    containers: (raw.containers ?? []).map((item) => migrateContainer(item, suppliers)).filter((item): item is Container => Boolean(item)),
    formulas: (raw.formulas ?? []).map(migrateFormula).filter((item): item is Formula => Boolean(item)),
    ingredientLots: repairSameDayExpiry(
      ingredients,
      (raw.ingredientLots ?? []).map(migrateIngredientLot).filter((item): item is IngredientLot => Boolean(item)),
    ),
    containerLots: (raw.containerLots ?? []).map(migrateContainerLot).filter((item): item is ContainerLot => Boolean(item)),
    batches: (raw.batches ?? []).filter(isRecord) as unknown as CompletedBatch[],
    caveats: (raw.caveats ?? []).filter((item): item is string => typeof item === "string"),
    preferences: {
      theme: settings.theme,
      unitSystem: settings.unitSystem,
      temperatureUnit: settings.temperatureUnit,
      weightUnit: settings.unitSystem === "imperial" ? "oz" : "g",
      waterInciName: settings.waterInciName,
      showCommonNames: settings.showCommonNames,
    },
  });
}

export function migrateState(input: unknown, now = new Date().toISOString()): AppState {
  if (!isRecord(input)) return createSeedState(now);
  if (input.app === "BalmBench") {
    const bundle = migrateBundle(input as LooseBundle, now);
    const seed = createSeedState(now);
    return {
      ...seed,
      ...bundle,
      schemaVersion: SCHEMA_VERSION,
      suppliers: bundle.suppliers,
      settings: {
        ...seed.settings,
        ...bundle.preferences,
        dataUpdatedAt: bundle.dataUpdatedAt,
      },
    };
  }
  if (!Array.isArray(input.ingredients) || !isRecord(input.settings)) return createSeedState(now);
  const settings = migrateSettings(input.settings, now);
  const suppliers = readSuppliers(input.suppliers);
  const ingredients = input.ingredients.map((item) => migrateIngredient(item, suppliers)).filter((item): item is Ingredient => Boolean(item));
  return withoutContainerLookalikes({
    schemaVersion: SCHEMA_VERSION,
    suppliers,
    ingredients,
    containers: Array.isArray(input.containers)
      ? input.containers.map((item) => migrateContainer(item, suppliers)).filter((item): item is Container => Boolean(item))
      : [],
    formulas: Array.isArray(input.formulas) ? input.formulas.map(migrateFormula).filter((item): item is Formula => Boolean(item)) : [],
    ingredientLots: Array.isArray(input.ingredientLots)
      ? repairSameDayExpiry(ingredients, input.ingredientLots.map(migrateIngredientLot).filter((item): item is IngredientLot => Boolean(item)))
      : [],
    containerLots: Array.isArray(input.containerLots)
      ? input.containerLots.map(migrateContainerLot).filter((item): item is ContainerLot => Boolean(item))
      : [],
    batches: Array.isArray(input.batches) ? (input.batches.filter(isRecord) as unknown as CompletedBatch[]) : [],
    caveats: Array.isArray(input.caveats) ? input.caveats.filter((item): item is string => typeof item === "string") : [],
    settings,
  });
}
