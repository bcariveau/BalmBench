import { createSeedState } from "./seed";
import { bulkFromIngredient, migrateBundle, migrateState } from "./migrate";
import { effectiveCostPerG } from "./catalog";

describe("v1 data migration", () => {
  it("turns the active quote and a cost override into one bulk pack", () => {
    const bulk = bulkFromIngredient({
      quotes: [
        { id: "q1", supplier: "A", packSizeG: 453.592, packLabel: "1 lb", priceUsd: 10, costPerG: 0.022, url: "https://example.test/a", checkedDate: "2026-11-23" },
        { id: "q2", supplier: "B", packSizeG: 2268, packLabel: "5 lb", priceUsd: 40, costPerG: 0.0176, url: "https://example.test/b", checkedDate: "2026-11-23" },
      ],
      activeQuoteId: "q2",
      costOverridePerG: 0.02,
    });
    expect(bulk.supplier).toBe("B");
    expect(bulk.entryUnit).toBe("lb");
    expect(bulk.entryAmount).toBe(5);
    expect(bulk.packSizeG).toBe(2268);
    expect(bulk.priceUsd).toBeCloseTo(0.02 * 2268, 4);
    expect(effectiveCostPerG({ bulk })).toBeCloseTo(0.02, 6);
  });

  it("loads a v1 localStorage state and a v1 Gist payload into the v2 schema", () => {
    const v2 = createSeedState("2026-11-24T00:00:00.000Z");
    const ingredient = v2.ingredients.find((item) => item.id === "beeswax-yellow");
    if (!ingredient) throw new Error("missing beeswax");
    const v1Ingredient = {
      ...ingredient,
      quotes: [
        {
          id: "beeswax-yellow-q1",
          supplier: ingredient.bulk.supplier,
          packSizeG: ingredient.bulk.packSizeG,
          packLabel: ingredient.bulk.packLabel,
          priceUsd: ingredient.bulk.priceUsd,
          costPerG: ingredient.bulk.priceUsd / ingredient.bulk.packSizeG,
          url: ingredient.bulk.url,
          checkedDate: ingredient.bulk.checkedDate,
        },
      ],
      activeQuoteId: "beeswax-yellow-q1",
      costOverridePerG: null,
      bulk: undefined,
    };
    const lot = {
      id: "wax-1",
      ingredientId: "beeswax-yellow",
      lotCode: "WAX-1",
      supplier: "Bramble Berry",
      qtyRemainingG: 100,
      qtyOriginalG: 200,
      unitCostPerG: 0.0264,
      purchaseDate: "2026-11-01",
      expirationDate: "2027-11-01",
      notes: "",
    };
    const local = migrateState({
      schemaVersion: 1,
      ingredients: [v1Ingredient],
      containers: v2.containers.map((container) => ({
        ...container,
        quotes: [
          {
            id: `${container.id}-q1`,
            supplier: container.bulk.supplier,
            packQty: container.bulk.packQty,
            priceUsd: container.bulk.priceUsd,
            unitCostUsd: container.bulk.packQty ? container.bulk.priceUsd / container.bulk.packQty : 0,
            url: container.bulk.url,
            checkedDate: container.bulk.checkedDate,
          },
        ],
        activeQuoteId: `${container.id}-q1`,
        costOverrideUsd: null,
        bulk: undefined,
      })),
      formulas: v2.formulas.map(({ preferredBatch: _batch, ...formula }) => formula),
      ingredientLots: [lot],
      containerLots: [],
      batches: [],
      caveats: ["keep me"],
      settings: { ...v2.settings, unitSystem: undefined, weightUnit: "oz", theme: "dark" },
    });
    expect(local.schemaVersion).toBe(2);
    expect(local.settings.unitSystem).toBe("imperial");
    expect(local.settings.theme).toBe("dark");
    expect(local.ingredients[0].bulk.packLabel).toBe(ingredient.bulk.packLabel);
    expect(local.ingredients[0].bulk.priceUsd).toBeCloseTo(ingredient.bulk.priceUsd, 4);
    expect(local.ingredientLots[0].paidUsd).toBeCloseTo(0.0264 * 200, 6);
    expect(local.formulas[0].preferredBatch.mode).toBe("weight");
    expect(local.formulas[0].preferredBatch.weightG).toBe(v2.formulas[0].versions[0].batchSizeDefaultG);
    expect(local.containers[0].bulk.packQty).toBeGreaterThan(0);
    expect(local.caveats).toEqual(["keep me"]);

    const gist = migrateBundle({
      schemaVersion: 1,
      app: "BalmBench",
      exportedAt: "2026-11-24T00:00:00.000Z",
      dataUpdatedAt: "2026-11-24T00:00:00.000Z",
      ingredients: [v1Ingredient],
      containers: [],
      formulas: [],
      ingredientLots: [lot],
      containerLots: [],
      batches: [],
      caveats: [],
      preferences: { theme: "light", weightUnit: "g", waterInciName: "Aqua", showCommonNames: false },
    });
    expect(gist.schemaVersion).toBe(2);
    expect(gist.preferences.unitSystem).toBe("metric");
    expect(gist.ingredientLots[0].paidUsd).toBeCloseTo(5.28, 2);
    expect(gist.ingredients[0].bulk.supplier).toBe(ingredient.bulk.supplier);
  });

  it("leaves a v2 state intact", () => {
    const state = createSeedState("2026-11-24T00:00:00.000Z");
    state.settings.unitSystem = "imperial";
    const again = migrateState(JSON.parse(JSON.stringify(state)));
    expect(again.settings.unitSystem).toBe("imperial");
    expect(again.ingredients.map((item) => item.bulk.priceUsd)).toEqual(state.ingredients.map((item) => item.bulk.priceUsd));
    expect(again.formulas[0].preferredBatch).toEqual(state.formulas[0].preferredBatch);
  });
});
