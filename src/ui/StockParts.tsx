import { useMemo, useState } from "react";
import { packPhrase, unitCostFromPaid } from "../domain/catalog";
import { addMonths, money, todayISO, uid } from "../domain/format";
import { shortNote } from "../domain/reorder";
import { compareContainerPacks, comparePacks, type ContainerPackChoice, type PackChoice, type StockStatus } from "../domain/stock";
import { densityGPerMl, displayToGrams, formatMass, GRAMS_PER_LB, gramsToDisplay, unitLabel, unitsFor } from "../domain/units";
import { useStore } from "../state/Store";
import type { Container, Ingredient, IngredientLot, MeasureUnit, Supplier, UnitSystem } from "../types";
import { Badge } from "./bits";

/** Price per gram in metric; per ounce (or pound for bulk) in imperial, which is how US suppliers list it. */
export function unitPrice(costPerG: number | null, system: UnitSystem): string {
  if (costPerG == null) return "—";
  if (system === "imperial") return `${money(costPerG * GRAMS_PER_LB)}/lb`;
  return `${money(costPerG * 1000)}/kg`;
}

export function StockBadges({ status, system }: { status: StockStatus; system: UnitSystem }) {
  return (
    <>
      {status.level === "out" ? <Badge tone="clay">Out</Badge> : null}
      {status.level === "low" ? <Badge tone="amber">Low</Badge> : null}
      {status.expiredG > 0.0005 ? <Badge tone="clay">{formatMass(status.expiredG, system)} expired</Badge> : null}
      {status.expiringSoonG > 0.0005 ? <Badge tone="amber">Expires soon</Badge> : null}
    </>
  );
}

