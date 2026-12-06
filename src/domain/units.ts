import type { MeasureUnit, UnitSystem } from "../types";
import { GRAMS_PER_OZ, clampNonNeg, round } from "./format";

export const GRAMS_PER_LB = GRAMS_PER_OZ * 16;
export const ML_PER_FL_OZ = 29.5735295625;

const LIQUID = new Set(["water", "hydrosol", "carrier_oil", "essential_oil"]);

/** Grams per milliliter. Liquids can be entered in mL or fl oz; everything is stored in grams. */
export function densityGPerMl(category: string | undefined): number | null {
  if (!category) return null;
  if (category === "water" || category === "hydrosol") return 1;
  if (category === "carrier_oil") return 0.91;
  if (category === "essential_oil") return 0.9;
  return null;
}

export function isLiquidCategory(category: string | undefined): boolean {
  return Boolean(category && LIQUID.has(category));
}

export function unitsFor(system: UnitSystem, category?: string): MeasureUnit[] {
  if (isLiquidCategory(category)) return system === "imperial" ? ["flOz", "oz", "lb"] : ["mL", "g", "kg"];
  return system === "imperial" ? ["oz", "lb"] : ["g", "kg"];
}

export function defaultEntryUnit(system: UnitSystem, category?: string): MeasureUnit {
  if (isLiquidCategory(category)) return system === "imperial" ? "flOz" : "mL";
  return system === "imperial" ? "oz" : "g";
}

export function unitLabel(unit: MeasureUnit): string {
  if (unit === "flOz") return "fl oz";
  return unit;
}

export function displayToGrams(value: number, unit: MeasureUnit, density = 1): number {
  const n = clampNonNeg(value);
  const gPerMl = density > 0 ? density : 1;
  switch (unit) {
    case "kg":
      return n * 1000;
    case "oz":
      return n * GRAMS_PER_OZ;
    case "lb":
      return n * GRAMS_PER_LB;
    case "mL":
      return n * gPerMl;
    case "flOz":
      return n * ML_PER_FL_OZ * gPerMl;
    default:
      return n;
  }
}

export function gramsToDisplay(grams: number, unit: MeasureUnit, density = 1): number {
  const g = Number.isFinite(grams) ? grams : 0;
  const gPerMl = density > 0 ? density : 1;
  switch (unit) {
    case "kg":
      return g / 1000;
    case "oz":
      return g / GRAMS_PER_OZ;
    case "lb":
      return g / GRAMS_PER_LB;
    case "mL":
      return g / gPerMl;
    case "flOz":
      return g / (ML_PER_FL_OZ * gPerMl);
    default:
      return g;
  }
}

function trim(value: number): string {
  const abs = Math.abs(value);
  const places = abs >= 100 ? 1 : abs >= 1 ? 2 : 3;
  const rounded = round(value, places);
  if (!Number.isFinite(rounded) || Object.is(rounded, -0)) return "0";
  return String(rounded);
}

export function formatMass(grams: number, system: UnitSystem): string {
  const g = Number.isFinite(grams) ? grams : 0;
  if (system === "imperial") {
    const oz = Math.abs(g) / GRAMS_PER_OZ;
    if (oz >= 16) return `${trim(g / GRAMS_PER_LB)} lb`;
    return `${trim(g / GRAMS_PER_OZ)} oz`;
  }
  if (Math.abs(g) >= 1000) return `${trim(g / 1000)} kg`;
  return `${trim(g)} g`;
}

export function formatVolume(milliliters: number, system: UnitSystem): string {
  const ml = Number.isFinite(milliliters) ? milliliters : 0;
  if (system === "imperial") return `${trim(ml / ML_PER_FL_OZ)} fl oz`;
  return `${trim(ml)} mL`;
}

/** Primary bench quantity: volume for liquids, mass otherwise, in the saved unit system. */
export function formatQuantity(grams: number, system: UnitSystem, category?: string): string {
  const density = densityGPerMl(category);
  if (density) return formatVolume(grams / density, system);
  return formatMass(grams, system);
}

/** Mass in the active system, with milliliters or fluid ounces added for liquids. */
export function formatBench(grams: number, system: UnitSystem, category?: string): string {
  const mass = formatMass(grams, system);
  const density = densityGPerMl(category);
  if (!density) return mass;
  return `${mass} · ${formatVolume(grams / density, system)}`;
}

