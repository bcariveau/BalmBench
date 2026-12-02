import type { Ingredient, PurchaseOption, Supplier } from "../types";
import { GRAMS_PER_OZ } from "./format";
import { createSeedState } from "./seed";
import {
  choosePacks,
  consumableGrams,
  planReorder,
  requiredPurchaseGrams,
  type PackOffer,
} from "./reorder";

function offer(partial: Partial<PackOffer> & Pick<PackOffer, "id" | "grams" | "priceUSD">): PackOffer {
  return {
    supplierId: "s",
    sizeValue: partial.grams ?? partial.sizeValue ?? 0,
    sizeUnit: "g",
    url: "https://example.test/pack",
    ...partial,
  };
}

function ingredient(partial: Partial<Ingredient> & Pick<Ingredient, "id" | "name" | "purchaseOptions">): Ingredient {
  return {
    inciName: "",
    category: "wax",
    defaultPhase: "oil",
    typicalUsagePct: { min: 0, max: 0 },
    maxSafePct: { lip: null, bodyLotion: null },
    lipSafe: true,
    shelfLifeMonths: null,
    phWindow: null,
    phototoxic: null,
    notes: "",
    minStock: { value: 0, unit: "g" },
    reorderThresholdG: 0,
    ...partial,
  };
}

function option(partial: Partial<PurchaseOption> & Pick<PurchaseOption, "id" | "supplierId" | "sizeValue" | "priceUSD">): PurchaseOption {
  return {
    sizeUnit: "g",
    url: "https://example.test/pack",
    checkedDate: "2026-11-01",
    ...partial,
  };
}

describe("required purchase", () => {
  it("buys enough that stock after the plan is at least min stock", () => {
    // required = max(plannedDemand, plannedDemand + minStock) - onHand, floored at 0.
    expect(requiredPurchaseGrams(100, 50, 120)).toBe(30);
    expect(requiredPurchaseGrams(100, 0, 40)).toBe(60);
    expect(requiredPurchaseGrams(10, 50, 100)).toBe(0);
    expect(requiredPurchaseGrams(0, 50, 20)).toBe(30);
    expect(requiredPurchaseGrams(5, -10, 0)).toBe(5);
  });

  it("converts min stock through the bench units before comparing with on-hand grams", () => {
    const state = planReorder({
      ingredients: [
        ingredient({
          id: "wax",
          name: "Wax",
          minStock: { value: 1, unit: "oz" },
          purchaseOptions: [option({ id: "p", supplierId: "shop", sizeValue: 1, sizeUnit: "oz", priceUSD: 4 })],
        }),
      ],
      suppliers: [supplier("shop", 0, null)],
      formulas: [],
      containers: [],
      ingredientLots: [],
      plans: [],
    });
    const wax = state.materials.find((item) => item.ingredientId === "wax");
    expect(wax?.requiredG).toBeCloseTo(GRAMS_PER_OZ, 4);
    expect(wax?.purchasedG).toBeCloseTo(GRAMS_PER_OZ, 4);
  });
});