/** Every pack size from every supplier for one material, cheapest per unit first. */
export function PackTable({
  ingredient,
  suppliers,
  system,
  onReceive,
}: {
  ingredient: Ingredient;
  suppliers: Supplier[];
  system: UnitSystem;
  onReceive?: (choice: PackChoice) => void;
}) {
  const rows = useMemo(() => comparePacks(ingredient, suppliers), [ingredient, suppliers]);
  if (!rows.length) return <p className="muted">No pack sizes yet. Add them under Inventory → Catalog.</p>;
  return (
    <div className="pack-cmp" data-testid="pack-compare">
      <div className="pack-cmp-row pack-cmp-head" aria-hidden="true">
        <span>Supplier</span>
        <span>Size</span>
        <span>Price</span>
        <span>Unit price</span>
        <span />
      </div>
      {rows.map((row) => (
        <div key={row.option.id} className={row.best ? "pack-cmp-row best" : "pack-cmp-row"} data-testid="pack-compare-row">
          <span className="pack-cmp-supplier">
            <strong>{row.supplierName}</strong>
            <small className="muted">{row.shippingNote}</small>
          </span>
          <span className="pack-cmp-supplier">
            {packPhrase(row.option.sizeValue, row.option.sizeUnit)}
            {row.option.notes ? <small className="muted">{shortNote(row.option.notes)}</small> : null}
          </span>
          <span>{money(row.priceUSD)}</span>
          <span>
            {unitPrice(row.costPerG, system)}{" "}
            {row.best ? <Badge tone="sage">Best value</Badge> : null}
            {!row.best && row.overBestPct != null ? <small className="muted">+{Math.round(row.overBestPct)}%</small> : null}
          </span>
          <span className="cluster">
            {row.option.url ? (
              <a href={row.option.url} target="_blank" rel="noopener noreferrer">
                Shop
              </a>
            ) : null}
            {onReceive ? (
              <button className="btn ghost" type="button" onClick={() => onReceive(row)}>
                Received
              </button>
            ) : null}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Every pack of one container from every supplier, cheapest per container first. */
export function ContainerPackTable({
  container,
  suppliers,
  onReceive,
}: {
  container: Container;
  suppliers: Supplier[];
  onReceive?: (choice: ContainerPackChoice) => void;
}) {
  const rows = useMemo(() => compareContainerPacks(container, suppliers), [container, suppliers]);
  if (!rows.length) return <p className="muted">No packs yet. Add them under Inventory → Catalog.</p>;
  return (
    <div className="pack-cmp" data-testid="container-pack-compare">
      <div className="pack-cmp-row pack-cmp-head" aria-hidden="true">
        <span>Supplier</span>
        <span>Pack</span>
        <span>Price</span>
        <span>Each</span>
        <span />
      </div>
      {rows.map((row) => (
        <div key={row.option.id} className={row.best ? "pack-cmp-row best" : "pack-cmp-row"}>
          <span className="pack-cmp-supplier">
            <strong>{row.supplierName}</strong>
            <small className="muted">{row.option.notes ? `${row.option.notes} · ` : ""}{row.shippingNote}</small>
          </span>
          <span>{row.option.packQty} per pack</span>
          <span>{money(row.option.priceUSD)}</span>
          <span>
            {row.unitCost == null ? "—" : money(row.unitCost, 3)}{" "}
            {row.best ? <Badge tone="sage">Best value</Badge> : null}
            {!row.best && row.overBestPct != null ? <small className="muted">+{Math.round(row.overBestPct)}%</small> : null}
          </span>
          <span className="cluster">
            {row.option.url ? (
              <a href={row.option.url} target="_blank" rel="noopener noreferrer">
                Shop
              </a>
            ) : null}
            {onReceive ? (
              <button className="btn ghost" type="button" onClick={() => onReceive(row)}>
                Received
              </button>
            ) : null}
          </span>
        </div>
      ))}
    </div>
  );
}

interface ReceiptForm {
  ingredientId: string;
  /** Purchase option id, or "" for a custom amount. */
  optionId: string;
  packs: number;
  qty: number;
  unit: MeasureUnit;
  paid: number;
  paidTouched: boolean;
  supplier: string;
  lotCode: string;
  purchase: string;
  expiration: string;
  expirationTouched: boolean;
  notes: string;
}

function unitChoices(system: UnitSystem, category: string | undefined, extra?: MeasureUnit): MeasureUnit[] {
  const units = unitsFor(system, category);
  return extra && !units.includes(extra) ? [extra, ...units] : units;
}

function defaultExpiry(ingredient: Ingredient | undefined, purchase: string): string {
  // Unknown shelf life means no expiry date, never "expires today".
  return ingredient && ingredient.shelfLifeMonths != null ? addMonths(purchase, ingredient.shelfLifeMonths) : "";
}

function withPack(form: ReceiptForm, ingredient: Ingredient | undefined, suppliers: Supplier[], optionId: string, packs: number): ReceiptForm {
  const option = ingredient?.purchaseOptions.find((item) => item.id === optionId);
  if (!option) return { ...form, optionId: "" };
  const count = Math.max(1, Math.floor(packs) || 1);
  return {
    ...form,
    optionId,
    packs: count,
    qty: Math.round(option.sizeValue * count * 1000) / 1000,
    unit: option.sizeUnit,
    paid: form.paidTouched ? form.paid : Math.round(option.priceUSD * count * 100) / 100,
    supplier: suppliers.find((item) => item.id === option.supplierId)?.name ?? form.supplier,
  };
}

export function blankReceiptForm(ingredient: Ingredient | undefined, system: UnitSystem, suppliers: Supplier[], optionId?: string): ReceiptForm {
  const purchase = todayISO();
  const base: ReceiptForm = {
    ingredientId: ingredient?.id ?? "",
    optionId: "",
    packs: 1,
    qty: 0,
    unit: unitsFor(system, ingredient?.category)[0] ?? "g",
    paid: 0,
    paidTouched: false,
    supplier: "",
    lotCode: "",
    purchase,
    expiration: defaultExpiry(ingredient, purchase),
    expirationTouched: false,
    notes: "",
  };
  const pick = optionId ?? (ingredient ? comparePacks(ingredient, suppliers)[0]?.option.id : undefined);
  return pick ? withPack(base, ingredient, suppliers, pick, 1) : base;
}

/** Record a delivery: pick the pack and supplier that arrived, how many, and the lot details. */
export function ReceiveIngredientForm({
  initial,
  onDone,
}: {
  initial: ReceiptForm;
  onDone: () => void;
}) {
  const { state, mutate } = useStore();
  const system = state.settings.unitSystem;
  const [form, setForm] = useState<ReceiptForm>(initial);
  const ingredient = state.ingredients.find((item) => item.id === form.ingredientId);
  const density = densityGPerMl(ingredient?.category) ?? 1;
  const choices = useMemo(() => (ingredient ? comparePacks(ingredient, state.suppliers) : []), [ingredient, state.suppliers]);
  const grams = displayToGrams(form.qty, form.unit, density);
  const lotCodeTaken = Boolean(form.lotCode.trim()) && state.ingredientLots.some((lot) => lot.ingredientId === form.ingredientId && lot.lotCode === form.lotCode.trim());

  function save() {
    if (!ingredient || !(grams > 0) || !form.lotCode.trim()) return;
    const lot: IngredientLot = {
      id: uid("lot"),
      ingredientId: ingredient.id,
      lotCode: form.lotCode.trim(),
      supplier: form.supplier.trim(),
      qtyRemainingG: grams,
      qtyOriginalG: grams,
      paidUsd: form.paid,
      unitCostPerG: unitCostFromPaid(form.paid, grams),
      purchaseDate: form.purchase,
      expirationDate: form.expiration,
      notes: form.notes,
    };
    mutate((current) => ({ ...current, ingredientLots: [lot, ...current.ingredientLots] }));
    onDone();
  }

  return (
    <form
      className="card stack"
      data-testid="receive-form"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <h3>Receive stock</h3>
      <div className="fields cols-2">
        <label className="field">
          <span>Ingredient</span>
          <select
            value={form.ingredientId}
            onChange={(event) => {
              const next = state.ingredients.find((item) => item.id === event.target.value);
              setForm({ ...blankReceiptForm(next, system, state.suppliers), lotCode: form.lotCode });
            }}
          >
            {state.ingredients.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Pack received</span>
          <select
            value={form.optionId}
            data-testid="receive-pack"
            onChange={(event) =>
              setForm(event.target.value ? withPack({ ...form, paidTouched: false }, ingredient, state.suppliers, event.target.value, form.packs) : { ...form, optionId: "" })
            }
          >
            {choices.map((choice) => (
              <option key={choice.option.id} value={choice.option.id}>
                {choice.supplierName} · {packPhrase(choice.option.sizeValue, choice.option.sizeUnit)}
                {choice.option.notes ? ` (${shortNote(choice.option.notes)})` : ""} · {money(choice.priceUSD)}
                {choice.best ? " · best value" : ""}
              </option>
            ))}
            <option value="">Other amount</option>
          </select>
        </label>
        {form.optionId ? (
          <label className="field">
            <span>How many packs</span>
            <input
              type="number"
              min={1}
              step={1}
              value={form.packs}
              data-testid="receive-packs"
              onChange={(event) => setForm(withPack(form, ingredient, state.suppliers, form.optionId, Number(event.target.value)))}
            />
          </label>
        ) : null}
        <label className="field">
          <span>Total received ({unitLabel(form.unit)})</span>
          <input
            type="number"
            min={0}
            step="0.01"
            value={form.qty}
            onChange={(event) => setForm({ ...form, qty: Number(event.target.value) || 0, optionId: "" })}
          />
        </label>
        <label className="field">
          <span>Unit</span>
          <select
            value={form.unit}
            onChange={(event) => {
              const unit = event.target.value as MeasureUnit;
              setForm({ ...form, unit, qty: Math.round(gramsToDisplay(grams, unit, density) * 1000) / 1000 });
            }}
          >
            {unitChoices(system, ingredient?.category, form.unit).map((unit) => (
              <option key={unit} value={unit}>
                {unitLabel(unit)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Amount paid (USD)</span>
          <input
            type="number"
            min={0}
            step="0.01"
            value={form.paid}
            onChange={(event) => setForm({ ...form, paid: Number(event.target.value) || 0, paidTouched: true })}
          />
          <small>{grams > 0 && form.paid > 0 ? `${unitPrice(form.paid / grams, system)} for this lot` : "List price is filled in; change it to what you actually paid."}</small>
        </label>
        <label className="field">
          <span>Supplier</span>
          <input list="receive-suppliers" value={form.supplier} onChange={(event) => setForm({ ...form, supplier: event.target.value })} />
          <datalist id="receive-suppliers">
            {state.suppliers.map((supplier) => (
              <option key={supplier.id} value={supplier.name} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>Supplier lot code</span>
          <input value={form.lotCode} onChange={(event) => setForm({ ...form, lotCode: event.target.value })} required />
          {lotCodeTaken ? <small className="hot">This lot code is already recorded for this ingredient.</small> : null}
        </label>
        <label className="field">
          <span>Purchased</span>
          <input
            type="date"
            value={form.purchase}
            onChange={(event) => {
              const purchase = event.target.value;
              setForm({ ...form, purchase, expiration: form.expirationTouched ? form.expiration : defaultExpiry(ingredient, purchase) });
            }}
          />
        </label>
        <label className="field">
          <span>Expires</span>
          <input type="date" value={form.expiration} onChange={(event) => setForm({ ...form, expiration: event.target.value, expirationTouched: true })} />
          <small>{ingredient?.shelfLifeMonths != null ? `Shelf life ${ingredient.shelfLifeMonths} months from purchase.` : "Shelf life unknown. Leave blank if the label has no date."}</small>
        </label>
      </div>
      <div className="cluster">
        <button className="btn primary" type="submit" disabled={!ingredient || !(grams > 0) || !form.lotCode.trim()}>
          Save lot{grams > 0 ? ` · ${formatMass(grams, system)}` : ""}
        </button>
        <button className="btn ghost" type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
