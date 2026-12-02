import { AVERY_LAYOUTS, layoutsFor, suggestTemplate } from "./labels";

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