describe("pack recommendation", () => {
  it("picks the mix with the lowest cost per usable gram and allows mixed sizes", () => {
    const offers = [
      offer({ id: "small", grams: 100, priceUSD: 10, sizeValue: 100 }),
      offer({ id: "mid", grams: 200, priceUSD: 15, sizeValue: 200 }),
    ];
    const chosen = choosePacks(offers, 250, null);
    expect(chosen?.lines.map((line) => [line.optionId, line.qty])).toEqual([["mid", 2]]);
    expect(chosen?.costPerUsableG).toBeCloseTo(30 / 400, 6);
  });

  it("rejects a bigger pack that would expire and warns about it", () => {
    const offers = [
      offer({ id: "small", supplierId: "a", grams: 100, priceUSD: 10, sizeValue: 100 }),
      offer({ id: "bulk", supplierId: "b", grams: 500, priceUSD: 30, sizeValue: 500 }),
    ];
    const open = choosePacks(offers, 100, null);
    expect(open?.lines[0].optionId).toBe("bulk");
    expect(consumableGrams(100, null, 3)).toBeNull();

    const capped = choosePacks(offers, 100, 100);
    expect(capped?.lines.map((line) => line.optionId)).toEqual(["small"]);
    expect(capped?.priceUSD).toBe(10);

    const wax = ingredient({
      id: "wax",
      name: "Wax",
      shelfLifeMonths: 3,
      purchaseOptions: [
        option({ id: "small", supplierId: "a", sizeValue: 100, priceUSD: 10 }),
        option({ id: "bulk", supplierId: "b", sizeValue: 500, priceUSD: 30 }),
      ],
    });
    const plan = planReorder({
      ingredients: [wax],
      suppliers: [supplier("a", 0, null), supplier("b", 0, null)],
      formulas: [],
      containers: [],
      ingredientLots: [],
      plans: [],
      horizonMonths: 3,
    });
    // No planned demand, so there is no consumption rate and shelf life does not cap usable grams.
    expect(plan.materials).toHaveLength(0);

    const demanded = planReorder({
      ...basePlan([wax]),
      plans: [
        {
          formulaId: "formula",
          mode: "weight",
          weightG: 100,
          containerId: null,
          containerCount: 0,
          overagePct: 0,
          count: 1,
        },
      ],
      horizonMonths: 3,
    });
    const material = demanded.materials[0];
    expect(material.requiredG).toBeCloseTo(100, 4);
    expect(material.lines.map((line) => line.optionId)).toEqual(["small"]);
    expect(material.warnings.some((warning) => warning.includes("500 g") && warning.includes("expire"))).toBe(true);
    expect(material.warnings.some((warning) => warning.includes("100 g pack would expire"))).toBe(false);
  });

  it("treats an unknown shelf life as fully usable", () => {
    const plan = planReorder({
      ...basePlan([
        ingredient({
          id: "wax",
          name: "Wax",
          shelfLifeMonths: null,
          purchaseOptions: [
            option({ id: "small", supplierId: "a", sizeValue: 100, priceUSD: 10 }),
            option({ id: "bulk", supplierId: "b", sizeValue: 500, priceUSD: 30 }),
          ],
        }),
      ]),
      plans: [
        {
          formulaId: "formula",
          mode: "weight",
          weightG: 100,
          containerId: null,
          containerCount: 0,
          overagePct: 0,
          count: 1,
        },
      ],
    });
    expect(plan.materials[0].lines[0].optionId).toBe("bulk");
    expect(plan.materials[0].warnings).toEqual([]);
    expect(plan.materials[0].usableG).toBeCloseTo(500, 4);
  });

  it("adds flat shipping unless the subtotal reaches the free-shipping threshold", () => {
    const wax = ingredient({
      id: "wax",
      name: "Wax",
      shelfLifeMonths: 24,
      purchaseOptions: [option({ id: "pack", supplierId: "shop", sizeValue: 100, priceUSD: 40 })],
    });
    const oil = ingredient({
      id: "oil",
      name: "Oil",
      category: "carrier_oil",
      shelfLifeMonths: 24,
      purchaseOptions: [option({ id: "oil-pack", supplierId: "shop", sizeValue: 100, priceUSD: 20 })],
    });
    const under = planReorder({
      ...basePlan([wax]),
      suppliers: [supplier("shop", 8, 50)],
      plans: [batch(100)],
    });
    expect(under.orders[0].subtotal).toBe(40);
    expect(under.orders[0].shipping).toBe(8);
    expect(under.orders[0].total).toBe(48);
    expect(under.grandTotal).toBe(48);

    const over = planReorder({
      ...basePlan([wax, oil]),
      suppliers: [supplier("shop", 8, 50)],
      plans: [batch(100)],
    });
    expect(over.orders[0].subtotal).toBe(60);
    expect(over.orders[0].shipping).toBe(0);
    expect(over.grandTotal).toBe(60);
  });

  it("suggests a qty bump or a move when that reaches free shipping for less than the shipping saved", () => {
    const bump = planReorder({
      ...basePlan([
        ingredient({
          id: "wax",
          name: "Wax",
          shelfLifeMonths: 36,
          purchaseOptions: [option({ id: "pack", supplierId: "shop", sizeValue: 100, priceUSD: 6 })],
        }),
      ]),
      suppliers: [supplier("shop", 8, 10)],
      plans: [batch(100)],
    });
    expect(bump.orders[0].subtotal).toBe(6);
    expect(bump.orders[0].shipping).toBe(8);
    const bumped = bump.suggestions.find((item) => item.kind === "bump");
    expect(bumped?.extraCost).toBe(6);
    expect(bumped?.shippingSaved).toBe(8);
    expect(bumped && bumped.extraCost < bumped.shippingSaved).toBe(true);

    const move = planReorder({
      ...basePlan([
        ingredient({
          id: "wax",
          name: "Wax",
          shelfLifeMonths: null,
          purchaseOptions: [
            option({ id: "from-a", supplierId: "a", sizeValue: 100, priceUSD: 5 }),
            option({ id: "from-b", supplierId: "b", sizeValue: 100, priceUSD: 6 }),
          ],
        }),
        ingredient({
          id: "oil",
          name: "Oil",
          shelfLifeMonths: null,
          purchaseOptions: [option({ id: "oil", supplierId: "b", sizeValue: 100, priceUSD: 28 })],
        }),
      ]),
      suppliers: [supplier("a", 10, null), supplier("b", 10, 30)],
      plans: [batch(100)],
    });
    const moved = move.suggestions.find((item) => item.kind === "move" && item.ingredientId === "wax");
    expect(moved).toBeTruthy();
    expect(moved?.extraCost).toBeCloseTo(1, 4);
    expect(moved?.shippingSaved).toBeCloseTo(20, 4);
    expect(move.savings).toBeCloseTo(move.baselineTotal - move.grandTotal, 6);
  });

  it("reports savings against the smallest packs that cover each need, including shipping", () => {
    const plan = planReorder({
      ...basePlan([
        ingredient({
          id: "wax",
          name: "Wax",
          shelfLifeMonths: 24,
          purchaseOptions: [
            option({ id: "small", supplierId: "a", sizeValue: 50, priceUSD: 8 }),
            option({ id: "large", supplierId: "a", sizeValue: 200, priceUSD: 20 }),
          ],
        }),
      ]),
      suppliers: [supplier("a", 0, null)],
      plans: [batch(100)],
      horizonMonths: 3,
    });
    // Shelf life 24 months and a 3 month horizon make 100 g of demand usable out to 800 g, so the 200 g pack wins.
    expect(plan.materials[0].lines[0].optionId).toBe("large");
    expect(plan.baselineTotal).toBe(16);
    expect(plan.grandTotal).toBe(20);
    expect(plan.savings).toBeCloseTo(-4, 4);
  });

  it("scales a starter recipe with the existing batch sizing", () => {
    const state = createSeedState("2026-11-24T00:00:00.000Z");
    const plan = planReorder({
      ingredients: state.ingredients,
      suppliers: state.suppliers,
      formulas: state.formulas,
      containers: state.containers,
      ingredientLots: [],
      plans: [
        {
          formulaId: "classic-natural-beeswax-lip-balm",
          mode: "weight",
          weightG: 100,
          containerId: null,
          containerCount: 0,
          overagePct: 0,
          count: 2,
        },
      ],
    });
    const wax = plan.materials.find((item) => item.ingredientId === "beeswax-yellow");
    expect(wax?.plannedDemandG).toBeCloseTo(40, 4);
    expect(wax?.requiredG).toBeCloseTo(40, 4);
    expect(plan.orders.length).toBeGreaterThan(0);
    expect(plan.grandTotal).toBeGreaterThan(0);
  });
});

