import {
  AVERY_LAYOUTS,
  CUSTOM_LAYOUT_ID,
  containerLabelFit,
  secondLabelSpot,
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

describe("label fit on a measured container", () => {
  const wrap = AVERY_LAYOUTS.find((layout) => layout.id === "94233")!;
  const tall = AVERY_LAYOUTS.find((layout) => layout.id === "94093")!;
  const tin = AVERY_LAYOUTS.find((layout) => layout.id === "22807")!;
  const tube = { bodyDiameterIn: 0.63, labelHeightIn: 1.9, lidDiameterIn: null };

  it("is unchecked until the needed measurements are entered", () => {
    expect(containerLabelFit(wrap, undefined).checked).toBe(false);
    expect(containerLabelFit(tin, tube).checked).toBe(false);
  });

  it("passes a tube wrap that goes around and fits the height", () => {
    const fit = containerLabelFit(wrap, tube);
    expect(fit.checked).toBe(true);
    expect(fit.level === "ok" || fit.level === "info").toBe(true);
  });

  it("flags a label taller than the side as an error", () => {
    const fit = containerLabelFit(tall, tube);
    expect(fit.level).toBe("error");
    expect(fit.notes[0].message).toMatch(/taller than the side/);
  });

  it("warns when a wrap leaves a gap, and when a jar label overlaps itself", () => {
    expect(containerLabelFit(wrap, { ...tube, bodyDiameterIn: 0.8 }).notes.some((note) => note.level === "warn" && /gap/.test(note.message))).toBe(true);
    const jar = AVERY_LAYOUTS.find((layout) => layout.id === "5163-jar")!;
    expect(containerLabelFit(jar, { bodyDiameterIn: 1, labelHeightIn: 2.5, lidDiameterIn: null }).level).toBe("warn");
  });

  it("checks a round label against the lid", () => {
    expect(containerLabelFit(tin, { bodyDiameterIn: null, labelHeightIn: null, lidDiameterIn: 1.9 }).level).toBe("error");
    expect(containerLabelFit(tin, { bodyDiameterIn: null, labelHeightIn: null, lidDiameterIn: 2.6 }).notes[0].level).toBe("info");
    expect(containerLabelFit(tin, { bodyDiameterIn: null, labelHeightIn: null, lidDiameterIn: 2.05 }).level).toBe("ok");
  });

  it("formats lengths in the owner's units", () => {
    const fit = containerLabelFit(tall, tube, (inches) => `${Math.round(inches * 25.4)} mm`);
    expect(fit.notes[0].message).toMatch(/6 mm taller/);
  });
});

describe("second label placement", () => {
  it("puts a second label under tins and jars, and nowhere on a tube", () => {
    expect(secondLabelSpot("tin")?.place).toBe("the bottom of the tin");
    expect(secondLabelSpot("jar")?.place).toBe("the bottom of the jar");
    expect(secondLabelSpot("tube")).toBeNull();
  });

  it("checks an ingredient label against the bottom diameter", () => {
    const tin = AVERY_LAYOUTS.find((layout) => layout.id === "22807")!;
    const dims = { bodyDiameterIn: null, labelHeightIn: null, lidDiameterIn: 2.1, bottomDiameterIn: 1.8 };
    expect(containerLabelFit(tin, dims, undefined, "bottom").level).toBe("error");
    expect(containerLabelFit(tin, { ...dims, bottomDiameterIn: 2.05 }, undefined, "bottom").level).toBe("ok");
    expect(containerLabelFit(tin, { ...dims, bottomDiameterIn: null }, undefined, "bottom").checked).toBe(false);
    const jar = AVERY_LAYOUTS.find((layout) => layout.id === "5163-jar")!;
    expect(containerLabelFit(jar, { ...dims, bottomDiameterIn: 3 }, undefined, "bottom").level).toBe("error");
  });
});