export function formatMassExact(grams: number, system: UnitSystem, places = 2): string {
  const g = Number.isFinite(grams) ? grams : 0;
  if (system === "imperial") return `${round(g / GRAMS_PER_OZ, places)} oz`;
  return `${round(g, places)} g`;
}

/** Net contents for a product label, always both metric and US customary; the owner's system comes first. */
export function netWeightLabel(grams: number, system: UnitSystem = "metric"): string {
  const other: UnitSystem = system === "imperial" ? "metric" : "imperial";
  return `${formatMass(grams, system)} (${formatMass(grams, other)})`;
}

export function inferEntry(packLabel: string, packSizeG: number): { amount: number; unit: MeasureUnit } {
  const label = packLabel.toLowerCase();
  const size = packSizeG > 0 ? packSizeG : 0;
  if (/\bfl\.?\s*oz\b|\bfluid ounce/.test(label)) {
    return { amount: size > 0 ? round(gramsToDisplay(size, "flOz"), 3) : 0, unit: "flOz" };
  }
  if (/\bml\b|\bmilliliter/.test(label)) {
    return { amount: size > 0 ? round(gramsToDisplay(size, "mL"), 3) : 0, unit: "mL" };
  }
  if (/\blb\b|\bpound/.test(label)) {
    const pounds = size / GRAMS_PER_LB;
    const nearest = Math.round(pounds);
    const amount = nearest > 0 && Math.abs(pounds - nearest) < 0.02 ? nearest : round(pounds, 3);
    return { amount, unit: "lb" };
  }
  if (/\bkg\b|\bkilogram/.test(label)) {
    return { amount: round(size / 1000, 3), unit: "kg" };
  }
  if (/\boz\b|\bounce/.test(label)) {
    const ounces = size / GRAMS_PER_OZ;
    const nearest = Math.round(ounces * 100) / 100;
    return { amount: nearest, unit: "oz" };
  }
  return { amount: round(size, 3), unit: "g" };
}

export const MM_PER_IN = 25.4;

/** A small length for labels and containers: millimeters in metric, inches in imperial. */
export function formatLength(inches: number, system: UnitSystem): string {
  const value = Number.isFinite(inches) ? inches : 0;
  if (system === "metric") {
    const mm = value * MM_PER_IN;
    return `${mm < 10 ? round(mm, 1) : Math.round(mm)} mm`;
  }
  return `${round(value, 2)} in`;
}

export function lengthUnit(system: UnitSystem): "mm" | "in" {
  return system === "metric" ? "mm" : "in";
}

export function lengthToInches(value: number, system: UnitSystem): number {
  return system === "metric" ? value / MM_PER_IN : value;
}

export function inchesToLength(inches: number, system: UnitSystem): number {
  return system === "metric" ? inches * MM_PER_IN : inches;
}

const NUM = String.raw`\d+(?:\.\d+)?`;
const RANGE = String.raw`${NUM}(?:\s*[–-]\s*${NUM})?`;

function mapRange(text: string, convert: (value: number) => string): string {
  return text.replace(new RegExp(NUM, "g"), (value) => convert(Number(value)));
}

/**
 * Temperatures and weights written into recipe text, shown in the owner's units.
 * "75–80 °C" reads "167–176 °F"; "Keep below 25 °C (77 °F)" keeps the half that matches; in imperial, "100 g" reads "3.53 oz".
 * Recipes stay stored as written, so switching units back is exact.
 */
export function localizeText(text: string, temperature: "F" | "C", system: UnitSystem): string {
  if (!text) return text;
  let out = text.replace(new RegExp(String.raw`(${RANGE})\s?°\s?C\s*\((${RANGE})\s?°\s?F\)`, "g"), (_all, c: string, f: string) =>
    temperature === "F" ? `${f} °F` : `${c} °C`,
  );
  if (temperature === "F") {
    out = out.replace(new RegExp(String.raw`(${RANGE})\s?°\s?C\b`, "g"), (_all, c: string) => `${mapRange(c, (value) => String(Math.round((value * 9) / 5 + 32)))} °F`);
  }
  if (system === "imperial") {
    out = out.replace(new RegExp(String.raw`\b(${NUM})\s?(kg|g)\b(?![/\w])`, "g"), (_all, value: string, unit: string) =>
      formatMass(Number(value) * (unit === "kg" ? 1000 : 1), "imperial"),
    );
  }
  return out;
}
