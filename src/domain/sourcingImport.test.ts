import packSizes from "../data/pack-sizes.json";
import type { AppState } from "../types";
import { createSeedState, defaultSettings } from "./seed";
import { containerOptionsFromBulk } from "./catalog";
import { applySourcingImport, parseSourcingFile, previewSourcingImport, type SourcingFile } from "./sourcingImport";

const sampleSourcingFixture: SourcingFile = {
  gaps: [],
  suppliers: [
    {
      id: "bramble",
      name: "Bramble Berry",
      flatShippingUSD: 8.5,
      freeShippingThresholdUSD: 50,
      handlingFeeUSD: 0,
      userShippingEstimateUSD: null,
      notes: "Retail",
      sourceUrl: "https://www.brambleberry.com",
    },
    {
      id: "wsp",
      name: "Wholesale Supplies Plus",
      flatShippingUSD: 9,
      freeShippingThresholdUSD: null,
      handlingFeeUSD: 0,
      userShippingEstimateUSD: null,
      notes: "",
      sourceUrl: "https://www.wholesalesuppliesplus.com",
    },
  ],
  materials: [
    {
      materialName: "Yellow beeswax",
      inci: "Cera Alba",
      shelfLifeMonths: 24,
      shelfLifeProvided: true,
      packs: [
        {
          supplierId: "bramble",
          sizeValue: 1,
          sizeUnit: "lb",
          priceUSD: 12.5,
          url: "https://example.test/beeswax-1lb",
          checkedDate: "2026-11-01",
        },
        {
          supplierId: "missing-shop",
          sizeValue: 5,
          sizeUnit: "lb",
          priceUSD: 40,
          url: "",
          checkedDate: "2026-11-01",
        },
      ],
    },
    {
      materialName: "Meadowfoam oil",
      inci: "Limnanthes Alba Seed Oil",
      shelfLifeMonths: 18,
      shelfLifeProvided: true,
      packs: [
        {
          supplierId: "wsp",
          sizeValue: 16,
          sizeUnit: "oz",
          priceUSD: 18,
          url: "https://example.test/meadowfoam",
          checkedDate: "2026-11-02",
        },
      ],
    },
    {
      materialName: "  ",
      inci: "",
      shelfLifeMonths: null,
      shelfLifeProvided: false,
      packs: [],
    },
  ],
};

