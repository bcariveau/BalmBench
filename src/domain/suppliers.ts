import type { Supplier } from "../types";

export const UNKNOWN_SUPPLIER_ID = "unknown-supplier";

export function unknownSupplier(): Supplier {
  return {
    id: UNKNOWN_SUPPLIER_ID,
    name: "Unknown supplier",
    flatShippingUSD: 0,
    freeShippingThresholdUSD: null,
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

export function blankSupplier(id: string, name: string): Supplier {
  return {
    id,
    name,
    flatShippingUSD: 0,
    freeShippingThresholdUSD: null,
    notes: "",
    sourceUrl: "",
  };
}

/** Flat shipping, waived once the merchandise subtotal reaches the supplier's threshold. */
export function shippingCharge(subtotal: number, supplier: Pick<Supplier, "flatShippingUSD" | "freeShippingThresholdUSD">): number {
  const flat = Number.isFinite(supplier.flatShippingUSD) ? Math.max(0, supplier.flatShippingUSD) : 0;
  if (flat === 0) return 0;
  const threshold = supplier.freeShippingThresholdUSD;
  if (threshold != null && Number.isFinite(threshold) && subtotal + 1e-9 >= threshold) return 0;
  return flat;
}
