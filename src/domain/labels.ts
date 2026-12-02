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

/** Room left on a tube wrap after the logo, name, net weight, lot, dates, and maker line. */
export function tubeInciFits(layout: Pick<AveryLayout, "widthIn" | "heightIn">, inci: string): boolean {
  const textWidth = Math.max(0.5, layout.widthIn - 0.18);
  const fixed = 0.3 + 0.28 + 0.12 * 4;
  const room = layout.heightIn - 0.12 - fixed;
  if (room < 0.22) return false;
  const lineIn = (5.5 / 72) * 1.2;
  const charIn = (5.5 / 72) * 0.48;
  const lines = Math.floor(room / lineIn);
  const chars = Math.floor(textWidth / charIn);
  return inci.length + "Ingredients: ".length <= lines * Math.max(24, chars);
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
