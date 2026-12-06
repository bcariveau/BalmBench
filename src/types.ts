export type ProductType = "lip" | "bodyLotion";
export type Phase = "water" | "oil" | "cool_down";
export type Severity = "error" | "warning" | "info";
export type ThemeMode = "light" | "dark";
export type UnitSystem = "metric" | "imperial";
export type MeasureUnit = "g" | "kg" | "oz" | "lb" | "mL" | "flOz";
export type WaterInciName = "Aqua" | "Water (Aqua)";

export interface UsageRange {
  min: number;
  max: number;
}

export interface PhWindow {
  min: number;
  max: number;
}

export interface TempRange {
  min?: number;
  max?: number;
}

export interface MaxSafePct {
  lip: number | null;
  bodyLotion: number | null;
  notes?: string;
}

/** One current bulk purchase. Cost per gram or per container is price ÷ pack size. Containers still use this. */
export interface BulkPrice {
  supplier: string;
  packLabel: string;
  /** Ingredient pack weight in grams. Zero for containers. */
  packSizeG: number;
  /** Container pack count. Zero for ingredients. */
  packQty: number;
  priceUsd: number;
  url: string;
  checkedDate: string;
  /** Amount the maker typed, so a 1 lb pack redisplays as 1 lb. */
  entryAmount: number;
  entryUnit: MeasureUnit;
}

/** A vendor the bench can order raw materials from. */
export interface Supplier {
  id: string;
  name: string;
  /** Null when no flat rate is published. A number, including 0, is a known rate. */
  flatShippingUSD: number | null;
  /** Null when the supplier never publishes a free-shipping threshold. */
  freeShippingThresholdUSD: number | null;
  /** Charged on every order to this supplier, on top of shipping. */
  handlingFeeUSD: number;
  /** Fills in a null flat rate. Null when the user has not estimated shipping. */
  userShippingEstimateUSD: number | null;
  notes: string;
  sourceUrl: string;
}

/** One purchasable pack of a raw material. Size is the amount the maker typed; grams come from the unit conversion. */
export interface PurchaseOption {
  id: string;
  supplierId: string;
  sizeValue: number;
  sizeUnit: MeasureUnit;
  priceUSD: number;
  url: string;
  checkedDate: string;
  /** Grade or variant, e.g. "Certified organic". Tells two same-size packs from one supplier apart. */
  notes?: string;
}

/** A stock target stored in the unit the maker entered. */
export interface StockAmount {
  value: number;
  unit: MeasureUnit;
}

export interface Ingredient {
  id: string;
  name: string;
  inciName: string;
  category: string;
  defaultPhase: Phase;
  typicalUsagePct: UsageRange;
  maxSafePct: MaxSafePct;
  lipSafe: boolean;
  /** Null when the maker has not recorded a shelf life. */
  shelfLifeMonths: number | null;
  phWindow: PhWindow | null;
  phototoxic: boolean | null;
  notes: string;
  pricingStatus?: string;
  purchaseOptions: PurchaseOption[];
  /** Stock to have left after the planned batches. */
  minStock: StockAmount;
  /** Gram equivalent of minStock, kept so older low-stock checks still read. */
  reorderThresholdG: number;
}

/** One purchasable pack of empty containers: how many come in it and what it costs. */
export interface ContainerPurchaseOption {
  id: string;
  supplierId: string;
  packQty: number;
  priceUSD: number;
  url: string;
  checkedDate: string;
  /** Color, material, stock number: anything that tells two same-size packs apart. */
  notes: string;
}

/** Measurements of the empty container where labels go, in inches. Null when not measured. */
export interface ContainerDimensions {
  /** Outside diameter of the body a side label wraps around. */
  bodyDiameterIn: number | null;
  /** Straight height a side label can cover, between the cap or shoulder and the base. */
  labelHeightIn: number | null;
  /** Diameter of the flat lid face, for a lid label. */
  lidDiameterIn: number | null;
  /** Diameter of the flat bottom, for an ingredient label underneath. Missing on older benches. */
  bottomDiameterIn?: number | null;
}

export interface Container {
  id: string;
  name: string;
  type: string;
  sizeLabel: string;
  approxFillG: number;
  notes: string;
  /** Legacy single pack price. Purchase options take over when there are any. */
  bulk: BulkPrice;
  purchaseOptions: ContainerPurchaseOption[];
  reorderThresholdUnits: number;
  /** Optional. Lets the label dialog warn when a sheet will not fit this container. */
  dimensions?: ContainerDimensions;
}

export interface FormulaIngredient {
  ingredientId: string;
  pct: number;
  phase: Phase;
}

