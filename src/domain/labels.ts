import type { ContainerDimensions } from "../types";

export const BRAND_NAME = "Holly North Fork Balm & Body";
export const MAKER_LINE = "Made by Holly, Deming, WA, USA";

export type LabelTemplate = "tube" | "tin" | "jar";
export type LogoKind = "badge" | "lockup";

export interface AveryLayout {
  id: string;
  template: LabelTemplate;
  name: string;
  detail: string;
  logo: LogoKind;
  shape: "rect" | "round";
  widthIn: number;
  heightIn: number;
  columns: number;
  rows: number;
  topIn: number;
  leftIn: number;
  pitchXIn: number;
  pitchYIn: number;
  radiusIn: number;
}

/**
 * US Letter die lines. Pitch is left-to-left and top-to-top.
 * Tube sheets are the lip-balm wraps (not shipping labels).
 * 94233 margins: Avery blank 94233 (top/bottom 1.125 in, left/right 0.65625 in).
 * 94093 margins: Avery blank 94093 (top/bottom 0.6875 in, left/right 0.4844 in).
 * OL421 margins: OnlineLabels OL421 spec.
 */
export const AVERY_LAYOUTS: AveryLayout[] = [
  {
    id: "94233",
    template: "tube",
    name: "Avery 94233",
    detail: "2³⁄₁₆ × 1¹³⁄₁₆ in · 12 per sheet · tube wrap",
    logo: "lockup",
    shape: "rect",
    widthIn: 2.1875,
    heightIn: 1.8125,
    columns: 3,
    rows: 4,
    topIn: 1.125,
    leftIn: 0.65625,
    pitchXIn: 2.5,
    pitchYIn: 2.3125,
    radiusIn: 0.125,
  },
  {
    id: "94093",
    template: "tube",
    name: "Avery 94093",
    detail: "2³⁄₁₆ × 2⅛ in · 12 per sheet · cap seal",
    logo: "lockup",
    shape: "rect",
    widthIn: 2.1875,
    heightIn: 2.125,
    columns: 3,
    rows: 4,
    topIn: 0.6875,
    leftIn: 0.4844,
    pitchXIn: 2.67185,
    pitchYIn: 2.5,
    radiusIn: 0.1,
  },
  {
    id: "ol421",
    template: "tube",
    name: "OnlineLabels OL421",
    detail: "2.125 × 1.6875 in · 15 per sheet · tube wrap",
    logo: "lockup",
    shape: "rect",
    widthIn: 2.125,
    heightIn: 1.6875,
    columns: 3,
    rows: 5,
    topIn: 0.5,
    leftIn: 0.5,
    pitchXIn: 2.6875,
    pitchYIn: 2.07812,
    radiusIn: 0.0625,
  },
  {
    id: "22807",
    template: "tin",
    name: "Avery 22807",
    detail: "2 in round · 12 per sheet · small tin",
    logo: "lockup",
    shape: "round",
    widthIn: 2,
    heightIn: 2,
    columns: 3,
    rows: 4,
    topIn: 0.626,
    leftIn: 0.626,
    pitchXIn: 2.626,
    pitchYIn: 2.583,
    radiusIn: 1,
  },
  {
    id: "5294",
    template: "tin",
    name: "Avery 5294",
    detail: "2.5 in round · 12 per sheet · tin lid",
    logo: "lockup",
    shape: "round",
    widthIn: 2.5,
    heightIn: 2.5,
    columns: 3,
    rows: 4,
    topIn: 0.5,
    leftIn: 0.25,
    pitchXIn: 2.75,
    pitchYIn: 2.5,
    radiusIn: 1.25,
  },
  {
    id: "5164-jar",
    template: "jar",
    name: "Avery 5164",
    detail: "4 × 3⅓ in · 6 per sheet · small jar",
    logo: "lockup",
    shape: "rect",
    widthIn: 4,
    heightIn: 3.333,
    columns: 2,
    rows: 3,
    topIn: 0.5,
    leftIn: 0.15625,
    pitchXIn: 4.1875,
    pitchYIn: 3.333,
    radiusIn: 0.125,
  },
  {
    id: "5163-jar",
    template: "jar",
    name: "Avery 5163",
    detail: "4 × 2 in · 10 per sheet · small jar",
    logo: "lockup",
    shape: "rect",
    widthIn: 4,
    heightIn: 2,
    columns: 2,
    rows: 5,
    topIn: 0.5,
    leftIn: 0.15625,
    pitchXIn: 4.1875,
    pitchYIn: 2,
    radiusIn: 0.125,
  },
  {
    id: "5168",
    template: "jar",
    name: "Avery 5168",
    detail: "3½ × 5 in · 4 per sheet · 4 oz jar",
    logo: "badge",
    shape: "rect",
    widthIn: 3.5,
    heightIn: 5,
    columns: 2,
    rows: 2,
    topIn: 0.5,
    leftIn: 0.5,
    pitchXIn: 4,
    pitchYIn: 5,
    radiusIn: 0.1,
  },
];

