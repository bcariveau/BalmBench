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

/** US Letter die lines for common Avery sheets. Pitch is left-to-left and top-to-top. */
export const AVERY_LAYOUTS: AveryLayout[] = [
  {
    id: "5163",
    template: "tube",
    name: "Avery 5163",
    detail: "4 × 2 in · 10 per sheet · tube wrap",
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
    id: "5160",
    template: "tube",
    name: "Avery 5160",
    detail: "2⅝ × 1 in · 30 per sheet · short wrap",
    logo: "lockup",
    shape: "rect",
    widthIn: 2.625,
    heightIn: 1,
    columns: 3,
    rows: 10,
    topIn: 0.5,
    leftIn: 0.1875,
    pitchXIn: 2.75,
    pitchYIn: 1,
    radiusIn: 0.0625,
  },
  {
    id: "5164-tube",
    template: "tube",
    name: "Avery 5164",
    detail: "4 × 3⅓ in · 6 per sheet · wide wrap",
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
  return { template: "tube", layoutId: "5163" };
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
