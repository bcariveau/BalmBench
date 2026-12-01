import { GRAMS_PER_OZ } from "./format";
import { displayToGrams, formatMass, formatQuantity, formatVolume, gramsToDisplay, netWeightLabel } from "./units";

describe("unit system", () => {
  it("stores imperial and metric entries as grams", () => {
    expect(displayToGrams(1, "lb")).toBeCloseTo(GRAMS_PER_OZ * 16, 4);
    expect(displayToGrams(0.15, "oz")).toBeCloseTo(0.15 * GRAMS_PER_OZ, 4);
    expect(displayToGrams(1, "kg")).toBe(1000);
    expect(gramsToDisplay(displayToGrams(5, "lb"), "lb")).toBeCloseTo(5, 6);
  });

  it("shows grams or kilograms, and ounces or pounds", () => {
    expect(formatMass(4.25, "metric")).toBe("4.25 g");
    expect(formatMass(113.4, "metric")).toBe("113.4 g");
    expect(formatMass(2268, "metric")).toBe("2.27 kg");
    expect(formatMass(4.25, "imperial")).toBe("0.15 oz");
    expect(formatMass(113.4, "imperial")).toBe("4 oz");
    expect(formatMass(GRAMS_PER_OZ * 16, "imperial")).toBe("1 lb");
  });

  it("shows liquids as milliliters or fluid ounces and labels net weight in both systems", () => {
    expect(formatQuantity(100, "metric", "water")).toBe("100 mL");
    expect(formatVolume(29.5735295625, "imperial")).toBe("1 fl oz");
    expect(formatQuantity(91, "metric", "carrier_oil")).toBe("100 mL");
    expect(netWeightLabel(4.25)).toBe("4.25 g (0.15 oz)");
    expect(netWeightLabel(113.4)).toBe("113.4 g (4 oz)");
  });
});