export const SHEET_WIDTH_IN = 8.5;
export const SHEET_HEIGHT_IN = 11;
export const CUSTOM_LAYOUT_ID = "custom";

/** Smallest ingredient-list size the fitter will use. Below this the list moves to its own label. */
export const MIN_INGREDIENT_PT = 6;
/** Text may grow to this multiple of the base sizes when a label has room. */
export const MAX_TEXT_SCALE = 2.4;

/** Text sizes in points and logo height in inches at scale 1. The fitter multiplies them all by one factor. */
export interface LabelSizes {
  namePt: number;
  netPt: number;
  metaPt: number;
  ingredientPt: number;
  usePt: number;
  makerPt: number;
  logoIn: number;
}

/** Base sizes: the ingredient list starts at the legibility floor, and every other line keeps its proportion to it. */
export function baseSizes(layout: Pick<AveryLayout, "logo" | "template">, compact = false): LabelSizes {
  const badge = layout.logo === "badge" && layout.template !== "tube";
  if (compact) {
    // A tight label keeps the ingredient list at the floor and gives up a little logo and heading size instead.
    return { namePt: 8.5, netPt: 6.5, metaPt: 6, ingredientPt: MIN_INGREDIENT_PT, usePt: 6, makerPt: 6, logoIn: badge ? 0.55 : 0.2 };
  }
  return {
    namePt: 10,
    netPt: 7,
    metaPt: 6.5,
    ingredientPt: MIN_INGREDIENT_PT,
    usePt: 6,
    makerPt: 6.5,
    logoIn: badge ? 0.7 : 0.26,
  };
}

export function scaledSizes(layout: Pick<AveryLayout, "logo" | "template">, scale: number, compact = false): LabelSizes {
  const base = baseSizes(layout, compact);
  return {
    namePt: base.namePt * scale,
    netPt: base.netPt * scale,
    metaPt: base.metaPt * scale,
    ingredientPt: base.ingredientPt * scale,
    usePt: base.usePt * scale,
    makerPt: base.makerPt * scale,
    logoIn: base.logoIn * scale,
  };
}

/**
 * Padding in inches that keeps text inside the printable face.
 * A round label uses the square inscribed in the circle, so no corner of a text line can fall off the edge.
 */
export function safePaddingIn(layout: Pick<AveryLayout, "shape" | "widthIn" | "heightIn">): { x: number; y: number } {
  if (layout.shape === "round") {
    const diameter = Math.min(layout.widthIn, layout.heightIn);
    const inset = (diameter * (1 - Math.SQRT1_2)) / 2;
    return { x: inset + 0.02, y: inset + 0.02 };
  }
  const edge = Math.min(0.14, Math.max(0.06, Math.min(layout.widthIn, layout.heightIn) * 0.05));
  return { x: edge, y: edge };
}

/**
 * Largest scale in [min, max] for which `fits` is true, by bisection. Null when even `min` does not fit.
 * `fits` must be monotonic: true below some scale, false above it.
 */
export function largestFittingScale(fits: (scale: number) => boolean, min = 1, max = MAX_TEXT_SCALE, steps = 12): number | null {
  if (!fits(min)) return null;
  if (fits(max)) return max;
  let low = min;
  let high = max;
  for (let i = 0; i < steps; i += 1) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid;
    else high = mid;
  }
  return low;
}

