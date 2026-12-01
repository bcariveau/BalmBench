import type { BulkPrice, Container, ContainerLot, Ingredient, IngredientLot, MeasureUnit } from "../types";
import { displayToGrams } from "./units";

export function effectiveCostPerG(ingredient: Pick<Ingredient, "bulk">): number | null {
  const { packSizeG, priceUsd } = ingredient.bulk;
  if (packSizeG > 0 && Number.isFinite(priceUsd)) return priceUsd / packSizeG;
  return null;
}

export function effectiveUnitCost(container: Pick<Container, "bulk">): number | null {
  const { packQty, priceUsd } = container.bulk;
  if (packQty > 0 && Number.isFinite(priceUsd)) return priceUsd / packQty;
  return null;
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
