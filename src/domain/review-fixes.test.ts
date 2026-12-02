import type { FormulaVersion, IngredientLot, Supplier } from "../types";
import { applyBatch, buildBatchPlan, type BatchDraftInput } from "./batch";
import { applyLotQty } from "./fefo";
import { addMonths } from "./format";
import { assessSync, gistRevision } from "./gist";
import { choosePacks, groupSupplierOrders, type PackOffer } from "./reorder";
import { scaleFormula } from "./scale";
import { createSeedState, STORAGE_KEY } from "./seed";
import { loadStateWithRecovery, RECOVERY_PREFIX } from "./storage";

function lot(partial: Partial<IngredientLot> & Pick<IngredientLot, "id" | "qtyRemainingG">): IngredientLot {
  return {
    ingredientId: "wax",
    lotCode: partial.id.toUpperCase(),
    supplier: "",
    qtyOriginalG: partial.qtyRemainingG,
    paidUsd: 0,
    unitCostPerG: 0,
    purchaseDate: "2026-01-01",
    expirationDate: "2027-12-31",
    notes: "",
    ...partial,
  };
}

function draft(version: FormulaVersion, ingredientLots: IngredientLot[], madeDate = "2026-11-24"): BatchDraftInput {
  const state = createSeedState("2026-11-24T00:00:00.000Z");
  return {
    formulaId: "f",
    version,
    ingredients: [{ ...state.ingredients[0], id: "wax", name: "Wax" }],
    containers: state.containers,
    ingredientLots,
    containerLots: [],
    containerId: state.containers[0].id,
    scale: { mode: "weight", weightValue: 100, weightUnit: "g", containerCount: 0, fillG: 0, overagePct: 0 },
    lotCode: "LB-1",
    madeDate,
    notes: "",
    rdOverride: false,
  };
}

function version(lines: { pct: number }[]): FormulaVersion {
  const state = createSeedState("2026-11-24T00:00:00.000Z");
  return { ...state.formulas[0].versions[0], ingredients: lines.map((line) => ({ ingredientId: "wax", pct: line.pct, phase: "oil" as const })) };
}

describe("reorder pack search", () => {
  it("covers a need larger than eight of the biggest pack", () => {
    const offers: PackOffer[] = [{ id: "p100", supplierId: "s", grams: 100, priceUSD: 5, sizeValue: 100, sizeUnit: "g", url: "" }];
    const chosen = choosePacks(offers, 1000, null);
    expect(chosen).not.toBeNull();
    expect(chosen?.lines).toEqual([expect.objectContaining({ optionId: "p100", qty: 10 })]);
    expect(chosen?.purchasedG).toBe(1000);
  });

  it("treats a supplier missing from the list as unknown shipping, not free", () => {
    const suppliers: Supplier[] = [];
    const [order] = groupSupplierOrders(
      [{ ingredientId: "wax", ingredientName: "Wax", optionId: "p", supplierId: "gone", qty: 1, sizeValue: 1, sizeUnit: "lb", priceEach: 10, lineTotal: 10, url: "" }],
      suppliers,
    );
    expect(order.shippingUnknown).toBe(true);
    expect(order.shipping).toBeNull();
  });
});

describe("batch stock planning", () => {
  it("does not plan the same lot twice when a formula lists an ingredient twice", () => {
    const applied = applyBatch(draft(version([{ pct: 10 }, { pct: 5 }]), [lot({ id: "w1", qtyRemainingG: 12 })]));
    expect(applied.ingredientLots[0].qtyRemainingG).toBe(0);
    expect(applied.batch.rawDeductions.reduce((sum, row) => sum + row.grams, 0)).toBe(12);
    expect(applied.batch.shortages.map((item) => item.needed - item.available)).toEqual([3]);
  });

  it("sums deductions that hit the same lot", () => {
    const [next] = applyLotQty([lot({ id: "w1", qtyRemainingG: 20 })], [
      { id: "w1", qty: 10 },
      { id: "w1", qty: 5 },
    ], "qtyRemainingG");
    expect(next.qtyRemainingG).toBe(5);
  });

  it("skips lots that expired before the made date and reports them", () => {
    const plan = buildBatchPlan(
      draft(version([{ pct: 10 }]), [lot({ id: "old", qtyRemainingG: 50, expirationDate: "2026-10-01" }), lot({ id: "new", qtyRemainingG: 50 })]),
    );
    expect(plan.lines[0].deductions.map((row) => row.lotId)).toEqual(["new"]);
    expect(plan.lines[0].expiredG).toBe(50);
    expect(plan.lines[0].availableG).toBe(50);
  });
});

describe("weight-mode scaling", () => {
  it("leaves room for overage the same way count mode does", () => {
    const count = scaleFormula([], { mode: "count", weightValue: 0, weightUnit: "g", containerCount: 100, fillG: 4.25, overagePct: 10 });
    const weight = scaleFormula([], { mode: "weight", weightValue: count.batchG, weightUnit: "g", containerCount: 0, fillG: 4.25, overagePct: 10 });
    expect(weight.units).toBe(100);
  });
});

describe("addMonths", () => {
  it("clamps to the end of a shorter month", () => {
    expect(addMonths("2026-08-31", 6)).toBe("2027-02-28");
    expect(addMonths("2027-12-31", 2)).toBe("2028-02-29");
    expect(addMonths("2026-01-15", 12)).toBe("2027-01-15");
  });
});

describe("gist revision", () => {
  it("prefers the commit SHA over the ETag", () => {
    expect(gistRevision({ history: [{ version: "abc" }], updated_at: "t" }, 'W/"etag"')).toBe("abc");
    expect(gistRevision({ updated_at: "t" }, 'W/"etag"')).toBe('W/"etag"');
  });

  it("still matches a revision stored as an ETag by an older version", () => {
    expect(assessSync({ localDirty: true, lastSyncedRevision: 'W/"old"', remoteRevision: "sha", remoteEtag: 'W/"old"' })).toBe("push");
  });
});

describe("loading stored data", () => {
  function memory(initial: Record<string, string>) {
    const data = { ...initial };
    return { data, getItem: (key: string) => data[key] ?? null, setItem: (key: string, value: string) => void (data[key] = value) };
  }

  it("backs up unreadable data before loading starter data", () => {
    const storage = memory({ [STORAGE_KEY]: "{not json" });
    const result = loadStateWithRecovery(storage, new Date("2026-12-01T00:00:00.000Z"));
    expect(result.recoveryKey).toBe(`${RECOVERY_PREFIX}2026-12-01T00:00:00.000Z`);
    expect(storage.data[result.recoveryKey!]).toBe("{not json");
    expect(result.state.formulas.length).toBeGreaterThan(0);
  });

  it("loads a normal bench without a recovery copy", () => {
    const storage = memory({ [STORAGE_KEY]: JSON.stringify(createSeedState("2026-11-24T00:00:00.000Z")) });
    expect(loadStateWithRecovery(storage).recoveryKey).toBeNull();
  });
});
