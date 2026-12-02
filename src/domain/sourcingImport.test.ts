import { createSeedState } from "./seed";
import { applySourcingImport, parseSourcingFile, type SourcingFile } from "./sourcingImport";

const sampleSourcingFixture: SourcingFile = {
  suppliers: [
    {
      id: "bramble",
      name: "Bramble Berry",
      flatShippingUSD: 8.5,
      freeShippingThresholdUSD: 50,
      notes: "Retail",
      sourceUrl: "https://www.brambleberry.com",
    },
    {
      id: "wsp",
      name: "Wholesale Supplies Plus",
      flatShippingUSD: 9,
      freeShippingThresholdUSD: null,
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
    expect(updated?.purchaseOptions).toHaveLength(1);
    expect(updated?.purchaseOptions[0].supplierId).toBe("bramble");
    expect(updated?.purchaseOptions[0].sizeUnit).toBe("lb");
    expect(updated?.purchaseOptions[0].priceUSD).toBe(12.5);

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
    expect(next.ingredients.find((item) => item.id === "castor-oil")?.purchaseOptions[0].priceUSD).toBe(9);
    expect(next.ingredients.find((item) => item.id === "castor-oil")?.inciName).not.toBe("Something Else");
  });
});
