import {
  AVERY_LAYOUTS,
  CUSTOM_LAYOUT_ID,
  MIN_INGREDIENT_PT,
  customLayoutFor,
  largestFittingScale,
  layoutProblems,
  layoutsFor,
  safePaddingIn,
  scaledSizes,
  suggestTemplate,
} from "./labels";

describe("Avery label sheets", () => {
  it("keeps every layout inside a US Letter sheet", () => {
    for (const layout of AVERY_LAYOUTS) {
      const right = layout.leftIn + (layout.columns - 1) * layout.pitchXIn + layout.widthIn;
      const bottom = layout.topIn + (layout.rows - 1) * layout.pitchYIn + layout.heightIn;
      expect(right, layout.id).toBeLessThanOrEqual(8.51);
      expect(bottom, layout.id).toBeLessThanOrEqual(11.01);
      expect(layout.columns * layout.rows).toBeGreaterThan(0);
    }
  });

  it("offers a few layouts per template and uses the badge on the 4 oz jar", () => {
    expect(layoutsFor("tube").length).toBeGreaterThanOrEqual(3);
    expect(layoutsFor("tin").every((layout) => layout.shape === "round" && layout.logo === "lockup")).toBe(true);
    expect(suggestTemplate("jar", 113.4)).toEqual({ template: "jar", layoutId: "5168" });
    expect(suggestTemplate("tube", 4.25).layoutId).toBe("94233");
    expect(layoutsFor("tube").map((layout) => layout.id)).toEqual(["94233", "94093", "ol421"]);
    expect(layoutsFor("tube").some((layout) => layout.id.startsWith("516"))).toBe(false);
    expect(AVERY_LAYOUTS.find((layout) => layout.id === "5168")?.logo).toBe("badge");
  });
});

describe("label fitting and custom sheets", () => {
  it("keeps round-label text inside the inscribed square", () => {
    const pad = safePaddingIn({ shape: "round", widthIn: 2, heightIn: 2 });
    // The content square's corner must sit inside the circle.
    const half = 1 - pad.x;
    expect(Math.hypot(half, half)).toBeLessThanOrEqual(1);
    expect(safePaddingIn({ shape: "rect", widthIn: 4, heightIn: 2 }).x).toBeGreaterThan(0.05);
  });

  it("finds the largest fitting scale and reports when even the floor does not fit", () => {
    expect(largestFittingScale((scale) => scale <= 1.7, 1, 2.4)).toBeCloseTo(1.7, 2);
    expect(largestFittingScale(() => true, 1, 2.4)).toBe(2.4);
    expect(largestFittingScale(() => false, 1, 2.4)).toBeNull();
  });

  it("never sizes the ingredient list below the legibility floor", () => {
    for (const layout of AVERY_LAYOUTS) expect(scaledSizes(layout, 1).ingredientPt).toBeGreaterThanOrEqual(MIN_INGREDIENT_PT);
  });

  it("validates a custom sheet in plain words", () => {
    const good = customLayoutFor("jar", { widthIn: 4, heightIn: 2, columns: 2, rows: 5, topIn: 0.5, leftIn: 0.15625, pitchXIn: 4.1875, pitchYIn: 2 });
    expect(layoutProblems(good)).toEqual([]);
    expect(layoutProblems({ ...good, pitchXIn: 3 })[0]).toMatch(/overlap/);
    expect(layoutProblems({ ...good, columns: 3 }).some((problem) => problem.includes("past the 8.5 in sheet"))).toBe(true);
    const round = customLayoutFor("tin", { shape: "round", widthIn: 1.5, heightIn: 9 });
    expect(round.heightIn).toBe(1.5);
    expect(customLayoutFor("tube", null).id).toBe(CUSTOM_LAYOUT_ID);
  });

  it("has no built-in sheet with a problem", () => {
    for (const layout of AVERY_LAYOUTS) expect(layoutProblems(layout), layout.id).toEqual([]);
  });
});
