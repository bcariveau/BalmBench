/** Files under public/, keyed "/public/<path>". Checked at build time, so a missing picture fails the test. */
const PUBLIC = import.meta.glob("/public/**/*.svg");
const exists = (path: string) => `/public/${path}` in PUBLIC;
import { LIBRARY } from "./recipeLibrary";
import { createSeedState } from "./seed";
import { STEP_TITLES, stepKind, type StepKind } from "./steps";

describe("step pictures", () => {
  it("has an icon file for every kind", () => {
    for (const kind of Object.keys(STEP_TITLES)) expect(exists(`steps/${kind}.svg`), kind).toBe(true);
  });

  it("reads common step wording", () => {
    const cases: [string, StepKind][] = [
      ["Weigh every ingredient into its own cup.", "weigh"],
      ["Reweigh the water and top it back up.", "weigh"],
      ["Heat the distilled water to 70–75 °C, covered.", "heat"],
      ["Melt the beeswax and oils to 75–80 °C.", "melt"],
      ["Let it cool, stirring, to 60–65 °C.", "cool"],
      ["Below 45 °C, stir in the Optiphen Plus and vitamin E.", "add"],
      ["Pour the oil phase into the water and blend with a stick blender.", "blend"],
      ["Whip with a hand mixer until fluffy.", "whip"],
      ["Once at room temperature, check the pH.", "ph"],
      ["Pour at 58–62 °C into tubes.", "pour"],
      ["Spoon or pipe into jars and lid.", "fill"],
      ["Leave undisturbed until fully set, then cap.", "set"],
      ["Take the pot off the heat and let it cool, stirring, to 60–65 °C.", "cool"],
      ["Spoon or pipe into jars. Weigh your first full jar to set the fill weight.", "fill"],
      ["Something unusual.", "step"],
    ];
    for (const [text, kind] of cases) expect(stepKind(text), text).toBe(kind);
  });

  it("gives every starter and library step a specific picture", () => {
    const steps = [...createSeedState().formulas.flatMap((formula) => formula.versions[0].steps), ...LIBRARY.flatMap((entry) => entry.steps)];
    expect(steps.filter((step) => stepKind(step) === "step")).toEqual([]);
  });
});