export interface FormulaVersion {
  id: string;
  versionLabel: string;
  createdAt: string;
  changeNote: string;
  name: string;
  productType: ProductType;
  isAnhydrous: boolean;
  targetPhRange: PhWindow | null;
  recommendedContainerIds: string[];
  defaultContainerId: string | null;
  batchSizeDefaultG: number;
  estimatedShelfLifeMonths: number;
  phaseTempsC: {
    melt?: TempRange;
    waterHeat?: TempRange;
    oilHeat?: TempRange;
    coolDownAdd?: TempRange;
    pour?: TempRange;
  };
  ingredients: FormulaIngredient[];
  steps: string[];
  notes: string;
  inciMinorOrder: string[];
  directions?: string;
  warnings?: string;
}

/** Making size for a formula. Amounts stay in grams; the container count uses that container's fill weight. */
export interface PreferredBatch {
  mode: "weight" | "count";
  containerId: string | null;
  containerCount: number;
  weightG: number;
  overagePct: number;
}

export interface RecipeSource {
  title: string;
  url: string;
}

export interface Formula {
  id: string;
  createdAt: string;
  versions: FormulaVersion[];
  draft: FormulaVersion | null;
  preferredBatch: PreferredBatch;
  /** Illustration path under the app's public folder, e.g. "recipes/sweet-orange-lip-balm.svg". */
  image?: string;
  /** One line for the recipe list. */
  summary?: string;
  /** Published recipes or supplier guides the formula is based on. */
  sources?: RecipeSource[];
}

export interface IngredientLot {
  id: string;
  ingredientId: string;
  lotCode: string;
  supplier: string;
  qtyRemainingG: number;
  qtyOriginalG: number;
  /** What was actually paid for this receipt. */
  paidUsd: number;
  unitCostPerG: number;
  purchaseDate: string;
  expirationDate: string;
  notes: string;
}

export interface ContainerLot {
  id: string;
  containerId: string;
  lotCode: string;
  supplier: string;
  qtyRemaining: number;
  qtyOriginal: number;
  /** What was actually paid for this receipt. */
  paidUsd: number;
  unitCostUsd: number;
  purchaseDate: string;
  expirationDate: string;
  notes: string;
}

export interface RawDeduction {
  lotId: string;
  lotCode: string;
  supplier: string;
  ingredientId: string;
  ingredientName: string;
  grams: number;
  unitCostPerG: number;
  expirationDate: string;
}

export interface ContainerDeduction {
  lotId: string;
  lotCode: string;
  supplier: string;
  containerId: string;
  containerName: string;
  units: number;
  unitCostUsd: number;
  expirationDate: string;
}

export interface Shortage {
  kind: "ingredient" | "container";
  id: string;
  name: string;
  needed: number;
  available: number;
  unit: "g" | "units";
}

export interface IngredientSnapshot {
  id: string;
  name: string;
  inciName: string;
  category: string;
  defaultPhase: Phase;
  typicalUsagePct: UsageRange;
  maxSafePct: MaxSafePct;
  lipSafe: boolean;
  shelfLifeMonths: number | null;
  phWindow: PhWindow | null;
  phototoxic: boolean | null;
  notes: string;
}

export interface FinishedAdjustment {
  at: string;
  delta: number;
  reason: "personal" | "gifted" | "sold" | "damaged" | "correction";
  note: string;
}

export interface CompletedBatch {
  id: string;
  lotCode: string;
  formulaId: string;
  versionId: string;
  versionLabel: string;
  versionSnapshot: FormulaVersion;
  ingredientSnapshots: IngredientSnapshot[];
  containerId: string;
  containerName: string;
  fillWeightG: number;
  madeDate: string;
  expirationDate: string;
  batchWeightG: number;
  unitsProduced: number;
  unitsRemaining: number;
  overagePct: number;
  scaleMode: "weight" | "count";
  rawDeductions: RawDeduction[];
  containerDeductions: ContainerDeduction[];
  shortages: Shortage[];
  ingredientCogs: number;
  containerCogs: number;
  labelMiscCost: number;
  batchCogs: number;
  unitCogs: number;
  notes: string;
  rdOverride: boolean;
  adjustments: FinishedAdjustment[];
  createdAt: string;
}

export type TemperatureUnit = "F" | "C";

export interface AppSettings {
  theme: ThemeMode;
  unitSystem: UnitSystem;
  /** How temperatures read everywhere. Recipes always store °C; this only changes the display. */
  temperatureUnit: TemperatureUnit;
  waterInciName: WaterInciName;
  showCommonNames: boolean;
  githubToken: string;
  gistId: string | null;
  lastSyncedAt: string | null;
  lastSyncedRevision: string | null;
  localRevision: number;
  syncedLocalRevision: number;
  dataUpdatedAt: string;
}

export interface AppState {
  schemaVersion: number;
  suppliers: Supplier[];
  ingredients: Ingredient[];
  containers: Container[];
  formulas: Formula[];
  ingredientLots: IngredientLot[];
  containerLots: ContainerLot[];
  batches: CompletedBatch[];
  caveats: string[];
  settings: AppSettings;
}

export interface GuardrailFinding {
  ruleId: string;
  severity: Severity;
  message: string;
  ingredientId?: string;
}
