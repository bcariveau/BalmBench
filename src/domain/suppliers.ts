import type { Supplier } from "../types";

export const UNKNOWN_SUPPLIER_ID = "unknown-supplier";
export const WSP_SUPPLIER_ID = "wholesale-supplies-plus";
/** Wholesale Supplies Plus publishes this handling fee on every order. */
export const WSP_HANDLING_USD = 5.95;

export function unknownSupplier(): Supplier {
  return {
    id: UNKNOWN_SUPPLIER_ID,
    name: "Unknown supplier",
    flatShippingUSD: 0,
    freeShippingThresholdUSD: null,
    handlingFeeUSD: 0,
    userShippingEstimateUSD: null,
    notes: "",
    sourceUrl: "",
  };
}

export function supplierIdFromName(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || UNKNOWN_SUPPLIER_ID;
}

export function isWholesaleSuppliesPlus(id: string, name: string): boolean {
  return id === WSP_SUPPLIER_ID || name.trim().toLowerCase() === "wholesale supplies plus";
}

/** Missing handling uses the WSP default. An explicit number, including 0, is kept. */
export function handlingFeeFrom(raw: unknown, id: string, name: string): number {
  if (raw != null && raw !== "") {
    const n = typeof raw === "number" ? raw : Number(raw);
    if (Number.isFinite(n)) return Math.max(0, n);
  }
  return isWholesaleSuppliesPlus(id, name) ? WSP_HANDLING_USD : 0;
}

export function blankSupplier(id: string, name: string): Supplier {
  return {
    id,
    name,
    flatShippingUSD: 0,
    freeShippingThresholdUSD: null,
    handlingFeeUSD: handlingFeeFrom(undefined, id, name),
    userShippingEstimateUSD: null,
    notes: "",
    sourceUrl: "",
  };
}

export interface ShippingQuote {
  /** Null when the rate is unknown and the user has not estimated it. */
  amount: number | null;
  estimated: boolean;
  unknown: boolean;
  handlingUSD: number;
}

function handlingOf(supplier: Pick<Supplier, "handlingFeeUSD">): number {
  return Number.isFinite(supplier.handlingFeeUSD) ? Math.max(0, supplier.handlingFeeUSD) : 0;
}

/**
 * Shipping for one order. A null flat rate is unknown, unless the merchandise
 * reaches a published free-shipping threshold or the user stored an estimate.
 * Unknown shipping stays unknown — it is not treated as $0. Handling is charged
 * on every order whether or not shipping is known.
 */
export function quoteShipping(
  subtotal: number,
  supplier: Pick<Supplier, "flatShippingUSD" | "freeShippingThresholdUSD" | "handlingFeeUSD" | "userShippingEstimateUSD">,
): ShippingQuote {
  const handlingUSD = handlingOf(supplier);
  const threshold = supplier.freeShippingThresholdUSD;
  const free = threshold != null && Number.isFinite(threshold) && subtotal + 1e-9 >= threshold;
  if (free) return { amount: 0, estimated: false, unknown: false, handlingUSD };
  if (supplier.flatShippingUSD != null && Number.isFinite(supplier.flatShippingUSD)) {
    return { amount: Math.max(0, supplier.flatShippingUSD), estimated: false, unknown: false, handlingUSD };
  }
  const estimate = supplier.userShippingEstimateUSD;
  if (estimate != null && Number.isFinite(estimate)) {
    return { amount: Math.max(0, estimate), estimated: true, unknown: false, handlingUSD };
  }
  return { amount: null, estimated: false, unknown: true, handlingUSD };
}