/** Problems with a sheet definition, in plain words. Empty when it can be printed. */
export function layoutProblems(layout: AveryLayout): string[] {
  const problems: string[] = [];
  const numbers = [layout.widthIn, layout.heightIn, layout.topIn, layout.leftIn, layout.pitchXIn, layout.pitchYIn];
  if (numbers.some((value) => !Number.isFinite(value))) return ["Fill in every measurement."];
  if (!(layout.widthIn > 0) || !(layout.heightIn > 0)) problems.push("Label width and height must be more than 0.");
  if (!(layout.columns >= 1) || !(layout.rows >= 1) || !Number.isInteger(layout.columns) || !Number.isInteger(layout.rows)) {
    problems.push("Columns and rows must be whole numbers, at least 1.");
  }
  if (layout.topIn < 0 || layout.leftIn < 0) problems.push("Margins cannot be negative.");
  if (layout.columns > 1 && layout.pitchXIn + 1e-6 < layout.widthIn) problems.push("Horizontal pitch is smaller than the label width, so labels would overlap.");
  if (layout.rows > 1 && layout.pitchYIn + 1e-6 < layout.heightIn) problems.push("Vertical pitch is smaller than the label height, so labels would overlap.");
  const right = layout.leftIn + (layout.columns - 1) * layout.pitchXIn + layout.widthIn;
  const bottom = layout.topIn + (layout.rows - 1) * layout.pitchYIn + layout.heightIn;
  if (right > SHEET_WIDTH_IN + 0.01) problems.push(`The last column ends at ${right.toFixed(2)} in, past the 8.5 in sheet.`);
  if (bottom > SHEET_HEIGHT_IN + 0.01) problems.push(`The last row ends at ${bottom.toFixed(2)} in, past the 11 in sheet.`);
  return problems;
}

/** A starting point for a custom sheet: the first built-in sheet for that container type. */
export function customLayoutFor(template: LabelTemplate, saved?: Partial<AveryLayout> | null): AveryLayout {
  const base = layoutsFor(template)[0] ?? AVERY_LAYOUTS[0];
  const shape = saved?.shape === "round" || saved?.shape === "rect" ? saved.shape : base.shape;
  const pick = (key: keyof AveryLayout, fallback: number) => {
    const value = saved?.[key];
    return typeof value === "number" && Number.isFinite(value) ? value : fallback;
  };
  const widthIn = pick("widthIn", base.widthIn);
  const heightIn = shape === "round" ? widthIn : pick("heightIn", base.heightIn);
  return {
    ...base,
    id: CUSTOM_LAYOUT_ID,
    name: "Custom sheet",
    detail: "your measurements",
    shape,
    widthIn,
    heightIn,
    columns: Math.max(1, Math.round(pick("columns", base.columns))),
    rows: Math.max(1, Math.round(pick("rows", base.rows))),
    topIn: pick("topIn", base.topIn),
    leftIn: pick("leftIn", base.leftIn),
    pitchXIn: pick("pitchXIn", base.pitchXIn),
    pitchYIn: pick("pitchYIn", base.pitchYIn),
    radiusIn: shape === "round" ? widthIn / 2 : Math.min(0.125, widthIn / 4),
  };
}

export function layoutsFor(template: LabelTemplate): AveryLayout[] {
  return AVERY_LAYOUTS.filter((layout) => layout.template === template);
}

export function layoutById(id: string): AveryLayout {
  return AVERY_LAYOUTS.find((layout) => layout.id === id) ?? AVERY_LAYOUTS[0];
}

export function suggestTemplate(containerType: string | undefined, fillG: number): { template: LabelTemplate; layoutId: string } {
  const type = (containerType ?? "").toLowerCase();
  if (type.includes("tin")) return { template: "tin", layoutId: fillG >= 12 ? "5294" : "22807" };
  if (type.includes("jar") || type.includes("lotion")) {
    return fillG >= 100 ? { template: "jar", layoutId: "5168" } : { template: "jar", layoutId: "5164-jar" };
  }
  return { template: "tube", layoutId: "94233" };
}

export function defaultDirections(productType: "lip" | "bodyLotion"): string {
  return productType === "lip" ? "Apply to lips as needed." : "Apply to skin as needed.";
}

export function defaultWarnings(productType: "lip" | "bodyLotion"): string {
  return productType === "lip"
    ? "For external use only. Discontinue if irritation occurs."
    : "For external use only. Avoid eyes. Discontinue if irritation occurs.";
}

export function labelCopy(productType: "lip" | "bodyLotion", directions?: string, warnings?: string): { directions: string; warnings: string } {
  return {
    directions: directions?.trim() || defaultDirections(productType),
    warnings: warnings?.trim() || defaultWarnings(productType),
  };
}

export type FitLevel = "ok" | "info" | "warn" | "error";

export interface ContainerFitNote {
  level: FitLevel;
  message: string;
}

export interface ContainerFit {
  /** False when the container has none of the measurements this label needs. */
  checked: boolean;
  /** Worst level among the notes, "ok" when every check passed. */
  level: FitLevel;
  notes: ContainerFitNote[];
}

