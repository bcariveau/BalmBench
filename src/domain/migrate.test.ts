import { createSeedState } from "./seed";
import { bulkFromIngredient, migrateBundle, migrateState, purchaseOptionFromBulk, supplierForBulkName } from "./migrate";
import { effectiveCostPerG, optionCostPerG, optionGrams, packPhrase } from "./catalog";
import { UNKNOWN_SUPPLIER_ID } from "./suppliers";
import type { Supplier } from "../types";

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
    const suppliers: Supplier[] = [];
    const supplierId = supplierForBulkName(bulk.supplier, suppliers);
    expect(supplierId).not.toBe(UNKNOWN_SUPPLIER_ID);
    expect(effectiveCostPerG({ purchaseOptions: [purchaseOptionFromBulk("wax", bulk, supplierId)], category: "wax" })).toBeCloseTo(0.02, 4);
  });

  it("turns a v2 bulk price into one purchase option, using Unknown supplier when the pack names nobody", () => {
    const named = migrateState({
      schemaVersion: 2,
      ingredients: [
        {
          id: "wax",
          name: "Wax",
          inciName: "Cera Alba",
          category: "wax",
          bulk: {
            supplier: "Bramble Berry",
            packLabel: "1 lb",
            packSizeG: 453.592,
            packQty: 0,
            priceUsd: 12,
            url: "https://example.test/wax",
            checkedDate: "2026-11-01",
            entryAmount: 1,
            entryUnit: "lb",
          },
          reorderThresholdG: 40,
        },
      ],
      containers: [],
      formulas: [],
      ingredientLots: [],
      containerLots: [],
      batches: [],
      caveats: [],
      settings: { theme: "light", unitSystem: "metric", waterInciName: "Aqua", showCommonNames: false, githubToken: "", gistId: null, lastSyncedAt: null, lastSyncedRevision: null, localRevision: 1, syncedLocalRevision: 1, dataUpdatedAt: "2026-11-24T00:00:00.000Z" },
      suppliers: [{ id: "bramble-berry", name: "Bramble Berry", flatShippingUSD: 7, freeShippingThresholdUSD: 40, notes: "", sourceUrl: "" }],
    });
    expect(named.schemaVersion).toBe(3);
    expect(named.ingredients[0].purchaseOptions).toHaveLength(1);
    expect(named.ingredients[0].purchaseOptions[0].supplierId).toBe("bramble-berry");
    expect(named.ingredients[0].purchaseOptions[0].sizeValue).toBe(1);
    expect(named.ingredients[0].purchaseOptions[0].sizeUnit).toBe("lb");
    expect(named.ingredients[0].purchaseOptions[0].priceUSD).toBe(12);
    expect(named.ingredients[0].minStock).toEqual({ value: 40, unit: "g" });
    expect(named.suppliers).toHaveLength(1);
    expect(effectiveCostPerG(named.ingredients[0])).toBeGreaterThan(0);

    const unknown = migrateState({
      schemaVersion: 2,
      ingredients: [
        {
          id: "oil",
          name: "Oil",
          bulk: {
            supplier: "",
            packLabel: "100 g",
            packSizeG: 100,
            packQty: 0,
            priceUsd: 5,
            url: "",
            checkedDate: "",
            entryAmount: 100,
            entryUnit: "g",
          },
        },
      ],
      containers: [],
      formulas: [],
      ingredientLots: [],
      containerLots: [],
      batches: [],
      caveats: [],
      settings: { theme: "light", unitSystem: "metric" },
    });
    expect(unknown.ingredients[0].purchaseOptions[0].supplierId).toBe(UNKNOWN_SUPPLIER_ID);
    expect(unknown.suppliers.map((item) => item.name)).toEqual(["Unknown supplier"]);
  });

  it("loads a v1 localStorage state and a v1 Gist payload into the current schema", () => {
    const v2 = createSeedState("2026-11-24T00:00:00.000Z");
    const ingredient = v2.ingredients.find((item) => item.id === "beeswax-yellow");
    if (!ingredient) throw new Error("missing beeswax");
    const pack = ingredient.purchaseOptions[0];
    const supplierName = v2.suppliers.find((item) => item.id === pack.supplierId)?.name ?? "";
    const v1Fields: Record<string, unknown> = { ...ingredient };
    delete v1Fields.purchaseOptions;
    delete v1Fields.minStock;
    const v1Ingredient = {
      ...v1Fields,
      quotes: [
        {
          id: "beeswax-yellow-q1",
          supplier: supplierName,
          packSizeG: optionGrams(pack),
          packLabel: packPhrase(pack.sizeValue, pack.sizeUnit),
          priceUsd: pack.priceUSD,
          url: pack.url,
          checkedDate: pack.checkedDate,
        },
      ],
      activeQuoteId: "beeswax-yellow-q1",
      costOverridePerG: null,
      bulk: undefined,
      purchaseOptions: undefined,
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
    expect(local.schemaVersion).toBe(3);
    expect(local.settings.unitSystem).toBe("imperial");
    expect(local.settings.theme).toBe("dark");
    expect(local.ingredients[0].purchaseOptions[0].priceUSD).toBeCloseTo(ingredient.purchaseOptions[0].priceUSD, 4);
    expect(local.ingredients[0].purchaseOptions[0].sizeUnit).toBe(ingredient.purchaseOptions[0].sizeUnit);
    expect(effectiveCostPerG(local.ingredients[0])).toBeCloseTo(optionCostPerG(pack) ?? 0, 4);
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
    expect(gist.schemaVersion).toBe(3);
    // Saved before the temperature setting existed, so it switches once to the US defaults.
    expect(gist.preferences.unitSystem).toBe("imperial");
    expect(gist.preferences.temperatureUnit).toBe("F");
    expect(gist.ingredientLots[0].paidUsd).toBeCloseTo(5.28, 2);
    expect(gist.suppliers.some((item) => item.name === supplierName)).toBe(true);
    expect(gist.ingredients[0].purchaseOptions[0].priceUSD).toBeCloseTo(pack.priceUSD, 4);
  });

  it("keeps an explicit metric and °C choice once it has been saved", () => {
    const state = createSeedState("2026-11-24T00:00:00.000Z");
    expect(state.settings.unitSystem).toBe("imperial");
    expect(state.settings.temperatureUnit).toBe("F");
    state.settings.unitSystem = "metric";
    state.settings.temperatureUnit = "C";
    const again = migrateState(JSON.parse(JSON.stringify(state)));
    expect(again.settings.unitSystem).toBe("metric");
    expect(again.settings.temperatureUnit).toBe("C");
  });

  it("leaves a current state intact and keeps a v2 bulk price's cost", () => {
    const state = createSeedState("2026-11-24T00:00:00.000Z");
    state.settings.unitSystem = "imperial";
    const again = migrateState(JSON.parse(JSON.stringify(state)));
    expect(again.schemaVersion).toBe(3);
    expect(again.settings.unitSystem).toBe("imperial");
    expect(again.ingredients.map((item) => item.purchaseOptions[0]?.priceUSD)).toEqual(state.ingredients.map((item) => item.purchaseOptions[0]?.priceUSD));
    expect(again.suppliers.map((item) => item.id)).toEqual(state.suppliers.map((item) => item.id));
    expect(again.formulas[0].preferredBatch).toEqual(state.formulas[0].preferredBatch);
  });
});
