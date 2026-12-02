import type { Ingredient, IngredientLot, Supplier } from "../types";
import { repairSameDayExpiry } from "./migrate";
import { offersFromOptions, planReorder } from "./reorder";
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
    const alternatives = supplierAlternatives(offersFromOptions(wax().purchaseOptions), suppliers, 500, null);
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

describe("reorder overrides", () => {
  const base = {
    ingredients: [wax({ minStock: { value: 0, unit: "g" as const } })],
    suppliers,
    formulas: [],
    containers: [],
    ingredientLots: [],
    today: "2026-12-02",
  };

  it("scales an auto-quantity pack with the need and keeps fixed quantities as typed", () => {
    const need = (grams: number) => ({ ...base, ingredients: [wax({ minStock: { value: grams, unit: "g" as const } })], plans: [] });
    const small = planReorder({ ...need(500), overrides: { wax: [{ optionId: "a-4oz", qty: null }] } });
    expect(small.materials[0].lines).toEqual([expect.objectContaining({ optionId: "a-4oz", qty: 5 })]);
    expect(small.materials[0].overridden).toBe(true);
    const big = planReorder({ ...need(2000), overrides: { wax: [{ optionId: "a-4oz", qty: null }] } });
    expect(big.materials[0].lines[0].qty).toBe(18);

    const mixed = planReorder({ ...need(500), overrides: { wax: [{ optionId: "a-1lb", qty: 1 }, { optionId: "a-4oz", qty: null }] } });
    expect(mixed.materials[0].lines.map((line) => [line.optionId, line.qty])).toEqual([
      ["a-1lb", 1],
      ["a-4oz", 1],
    ]);
  });

  it("warns when fixed quantities fall short and still keeps the planner's pick for reset", () => {
    const plan = planReorder({ ...base, ingredients: [wax({ minStock: { value: 1000, unit: "g" as const } })], plans: [], overrides: { wax: [{ optionId: "a-4oz", qty: 1 }] } });
    expect(plan.materials[0].warnings[0]).toMatch(/cover 113.4 of the 1000 g/);
    expect(plan.materials[0].auto?.lines.length).toBeGreaterThan(0);
    expect(plan.suggestions.every((item) => item.ingredientId !== "wax")).toBe(true);
  });

  it("orders containers for planned batches and minimum stock from their pack options", () => {
    const plan = planReorder({
      ...base,
      ingredients: [],
      containers: [
        {
          id: "tube",
          name: "Tube",
          type: "tube",
          sizeLabel: "0.15 oz",
          approxFillG: 4.25,
          notes: "",
          bulk: { supplier: "", packLabel: "", packSizeG: 0, packQty: 0, priceUsd: 0, url: "", checkedDate: "", entryAmount: 0, entryUnit: "g" },
          purchaseOptions: [
            { id: "t24", supplierId: "a", packQty: 24, priceUSD: 7.68, url: "", checkedDate: "", notes: "" },
            { id: "t144", supplierId: "a", packQty: 144, priceUSD: 24.48, url: "", checkedDate: "", notes: "" },
          ],
          reorderThresholdUnits: 30,
        },
      ],
      containerLots: [{ id: "l", containerId: "tube", lotCode: "", supplier: "", qtyRemaining: 10, qtyOriginal: 10, paidUsd: 0, unitCostUsd: 0, purchaseDate: "", expirationDate: "", notes: "" }],
      plans: [],
    });
    const tube = plan.materials.find((item) => item.kind === "container");
    expect(tube).toMatchObject({ ingredientId: "container:tube", itemId: "tube", onHandG: 10, requiredG: 20 });
    expect(tube?.lines[0]).toMatchObject({ optionId: "t144", qty: 1, label: "144-pack" });
    expect(plan.orders[0].lines[0].label).toBe("144-pack");
  });
});
