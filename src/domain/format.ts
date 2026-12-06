export const GRAMS_PER_OZ = 28.3495;

export function round(n: number, places = 2): number {
  if (!Number.isFinite(n)) return 0;
  const f = 10 ** places;
  return Math.round((n + Number.EPSILON) * f) / f;
}

export function clampNonNeg(n: number): number {
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}

export function gramsToOz(grams: number): number {
  return grams / GRAMS_PER_OZ;
}

export function ozToGrams(oz: number): number {
  return oz * GRAMS_PER_OZ;
}

export function formatAmount(value: number): string {
  const rounded = round(value, 2);
  if (!Number.isFinite(rounded) || Object.is(rounded, -0)) return "0";
  return String(rounded);
}

export function formatGrams(grams: number, digits = 2): string {
  if (digits === 2) return `${formatAmount(grams)} g`;
  return `${round(grams, digits).toFixed(digits)} g`;
}

export function formatWeight(grams: number, unit: "g" | "oz", digits = 2): string {
  const value = unit === "oz" ? gramsToOz(grams) : grams;
  if (digits === 2) return `${formatAmount(value)} ${unit}`;
  return `${round(value, digits).toFixed(digits)} ${unit}`;
}

function wholeF(c: number): number {
  return Math.round((c * 9) / 5 + 32);
}

export type TempUnit = "F" | "C";

/** A stored °C value in the chosen unit: whole degrees F, or °C as stored. */
export function tempIn(c: number, unit: TempUnit): number {
  return unit === "F" ? wholeF(c) : round(c, 1);
}

/** A typed temperature back to °C for storage. */
export function tempToC(value: number, unit: TempUnit): number {
  return unit === "F" ? round(((value - 32) * 5) / 9, 1) : value;
}

function rangeText(range: { min?: number; max?: number }, unit: TempUnit): string {
  const sign = unit === "F" ? "°F" : "°C";
  const { min, max } = range;
  if (min != null && max != null) return `${tempIn(min, unit)}–${tempIn(max, unit)}${sign}`;
  if (max != null) return `≤ ${tempIn(max, unit)}${sign}`;
  return `≥ ${tempIn(min ?? 0, unit)}${sign}`;
}

/** The range in the chosen unit, and the other unit as a smaller reminder. */
export function formatTempParts(range: { min?: number; max?: number } | null | undefined, unit: TempUnit = "F"): { primary: string; secondary: string } | null {
  if (range?.min == null && range?.max == null) return null;
  return { primary: rangeText(range, unit), secondary: rangeText(range, unit === "F" ? "C" : "F") };
}

export function money(n: number, digits = 2): string {
  const value = Number.isFinite(n) ? n : 0;
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function cToF(c: number): number {
  return round((c * 9) / 5 + 32, 1);
}

export function formatTempRange(range: { min?: number; max?: number } | null | undefined, unit: TempUnit = "F"): string {
  if (range?.min == null && range?.max == null) return "—";
  return rangeText(range, unit);
}

export function formatDay(iso: string): string {
  const [year, month, day] = iso.split("-").map((part) => Number(part));
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  if (!year || !month || !day || month < 1 || month > 12) return iso || "—";
  return `${names[month - 1]} ${day}, ${year}`;
}

export function todayISO(date = new Date()): string {
  const z = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${z(date.getMonth() + 1)}-${z(date.getDate())}`;
}

export function addMonths(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.split("-").map((part) => Number(part));
  const whole = Number.isFinite(months) ? Math.trunc(months) : 0;
  const first = new Date(y, (m || 1) - 1 + whole, 1);
  // Clamp to the last day of the target month: Aug 31 + 6 months is Feb 28, not Mar 3.
  const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  first.setDate(Math.min(d || 1, lastDay));
  return todayISO(first);
}

export function daysUntil(isoDate: string, today = todayISO()): number {
  const a = Date.parse(`${today}T00:00:00`);
  const b = Date.parse(`${isoDate}T00:00:00`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

export function stamp(date = new Date()): string {
  return date.toISOString();
}

export function formatWhen(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function uid(prefix = "id"): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const time = Date.now().toString(36);
  return `${prefix}-${time}${rand}`;
}

export function productLabel(type: "lip" | "bodyLotion"): string {
  return type === "lip" ? "Lip" : "Body lotion";
}

export function phaseLabel(phase: "water" | "oil" | "cool_down"): string {
  if (phase === "water") return "Water";
  if (phase === "oil") return "Oil";
  return "Cool-down";
}

export function categoryLabel(category: string): string {
  return category.replaceAll("_", " ");
}
