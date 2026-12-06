import { GRAMS_PER_OZ } from "./format";
import { displayToGrams, formatMass, formatQuantity, formatVolume, gramsToDisplay, localizeText, netWeightLabel } from "./units";
import { formatTempParts, formatTempRange, tempIn, tempToC } from "./format";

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

describe("units in recipe text", () => {
  it("shows °C written in a recipe as °F, and keeps the matching half of a pair", () => {
    expect(localizeText("Melt to 75–80 °C, then cool to 60 °C.", "F", "imperial")).toBe("Melt to 167–176 °F, then cool to 140 °F.");
    expect(localizeText("Below 45 °C, stir in.", "F", "metric")).toBe("Below 113 °F, stir in.");
    expect(localizeText("Keep below 25 °C (77 °F).", "F", "imperial")).toBe("Keep below 77 °F.");
    expect(localizeText("Keep below 25 °C (77 °F).", "C", "metric")).toBe("Keep below 25 °C.");
    expect(localizeText("Melt to 75–80 °C.", "C", "metric")).toBe("Melt to 75–80 °C.");
  });

  it("shows grams as ounces in imperial and leaves other numbers alone", () => {
    expect(localizeText("100 g fills about 20 tubes.", "F", "imperial")).toBe("3.53 oz fills about 20 tubes.");
    expect(localizeText("A 1.5 kg batch at pH 5.0–5.5.", "F", "imperial")).toBe("A 3.31 lb batch at pH 5.0–5.5.");
    expect(localizeText("100 g fills about 20 tubes.", "F", "metric")).toBe("100 g fills about 20 tubes.");
    expect(localizeText("0.15 oz tubes, 1 : 1 : 2 ratio, 0.5 %", "F", "imperial")).toBe("0.15 oz tubes, 1 : 1 : 2 ratio, 0.5 %");
  });

  it("puts the owner's system first in a label's net weight", () => {
    expect(netWeightLabel(4.25, "imperial")).toBe("0.15 oz (4.25 g)");
    expect(netWeightLabel(4.25, "metric")).toBe("4.25 g (0.15 oz)");
  });
});

describe("temperature display", () => {
  it("formats a stored °C range in °F or °C, and converts typed °F back", () => {
    expect(formatTempRange({ min: 75, max: 80 })).toBe("167–176°F");
    expect(formatTempRange({ max: 45 }, "C")).toBe("≤ 45°C");
    expect(formatTempParts({ min: 70, max: 75 }, "F")).toEqual({ primary: "158–167°F", secondary: "70–75°C" });
    expect(tempToC(167, "F")).toBe(75);
    expect(tempIn(tempToC(170, "F"), "F")).toBe(170);
  });
});