const RANK: Record<FitLevel, number> = { ok: 0, info: 1, warn: 2, error: 3 };
/** Measuring with a ruler or a paper strip is good to about this much. */
const TOLERANCE_IN = 0.03;

function measured(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * Will this sheet's label fit this container? Round labels go on a lid; rectangles go on the side.
 * A tube label is meant to wrap all the way around; a jar label may cover part of the side.
 * `length` formats inches for the message, so the owner sees their own units.
 */
export function containerLabelFit(
  layout: Pick<AveryLayout, "shape" | "template" | "widthIn" | "heightIn">,
  dimensions: ContainerDimensions | null | undefined,
  length: (inches: number) => string = (inches) => `${Math.round(inches * 100) / 100} in`,
  placement: LabelPlacement = "front",
): ContainerFit {
  const notes: ContainerFitNote[] = [];
  let checked = false;
  if (placement === "bottom") {
    const bottom = dimensions?.bottomDiameterIn;
    if (measured(bottom)) {
      checked = true;
      // A rectangle fits on a round bottom when its diagonal does; a round label when its diameter does.
      const span = layout.shape === "round" ? Math.min(layout.widthIn, layout.heightIn) : Math.hypot(layout.widthIn, layout.heightIn);
      if (span > bottom + TOLERANCE_IN) {
        notes.push({ level: "error", message: `This label is ${length(span - bottom)} too big for the bottom, so it will hang over the edge.` });
      }
    }
  } else if (layout.shape === "round") {
    const lid = dimensions?.lidDiameterIn;
    const diameter = Math.min(layout.widthIn, layout.heightIn);
    if (measured(lid)) {
      checked = true;
      if (diameter > lid + TOLERANCE_IN) {
        notes.push({ level: "error", message: `This label is ${length(diameter - lid)} wider than the lid, so it will hang over the edge.` });
      } else if (lid - diameter > 0.25) {
        notes.push({ level: "info", message: `This label leaves ${length((lid - diameter) / 2)} of bare lid around it.` });
      }
    }
  } else {
    const height = dimensions?.labelHeightIn;
    const diameter = dimensions?.bodyDiameterIn;
    if (measured(height)) {
      checked = true;
      if (layout.heightIn > height + TOLERANCE_IN) {
        notes.push({
          level: "error",
          message: `This label is ${length(layout.heightIn - height)} taller than the side it goes on, so it will run onto the cap or base.`,
        });
      } else if (height - layout.heightIn > 0.4) {
        notes.push({ level: "info", message: `This label leaves ${length(height - layout.heightIn)} of the side bare.` });
      }
    }
    if (measured(diameter)) {
      checked = true;
      const around = Math.PI * diameter;
      const extra = layout.widthIn - around;
      if (layout.template === "tube") {
        if (extra < -TOLERANCE_IN) {
          notes.push({ level: "warn", message: `This wrap does not reach all the way around: it leaves a ${length(-extra)} gap.` });
        } else if (extra > 0.5) {
          notes.push({ level: "info", message: `This wrap overlaps itself by ${length(extra)}. That is fine; the end covers the start.` });
        }
      } else if (extra > TOLERANCE_IN) {
        notes.push({ level: "warn", message: `This label is ${length(extra)} longer than the way around the jar, so its ends will overlap.` });
      }
    }
  }
  const level = notes.reduce<FitLevel>((worst, note) => (RANK[note.level] > RANK[worst] ? note.level : worst), "ok");
  return { checked, level, notes };
}

/** What measurements a label of this shape needs, in words, for the "not measured" hint. */
export function neededMeasurements(layout: Pick<AveryLayout, "shape">, placement: LabelPlacement = "front"): string {
  if (placement === "bottom") return "the bottom diameter";
  return layout.shape === "round" ? "the lid diameter" : "the body diameter and the height a label can cover";
}

/** The front label goes on the lid or side; a second, ingredient-only label goes underneath. */
export type LabelPlacement = "front" | "bottom";

/**
 * Where a second, ingredient-only label can go on this kind of container, or null when there is nowhere:
 * a lip tube has no flat face big enough, so its ingredients must fit on the wrap.
 */
export function secondLabelSpot(template: LabelTemplate): { place: string; pointer: string } | null {
  if (template === "tin") return { place: "the bottom of the tin", pointer: "see bottom of tin." };
  if (template === "jar") return { place: "the bottom of the jar", pointer: "see bottom of jar." };
  return null;
}