describe("shipping quotes", () => {
  it("adds the handling fee on every order and waives a known flat rate at the threshold", () => {
    const wax = ingredient({
      id: "wax",
      name: "Wax",
      shelfLifeMonths: 24,
      purchaseOptions: [option({ id: "pack", supplierId: "wholesale-supplies-plus", sizeValue: 100, priceUSD: 20 })],
    });
    const under = planReorder({
      ...basePlan([wax]),
      suppliers: [supplier("wholesale-supplies-plus", 8.95, 25, { name: "Wholesale Supplies Plus", handlingFeeUSD: 5.95 })],
      plans: [batch(100)],
    });
    expect(under.orders[0].shipping).toBe(8.95);
    expect(under.orders[0].handling).toBe(5.95);
    expect(under.orders[0].total).toBeCloseTo(34.9, 2);
    expect(under.shippingUnknown).toBe(false);

    const oil = ingredient({
      id: "oil",
      name: "Oil",
      shelfLifeMonths: 24,
      purchaseOptions: [option({ id: "oil-pack", supplierId: "wholesale-supplies-plus", sizeValue: 100, priceUSD: 10 })],
    });
    const over = planReorder({
      ...basePlan([wax, oil]),
      suppliers: [supplier("wholesale-supplies-plus", 8.95, 25, { name: "Wholesale Supplies Plus", handlingFeeUSD: 5.95 })],
      plans: [batch(100)],
    });
    expect(over.orders[0].subtotal).toBe(30);
    expect(over.orders[0].shipping).toBe(0);
    expect(over.orders[0].handling).toBe(5.95);
    expect(over.orders[0].total).toBeCloseTo(35.95, 2);
  });

  it("treats a null flat rate as unknown, free at a threshold, and uses an estimate when one is set", () => {
    const small = planReorder({
      ...basePlan([
        ingredient({
          id: "wax",
          name: "Wax",
          shelfLifeMonths: null,
          purchaseOptions: [option({ id: "pack", supplierId: "sks-bottle", sizeValue: 100, priceUSD: 100 })],
        }),
      ]),
      suppliers: [supplier("sks-bottle", null, 275, { name: "SKS Bottle & Packaging" })],
      plans: [batch(100)],
    });
    expect(small.orders[0].shipping).toBeNull();
    expect(small.orders[0].shippingUnknown).toBe(true);
    expect(small.orders[0].total).toBe(100);
    expect(small.shippingUnknown).toBe(true);
    expect(small.grandTotal).toBe(100);

    const large = planReorder({
      ...basePlan([
        ingredient({
          id: "wax",
          name: "Wax",
          shelfLifeMonths: null,
          purchaseOptions: [option({ id: "pack", supplierId: "sks-bottle", sizeValue: 100, priceUSD: 300 })],
        }),
      ]),
      suppliers: [supplier("sks-bottle", null, 275, { name: "SKS Bottle & Packaging" })],
      plans: [batch(100)],
    });
    expect(large.orders[0].shipping).toBe(0);
    expect(large.shippingUnknown).toBe(false);
    expect(large.grandTotal).toBe(300);

    const estimated = planReorder({
      ...basePlan([
        ingredient({
          id: "wax",
          name: "Wax",
          shelfLifeMonths: null,
          purchaseOptions: [option({ id: "pack", supplierId: "bramble-berry", sizeValue: 100, priceUSD: 12 })],
        }),
      ]),
      suppliers: [supplier("bramble-berry", null, null, { name: "Bramble Berry", userShippingEstimateUSD: 9 })],
      plans: [batch(100)],
    });
    expect(estimated.orders[0].shipping).toBe(9);
    expect(estimated.orders[0].shippingEstimated).toBe(true);
    expect(estimated.orders[0].shippingUnknown).toBe(false);
    expect(estimated.grandTotal).toBe(21);
  });

  it("does not treat unknown shipping as zero when suggesting a consolidation", () => {
    const unknown = planReorder({
      ...basePlan([
        ingredient({
          id: "wax",
          name: "Wax",
          shelfLifeMonths: null,
          purchaseOptions: [
            option({ id: "from-a", supplierId: "a", sizeValue: 100, priceUSD: 5 }),
            option({ id: "from-b", supplierId: "b", sizeValue: 100, priceUSD: 6 }),
          ],
        }),
        ingredient({
          id: "oil",
          name: "Oil",
          shelfLifeMonths: null,
          purchaseOptions: [option({ id: "oil", supplierId: "b", sizeValue: 100, priceUSD: 28 })],
        }),
      ]),
      suppliers: [supplier("a", null, null), supplier("b", 10, 30)],
      plans: [batch(100)],
    });
    expect(unknown.suggestions.some((item) => item.kind === "move")).toBe(false);

    const estimated = planReorder({
      ...basePlan([
        ingredient({
          id: "wax",
          name: "Wax",
          shelfLifeMonths: null,
          purchaseOptions: [
            option({ id: "from-a", supplierId: "a", sizeValue: 100, priceUSD: 5 }),
            option({ id: "from-b", supplierId: "b", sizeValue: 100, priceUSD: 6 }),
          ],
        }),
        ingredient({
          id: "oil",
          name: "Oil",
          shelfLifeMonths: null,
          purchaseOptions: [option({ id: "oil", supplierId: "b", sizeValue: 100, priceUSD: 28 })],
        }),
      ]),
      suppliers: [supplier("a", null, null, { userShippingEstimateUSD: 4 }), supplier("b", 10, 30)],
      plans: [batch(100)],
    });
    const moved = estimated.suggestions.find((item) => item.kind === "move" && item.ingredientId === "wax");
    expect(moved?.extraCost).toBeCloseTo(1, 4);
    expect(moved?.shippingSaved).toBeCloseTo(14, 4);
  });
});

