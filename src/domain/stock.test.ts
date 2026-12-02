import type { Ingredient, IngredientLot, Supplier } from "../types";
import { repairSameDayExpiry } from "./migrate";
import { planReorder } from "./reorder";
import { comparePacks, stockStatus, supplierAlternatives } from "./stock";

const suppliers: Supplier[] = [
  { id: "a", name: "Acme", flatShippingUSD: 8, freeShippingThresholdUSD: 50, handlingFeeUSD: 0, userShippingEstimateUSD: null, notes: "", sourceUrl: "" },
  { id: "b", name: "Bulk Co", flatShippingUSD: null, freeShippingThresholdUSD: null, handlingFeeUSD: 2, userShippingEstimateUSD: null, notes: "", sourceUrl: "" },
];

function wax(partial: Partial<Ingredient> = {}): Ingredient {
  return {
    id: "wax",
    name: "Beeswax",
    inciName: "Cera Alba",
    category: "wax",
    defaultPhase: "oil",
    typicalUsagePct: { min: 0, max: 0 },
    maxSafePct: { lip: null, bodyLotion: null },
    lipSafe: true,
    shelfLifeMonths: 24,
    phWindow: null,
    phototoxic: null,
    notes: "",
    minStock: { value: 200, unit: "g" },
    reorderThresholdG: 200,
    purchaseOptions: [
      { id: "a-1lb", supplierId: "a", sizeValue: 1, sizeUnit: "lb", priceUSD: 12, url: "", checkedDate: "" },
      { id: "a-4oz", supplierId: "a", sizeValue: 4, sizeUnit: "oz", priceUSD: 5, url: "", checkedDate: "" },
      { id: "b-5lb", supplierId: "b", sizeValue: 5, sizeUnit: "lb", priceUSD: 45, url: "", checkedDate: "" },
      { id: "unpriced", supplierId: "b", sizeValue: 0, sizeUnit: "g", priceUSD: 0, url: "", checkedDate: "" },
    ],
    ...partial,
  };
}

function lot(partial: Partial<IngredientLot> & Pick<IngredientLot, "id" | "qtyRemainingG">): IngredientLot {
  return {
    ingredientId: "wax",
    lotCode: partial.id,
    supplier: "",
    qtyOriginalG: partial.qtyRemainingG,
    paidUsd: 0,
    unitCostPerG: 0,
    purchaseDate: "2026-01-01",
    expirationDate: "2028-01-01",
    notes: "",
    ...partial,
  };
}

describe("stock status", () => {
  it("separates usable, expired, and soon-to-expire grams and flags low stock", () => {
    const status = stockStatus(
      wax(),
      [lot({ id: "old", qtyRemainingG: 40, expirationDate: "2026-11-01" }), lot({ id: "soon", qtyRemainingG: 60, expirationDate: "2026-12-20" }), lot({ id: "ok", qtyRemainingG: 90 })],
      "2026-12-02",
    );
    expect(status).toMatchObject({ usableG: 150, expiredG: 40, expiringSoonG: 60, nextExpiry: "2026-12-20", level: "low", attention: true });
  });

  it("is out with nothing usable", () => {
    expect(stockStatus(wax(), [lot({ id: "old", qtyRemainingG: 40, expirationDate: "2026-01-01" })], "2026-12-02").level).toBe("out");
  });
});

describe("pack comparison", () => {
  it("lists every supplier's packs cheapest per gram first and marks the best", () => {
    const rows = comparePacks(wax(), suppliers);
    expect(rows.map((row) => row.option.id)).toEqual(["b-5lb", "a-1lb", "a-4oz", "unpriced"]);
    expect(rows[0]).toMatchObject({ best: true, supplierName: "Bulk Co", bestAtSupplier: true });
    expect(rows[1]).toMatchObject({ best: false, bestAtSupplier: true });
    expect(rows[1].overBestPct).toBeGreaterThan(0);
    expect(rows[3].costPerG).toBeNull();
    expect(rows[0].shippingNote).toBe("Rate unknown, +$2.00 handling");
    expect(rows[1].shippingNote).toBe("Free over $50, $8.00 flat");
  });

  it("gives the best mix at each supplier for a need", () => {
    const alternatives = supplierAlternatives(wax(), suppliers, 500, null);
    expect(alternatives.map((alt) => alt.supplierId)).toEqual(["a", "b"]);
    expect(alternatives[0].solution.purchasedG).toBeGreaterThanOrEqual(500);
    expect(alternatives[0].standaloneTotal).toBeCloseTo(alternatives[0].solution.priceUSD + 8, 6);
    expect(alternatives[1].standaloneTotal).toBeNull();
  });
});

describe("reorder without planned batches", () => {
  it("tops up to minimum stock and ignores expired grams", () => {
    const plan = planReorder({
      ingredients: [wax()],
      suppliers,
      formulas: [],
      containers: [],
      ingredientLots: [lot({ id: "old", qtyRemainingG: 500, expirationDate: "2026-01-01" }), lot({ id: "ok", qtyRemainingG: 50 })],
      plans: [],
      today: "2026-12-02",
    });
    expect(plan.materials[0]).toMatchObject({ onHandG: 50, expiredG: 500, requiredG: 150 });
    expect(plan.orders.length).toBe(1);
  });
});

describe("same-day expiry repair", () => {
  it("clears an expiry equal to the purchase date only when shelf life is unknown", () => {
    const lots = [lot({ id: "x", qtyRemainingG: 1, expirationDate: "2026-01-01" })];
    expect(repairSameDayExpiry([wax({ shelfLifeMonths: null })], lots)[0].expirationDate).toBe("");
    expect(repairSameDayExpiry([wax()], lots)[0].expirationDate).toBe("2026-01-01");
  });
});
