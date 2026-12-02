import type {
  BulkPrice,
  Container,
  ContainerLot,
  ContainerPurchaseOption,
  Ingredient,
  IngredientLot,
  MeasureUnit,
  PurchaseOption,
  StockAmount,
  Supplier,
} from "../types";
import { supplierIdFromName } from "./suppliers";
import { displayToGrams, densityGPerMl } from "./units";

export function optionGrams(option: Pick<PurchaseOption, "sizeValue" | "sizeUnit">, density = 1): number {
  return displayToGrams(option.sizeValue, option.sizeUnit, density);
}

export function optionCostPerG(option: PurchaseOption, density = 1): number | null {
  const grams = optionGrams(option, density);
  if (grams > 0 && Number.isFinite(option.priceUSD)) return option.priceUSD / grams;
  return null;
}

/** Cheapest pack by cost per gram. Shortage costing uses this the way v2 used the single bulk price. */
export function primaryOption(ingredient: { purchaseOptions?: PurchaseOption[]; category?: string }): PurchaseOption | null {
  const options = ingredient.purchaseOptions ?? [];
  const density = densityGPerMl(ingredient.category) ?? 1;
  let best: PurchaseOption | null = null;
  let bestCost = Number.POSITIVE_INFINITY;
  for (const option of options) {
    const cost = optionCostPerG(option, density);
    if (cost == null) continue;
    if (cost < bestCost) {
      best = option;
      bestCost = cost;
    }
  }
  return best ?? options[0] ?? null;
}

export function effectiveCostPerG(ingredient: { purchaseOptions?: PurchaseOption[]; category?: string }): number | null {
  const option = primaryOption(ingredient);
  if (!option) return null;
  return optionCostPerG(option, densityGPerMl(ingredient.category) ?? 1);
}

export function minStockGrams(ingredient: { minStock?: StockAmount; category?: string }): number {
  if (!ingredient.minStock) return 0;
  return displayToGrams(ingredient.minStock.value, ingredient.minStock.unit, densityGPerMl(ingredient.category) ?? 1);
}

export function containerOptionUnitCost(option: Pick<ContainerPurchaseOption, "packQty" | "priceUSD">): number | null {
  if (option.packQty > 0 && Number.isFinite(option.priceUSD) && option.priceUSD > 0) return option.priceUSD / option.packQty;
  return null;
}

/** Cheapest per container across every pack option; the legacy bulk price when there are none. */
export function effectiveUnitCost(container: Pick<Container, "bulk"> & { purchaseOptions?: ContainerPurchaseOption[] }): number | null {
  const costs = (container.purchaseOptions ?? []).map(containerOptionUnitCost).filter((cost): cost is number => cost != null);
  if (costs.length) return Math.min(...costs);
  const { packQty, priceUsd } = container.bulk;
  if (packQty > 0 && Number.isFinite(priceUsd)) return priceUsd / packQty;
  return null;
}

/** Older benches stored one bulk pack per container. Turn it into a purchase option so it can sit next to the others. */
export function containerOptionsFromBulk(container: Pick<Container, "id" | "bulk">, suppliers: Pick<Supplier, "id" | "name">[]): ContainerPurchaseOption[] {
  const { bulk } = container;
  if (!(bulk.packQty > 0) || !(bulk.priceUsd > 0)) return [];
  const name = bulk.supplier.trim();
  const supplier = suppliers.find((item) => item.name.trim().toLowerCase() === name.toLowerCase());
  return [
    {
      id: `${container.id}-bulk`,
      supplierId: supplier?.id ?? supplierIdFromName(name),
      packQty: bulk.packQty,
      priceUSD: bulk.priceUsd,
      url: bulk.url,
      checkedDate: bulk.checkedDate,
      notes: bulk.packLabel,
    },
  ];
}

export function ingredientOnHand(lots: IngredientLot[], ingredientId: string): number {
  return lots.filter((lot) => lot.ingredientId === ingredientId).reduce((sum, lot) => sum + lot.qtyRemainingG, 0);
}

export function containerOnHand(lots: ContainerLot[], containerId: string): number {
  return lots.filter((lot) => lot.containerId === containerId).reduce((sum, lot) => sum + lot.qtyRemaining, 0);
}

export function nearestExpiry(lots: { qty: number; expirationDate: string }[]): string {
  const dates = lots.filter((lot) => lot.qty > 0 && lot.expirationDate).map((lot) => lot.expirationDate);
  if (!dates.length) return "";
  return dates.slice().sort()[0];
}

export function ingredientMap(ingredients: Ingredient[]): Map<string, Ingredient> {
  return new Map(ingredients.map((item) => [item.id, item]));
}

export function recomputeBulk(bulk: BulkPrice, kind: "mass" | "count", density = 1): BulkPrice {
  if (kind === "count") {
    const packQty = Math.max(0, Math.round(bulk.entryAmount));
    return {
      ...bulk,
      packQty,
      packSizeG: 0,
      packLabel: bulk.packLabel.trim() || (packQty ? `Pack of ${packQty}` : ""),
    };
  }
  const packSizeG = displayToGrams(bulk.entryAmount, bulk.entryUnit, density);
  return {
    ...bulk,
    packSizeG,
    packQty: 0,
    packLabel: bulk.packLabel.trim() || packPhrase(bulk.entryAmount, bulk.entryUnit),
  };
}

export function packPhrase(amount: number, unit: MeasureUnit): string {
  const unitText = unit === "flOz" ? "fl oz" : unit;
  return `${amount} ${unitText}`;
}

/** Price a receipt from the current bulk pack, which the maker can override with what they actually paid. */
export function proratePaid(qty: number, packSize: number, packPrice: number): number {
  if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(packSize) || packSize <= 0 || !Number.isFinite(packPrice)) return 0;
  return (qty / packSize) * packPrice;
}

export function unitCostFromPaid(paidUsd: number, qty: number): number {
  if (!Number.isFinite(paidUsd) || !Number.isFinite(qty) || qty <= 0) return 0;
  return paidUsd / qty;
}