function supplier(id: string, flat: number | null, threshold: number | null, extra: Partial<Supplier> = {}): Supplier {
  return {
    id,
    name: extra.name ?? id.toUpperCase(),
    flatShippingUSD: flat,
    freeShippingThresholdUSD: threshold,
    handlingFeeUSD: 0,
    userShippingEstimateUSD: null,
    notes: "",
    sourceUrl: "",
    ...extra,
  };
}

function batch(weightG: number) {
  return {
    formulaId: "formula",
    mode: "weight" as const,
    weightG,
    containerId: null,
    containerCount: 0,
    overagePct: 0,
    count: 1,
  };
}

function basePlan(ingredients: Ingredient[]) {
  return {
    ingredients,
    suppliers: [] as Supplier[],
    formulas: [
      {
        id: "formula",
        createdAt: "2026-11-01T00:00:00.000Z",
        draft: null,
        preferredBatch: { mode: "weight" as const, containerId: null, containerCount: 1, weightG: 100, overagePct: 0 },
        versions: [
          {
            id: "v1.0",
            versionLabel: "v1.0",
            createdAt: "2026-11-01T00:00:00.000Z",
            changeNote: "",
            name: "Test balm",
            productType: "lip" as const,
            isAnhydrous: true,
            targetPhRange: null,
            recommendedContainerIds: [],
            defaultContainerId: null,
            batchSizeDefaultG: 100,
            estimatedShelfLifeMonths: 12,
            phaseTempsC: {},
            ingredients: ingredients.map((item) => ({ ingredientId: item.id, pct: 100 / ingredients.length, phase: "oil" as const })),
            steps: [],
            notes: "",
            inciMinorOrder: [],
          },
        ],
      },
    ],
    containers: [],
    ingredientLots: [],
  };
}