describe("sourcing import", () => {
  it("previews and applies the sample fixture: upsert suppliers, match by name or INCI, create the rest", () => {
    const state = createSeedState("2026-11-24T00:00:00.000Z");
    const parsed = parseSourcingFile(JSON.parse(JSON.stringify(sampleSourcingFixture)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const beeswax = state.ingredients.find((item) => item.id === "beeswax-yellow");
    expect(beeswax?.name.toLowerCase()).not.toBe("yellow beeswax");
    expect(beeswax?.inciName).toBe("Cera Alba");

    const { state: next, preview } = applySourcingImport(state, parsed.file);
    expect(preview.suppliersAdded).toBe(2);
    expect(preview.suppliersUpdated).toBe(0);
    expect(preview.materialsUpdated).toBe(1);
    expect(preview.materialsCreated).toBe(1);
    expect(preview.unmatched.map((row) => row.reason)).toEqual([
      "Supplier missing-shop is not in this file or the bench.",
      "Needs a material name or an INCI name.",
    ]);

    const updated = next.ingredients.find((item) => item.id === "beeswax-yellow");
    expect(updated?.shelfLifeMonths).toBe(24);
    // The file only covers "bramble", so packs from every other supplier stay; bramble's pack is added.
    const fromFile = updated?.purchaseOptions.filter((option) => option.supplierId === "bramble") ?? [];
    expect(fromFile).toHaveLength(1);
    expect(fromFile[0].sizeUnit).toBe("lb");
    expect(fromFile[0].priceUSD).toBe(12.5);
    expect(updated?.purchaseOptions.length).toBe((beeswax?.purchaseOptions.length ?? 0) + 1);

    const created = next.ingredients.find((item) => item.name === "Meadowfoam oil");
    expect(created?.inciName).toBe("Limnanthes Alba Seed Oil");
    expect(created?.purchaseOptions[0].sizeValue).toBe(16);

    const again = applySourcingImport(next, parsed.file);
    expect(again.preview.suppliersAdded).toBe(0);
    expect(again.preview.suppliersUpdated).toBe(2);
    expect(again.preview.materialsCreated).toBe(0);
    expect(again.preview.materialsUpdated).toBe(2);
    expect(next.suppliers.find((item) => item.id === "bramble")?.flatShippingUSD).toBe(8.5);
  });

  it("matches a trimmed case-insensitive name before INCI", () => {
    const state = createSeedState("2026-11-24T00:00:00.000Z");
    const parsed = parseSourcingFile({
      suppliers: [{ id: "shop", name: "Shop", flatShippingUSD: 0, freeShippingThresholdUSD: null, notes: "", sourceUrl: "" }],
      materials: [
        {
          materialName: "  castor oil ",
          inci: "Something Else",
          shelfLifeMonths: 12,
          packs: [{ supplierId: "shop", sizeValue: 8, sizeUnit: "oz", priceUSD: 9, url: "", checkedDate: "2026-11-01" }],
        },
      ],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const { state: next, preview } = applySourcingImport(state, parsed.file);
    expect(preview.materialsUpdated).toBe(1);
    expect(preview.materialsCreated).toBe(0);
    expect(next.ingredients.find((item) => item.id === "castor-oil")?.purchaseOptions.find((option) => option.supplierId === "shop")?.priceUSD).toBe(9);
    expect(next.ingredients.find((item) => item.id === "castor-oil")?.inciName).not.toBe("Something Else");
  });

  it("imports the bundled pack catalog: 18 raw materials, and packaging goes to matching containers", () => {
    const parsed = parseSourcingFile(packSizes);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const bench: AppState = {
      schemaVersion: 3,
      suppliers: [],
      ingredients: [],
      containers: [],
      formulas: [],
      ingredientLots: [],
      containerLots: [],
      batches: [],
      caveats: [],
      settings: defaultSettings("2026-12-02T00:00:00.000Z"),
    };
    const { state, preview } = applySourcingImport(bench, parsed.file);
    expect(state.suppliers).toHaveLength(6);
    expect(state.ingredients).toHaveLength(18);
    expect(preview.materialsCreated).toBe(18);
    // Five packaging rows have no container on this empty bench, so they are reported, never turned into raw materials.
    expect(preview.unmatched.filter((row) => row.reason.startsWith("No container"))).toHaveLength(5);
    expect(state.ingredients.reduce((sum, item) => sum + item.purchaseOptions.length, 0)).toBe(230);
    expect(state.ingredients.find((item) => item.name === "Distilled Water")?.purchaseOptions.map((option) => option.supplierId)).toEqual(["walmart", "walmart"]);
    expect(preview.gaps.length).toBeGreaterThan(0);
    const wsp = state.suppliers.find((item) => item.id === "wholesale-supplies-plus");
    expect(wsp?.flatShippingUSD).toBe(8.95);
    expect(wsp?.freeShippingThresholdUSD).toBe(25);
    expect(wsp?.handlingFeeUSD).toBe(5.95);
    expect(state.suppliers.find((item) => item.id === "bramble-berry")?.flatShippingUSD).toBeNull();
    expect(state.suppliers.find((item) => item.id === "bulk-apothecary")?.flatShippingUSD).toBeNull();
    expect(state.suppliers.find((item) => item.id === "mountain-rose-herbs")?.freeShippingThresholdUSD).toBeNull();
    const sks = state.suppliers.find((item) => item.id === "sks-bottle");
    expect(sks?.flatShippingUSD).toBeNull();
    expect(sks?.freeShippingThresholdUSD).toBe(275);
    const seeded = createSeedState("2026-12-02T00:00:00.000Z");
    expect(seeded.ingredients.find((item) => item.id === "beeswax-yellow")?.purchaseOptions.length).toBeGreaterThan(1);
    expect(seeded.suppliers.some((item) => item.id === "sks-bottle")).toBe(true);
    expect(seeded.ingredients.some((item) => item.name.includes("Lip Balm Tubes"))).toBe(false);
    const tubes = seeded.containers.find((item) => item.id === "tube-lip-015oz");
    expect(tubes?.purchaseOptions.length).toBe(13);
    expect(new Set(tubes?.purchaseOptions.map((option) => option.supplierId))).toEqual(new Set(["sks-bottle", "bramble-berry", "wholesale-supplies-plus"]));
    expect(seeded.containers.every((item) => item.purchaseOptions.length > 0)).toBe(true);
  });
});

describe("bundled catalog update on an older bench", () => {
  it("adds every size once, maps old supplier ids, and has nothing left to offer afterwards", () => {
    const parsed = parseSourcingFile(packSizes);
    if (!parsed.ok) throw new Error(parsed.error);
    const seed = createSeedState("2026-11-24T00:00:00.000Z");
    // What a v2 bench looks like after migration: one pack per material, and the container's single bulk price.
    const old: AppState = {
      ...seed,
      suppliers: [],
      ingredients: seed.ingredients.map((item) => ({ ...item, purchaseOptions: item.purchaseOptions.slice(0, 1).map((option) => ({ ...option, checkedDate: "2026-11-23" })) })),
      containers: seed.containers.map((item) => ({ ...item, purchaseOptions: containerOptionsFromBulk(item, []) })),
    };
    expect(old.containers.find((item) => item.id === "tube-lip-015oz")?.purchaseOptions[0].supplierId).toBe("sks-bottle-packaging");
    const first = previewSourcingImport(old, parsed.file);
    expect(first.packsAdded).toBeGreaterThan(200);
    const updated = applySourcingImport(old, parsed.file).state;
    const tubes = updated.containers.find((item) => item.id === "tube-lip-015oz");
    expect(tubes?.purchaseOptions.some((option) => option.supplierId === "sks-bottle-packaging")).toBe(false);
    expect(tubes?.purchaseOptions).toHaveLength(13);
    expect(updated.ingredients.find((item) => item.id === "beeswax-yellow")?.purchaseOptions).toHaveLength(13);
    const again = previewSourcingImport(updated, parsed.file);
    expect(again.packsAdded + again.packsRepriced).toBe(0);
  });

  it("keeps a pack the owner added after the catalog was checked", () => {
    const parsed = parseSourcingFile(packSizes);
    if (!parsed.ok) throw new Error(parsed.error);
    const seed = createSeedState("2026-12-02T00:00:00.000Z");
    const mine = { id: "mine", supplierId: "bramble-berry", sizeValue: 10, sizeUnit: "lb" as const, priceUSD: 99, url: "", checkedDate: "2026-12-10" };
    const bench: AppState = {
      ...seed,
      ingredients: seed.ingredients.map((item) => (item.id === "beeswax-yellow" ? { ...item, purchaseOptions: [...item.purchaseOptions, mine] } : item)),
    };
    const next = applySourcingImport(bench, parsed.file).state;
    expect(next.ingredients.find((item) => item.id === "beeswax-yellow")?.purchaseOptions.some((option) => option.id === "mine")).toBe(true);
  });
});
