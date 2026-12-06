import library from "../data/recipe-library.json";
import type { AppState, Formula, FormulaVersion, PhWindow, ProductType, RecipeSource, TempRange } from "../types";
import { createSeedState, preferredBatchFor } from "./seed";

interface LibraryEntry {
  id: string;
  name: string;
  productType: ProductType;
  image: string;
  summary: string;
  isAnhydrous: boolean;
  targetPhRange: PhWindow | null;
  recommendedContainerIds: string[];
  batchSizeDefaultG: number;
  estimatedShelfLifeMonths: number;
  phaseTempsC: FormulaVersion["phaseTempsC"];
  ingredients: FormulaVersion["ingredients"];
  steps: string[];
  notes: string;
  directions?: string;
  warnings?: string;
  sources: RecipeSource[];
}

export const LIBRARY_DATE: string = library.generatedDate;
export const LIBRARY_ABOUT: string = library.about;
export const LIBRARY: LibraryEntry[] = library.recipes as LibraryEntry[];

/** Art and one-line summaries for the two starter recipes, which predate the library. */
const STARTER_ART: Record<string, { image: string; summary: string }> = library.art;

/** Give recipes that came from the starter seed or the library their picture and summary, when they have none yet. */
export function withRecipeArt(formula: Formula): Formula {
  if (formula.image) return formula;
  const art = STARTER_ART[formula.id] ?? LIBRARY.find((entry) => entry.id === formula.id);
  if (!art) return formula;
  return { ...formula, image: art.image, summary: formula.summary ?? art.summary };
}

export function libraryFormula(entry: LibraryEntry, createdAt: string): Formula {
  const version: FormulaVersion = {
    id: "v1.0",
    versionLabel: "v1.0",
    createdAt,
    changeNote: `Added from the BalmBench recipe library (${LIBRARY_DATE}).`,
    name: entry.name,
    productType: entry.productType,
    isAnhydrous: entry.isAnhydrous,
    targetPhRange: entry.targetPhRange ? { ...entry.targetPhRange } : null,
    recommendedContainerIds: [...entry.recommendedContainerIds],
    defaultContainerId: entry.recommendedContainerIds[0] ?? null,
    batchSizeDefaultG: entry.batchSizeDefaultG,
    estimatedShelfLifeMonths: entry.estimatedShelfLifeMonths,
    phaseTempsC: structuredClone(entry.phaseTempsC) as Record<string, TempRange>,
    ingredients: entry.ingredients.map((line) => ({ ...line })),
    steps: [...entry.steps],
    notes: entry.notes,
    inciMinorOrder: [],
    directions: entry.directions,
    warnings: entry.warnings,
  };
  return {
    id: entry.id,
    createdAt,
    versions: [version],
    draft: null,
    preferredBatch: preferredBatchFor(version),
    image: entry.image,
    summary: entry.summary,
    sources: entry.sources.map((source) => ({ ...source })),
  };
}

export interface LibraryStatus {
  entry: LibraryEntry;
  /** Already in this bench (same recipe id). */
  added: boolean;
  /** Ingredients the recipe uses that this bench does not have yet; adding the recipe adds them from the catalog. */
  missingIngredients: string[];
  /** Ingredients in the bench that have no purchase option, so they cannot be priced or reordered. */
  unpriced: string[];
}

export function libraryStatus(state: Pick<AppState, "formulas" | "ingredients">): LibraryStatus[] {
  return LIBRARY.map((entry) => {
    const ids = [...new Set(entry.ingredients.map((line) => line.ingredientId))];
    const missingIngredients = ids.filter((id) => !state.ingredients.some((item) => item.id === id));
    const unpriced = ids.filter((id) => {
      const ingredient = state.ingredients.find((item) => item.id === id);
      return ingredient != null && ingredient.purchaseOptions.length === 0;
    });
    return { entry, added: state.formulas.some((formula) => formula.id === entry.id), missingIngredients, unpriced };
  });
}

/**
 * Add library recipes to a bench. Any ingredient or container a recipe needs that the bench lacks is copied
 * from the bundled catalog, with all its pack sizes, so every recipe can be priced and reordered right away.
 */
export function addLibraryRecipes(state: AppState, ids: string[], now = new Date().toISOString()): AppState {
  const catalog = createSeedState(now);
  const ingredients = [...state.ingredients];
  const containers = [...state.containers];
  const suppliers = [...state.suppliers];
  const formulas = [...state.formulas];
  for (const id of ids) {
    const entry = LIBRARY.find((item) => item.id === id);
    if (!entry || formulas.some((formula) => formula.id === id)) continue;
    for (const line of entry.ingredients) {
      if (ingredients.some((item) => item.id === line.ingredientId)) continue;
      const fromCatalog = catalog.ingredients.find((item) => item.id === line.ingredientId);
      if (fromCatalog) ingredients.push(structuredClone(fromCatalog));
    }
    for (const containerId of entry.recommendedContainerIds) {
      if (containers.some((item) => item.id === containerId)) continue;
      const fromCatalog = catalog.containers.find((item) => item.id === containerId);
      if (fromCatalog) containers.push(structuredClone(fromCatalog));
    }
    formulas.push(libraryFormula(entry, now));
  }
  // Suppliers named by copied packs must exist, or the packs show as "Unknown supplier".
  const needed = new Set([...ingredients.flatMap((item) => item.purchaseOptions), ...containers.flatMap((item) => item.purchaseOptions ?? [])].map((option) => option.supplierId));
  for (const supplierId of needed) {
    if (suppliers.some((item) => item.id === supplierId)) continue;
    const fromCatalog = catalog.suppliers.find((item) => item.id === supplierId);
    if (fromCatalog) suppliers.push({ ...fromCatalog });
  }
  return { ...state, ingredients, containers, suppliers, formulas };
}
