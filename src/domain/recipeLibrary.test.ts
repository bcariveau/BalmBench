/** Files under public/, keyed "/public/<path>". Checked at build time, so a missing picture fails the test. */
const PUBLIC = import.meta.glob("/public/**/*.svg");
const exists = (path: string) => `/public/${path}` in PUBLIC;
import { evaluateGuardrails } from "./guardrails";
import { addLibraryRecipes, LIBRARY, libraryFormula, libraryStatus, withRecipeArt } from "./recipeLibrary";
import { createSeedState } from "./seed";

const NOW = "2026-12-06T00:00:00.000Z";

describe("recipe library", () => {
  const seed = createSeedState(NOW);

  it("has eight recipes, each with steps, a summary, an image, and at least one source", () => {
    expect(LIBRARY).toHaveLength(8);
    for (const entry of LIBRARY) {
      expect(entry.steps.length, entry.id).toBeGreaterThanOrEqual(5);
      expect(entry.summary, entry.id).not.toBe("");
      expect(entry.sources.length, entry.id).toBeGreaterThan(0);
      expect(entry.sources.every((source) => source.url.startsWith("https://")), entry.id).toBe(true);
      expect(exists(entry.image), entry.image).toBe(true);
    }
  });

  it("passes every blocking guardrail with the bundled catalog", () => {
    for (const entry of LIBRARY) {
      const version = libraryFormula(entry, NOW).versions[0];
      const errors = evaluateGuardrails(version, seed.ingredients).filter((finding) => finding.severity === "error");
      expect(errors, entry.id).toEqual([]);
    }
  });

  it("uses only catalog ingredients that can be bought, and catalog containers", () => {
    for (const entry of LIBRARY) {
      for (const line of entry.ingredients) {
        const ingredient = seed.ingredients.find((item) => item.id === line.ingredientId);
        expect(ingredient, `${entry.id}: ${line.ingredientId}`).toBeDefined();
        expect(ingredient?.purchaseOptions.length, `${entry.id}: ${line.ingredientId} has no purchase option`).toBeGreaterThan(0);
      }
      for (const id of entry.recommendedContainerIds) expect(seed.containers.some((item) => item.id === id), `${entry.id}: ${id}`).toBe(true);
    }
  });

  it("adds recipes once, restoring any ingredient, container or supplier the bench is missing", () => {
    const bench = {
      ...seed,
      ingredients: seed.ingredients.filter((item) => item.id !== "ritamulse-scg" && item.id !== "distilled-water"),
      suppliers: seed.suppliers.filter((item) => item.id !== "walmart"),
    };
    expect(libraryStatus(bench).find((row) => row.entry.id === "unscented-daily-lotion")?.missingIngredients.sort()).toEqual(["distilled-water", "ritamulse-scg"]);
    const next = addLibraryRecipes(bench, ["unscented-daily-lotion", "lavender-lotion-bar"], NOW);
    expect(next.formulas.map((formula) => formula.id)).toEqual(expect.arrayContaining(["unscented-daily-lotion", "lavender-lotion-bar"]));
    expect(next.ingredients.find((item) => item.id === "ritamulse-scg")?.purchaseOptions.length).toBeGreaterThan(0);
    expect(next.suppliers.some((item) => item.id === "walmart")).toBe(true);
    const again = addLibraryRecipes(next, ["unscented-daily-lotion"], NOW);
    expect(again.formulas.length).toBe(next.formulas.length);
    expect(libraryStatus(again).filter((row) => row.added)).toHaveLength(2);
    const added = next.formulas.find((formula) => formula.id === "lavender-lotion-bar");
    expect(added?.image).toBe("recipes/lavender-lotion-bar.svg");
    expect(added?.versions[0].productType).toBe("bodyLotion");
  });

  it("gives the two starter recipes their art on older benches", () => {
    const { image, summary, ...bare } = seed.formulas[0];
    expect(image).toBeTruthy();
    expect(withRecipeArt(bare).image).toBe(image);
    expect(withRecipeArt(bare).summary).toBe(summary);
  });
});
