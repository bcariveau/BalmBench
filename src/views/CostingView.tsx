import { useMemo, useState } from "react";
import { buildBatchPlan } from "../domain/batch";
import { effectiveCostPerG, effectiveUnitCost } from "../domain/catalog";
import { fefoBatchCost, marginFromPrice, priceFromMargin } from "../domain/cogs";
import { money, round } from "../domain/format";
import { displayToGrams, formatMass, gramsToDisplay } from "../domain/units";
import { latestVersion } from "../domain/versions";
import { useStore } from "../state/Store";
import { NamePicker } from "../ui/bits";
import type { Container, FormulaVersion } from "../types";

interface SizeSlot {
  id: string;
  amount: number;
}

export function CostingView() {
  const { state } = useStore();
  const system = state.settings.unitSystem;
  const entryUnit = system === "imperial" ? "oz" : "g";
  const recipes = state.formulas
    .map((formula) => ({ formula, version: latestVersion(formula) }))
    .filter((item): item is { formula: (typeof state.formulas)[number]; version: NonNullable<ReturnType<typeof latestVersion>> } => Boolean(item.version));
  const [formulaId, setFormulaId] = useState(recipes[0]?.formula.id ?? "");
  const selected = recipes.find((item) => item.formula.id === formulaId) ?? recipes[0];
  const [containerId, setContainerId] = useState(selected?.version.defaultContainerId ?? state.containers[0]?.id ?? "");
  const [mode, setMode] = useState<"weight" | "count">(selected?.formula.preferredBatch.mode ?? "count");
  const [slots, setSlots] = useState<SizeSlot[]>([
    { id: "a", amount: 12 },
    { id: "b", amount: 24 },
    { id: "c", amount: 48 },
  ]);
  const [active, setActive] = useState("b");
  const [pricing, setPricing] = useState<"margin" | "price">("margin");
  const [retailMargin, setRetailMargin] = useState(60);
  const [wholesaleMargin, setWholesaleMargin] = useState(40);
  const [retailPrice, setRetailPrice] = useState(8);
  const [wholesalePrice, setWholesalePrice] = useState(4);

  const container = state.containers.find((item) => item.id === containerId) ?? state.containers[0];
  const compared = useMemo(() => {
    if (!selected) return [];
    return slots.map((slot) => costSlot(selected.version, selected.formula.id, state, container, mode, slot, entryUnit));
  }, [container, entryUnit, mode, selected, slots, state]);

  if (!selected) {
    return (
      <section className="page-head">
        <h1>Costing</h1>
        <p className="lede">Save a formula to estimate a price.</p>
      </section>
    );
  }

  const focus = compared.find((item) => item.id === active) ?? compared[1] ?? compared[0];
  const retail = pricing === "margin" ? priceFromMargin(focus?.unit ?? 0, retailMargin) : retailPrice;
  const wholesale = pricing === "margin" ? priceFromMargin(focus?.unit ?? 0, wholesaleMargin) : wholesalePrice;

  return (
    <section>
      <div className="page-head">
        <h1>Costing</h1>
        <p className="lede">Batch cost from the lots that would be used first, compared across sizes.</p>
      </div>
      <article className="card stack">
        <NamePicker
          label="Formula"
          value={selected.formula.id}
          onChange={(id) => {
            setFormulaId(id);
            const next = recipes.find((item) => item.formula.id === id);
            if (next?.version.defaultContainerId) setContainerId(next.version.defaultContainerId);
          }}
          options={recipes.map((item) => ({ id: item.formula.id, label: item.version.name }))}
        />
        <NamePicker
          label="Container"
          value={container?.id ?? ""}
          onChange={setContainerId}
          options={state.containers.map((item) => ({ id: item.id, label: `${item.name} · ${item.sizeLabel}` }))}
        />
        <div className="segment">
          <button
            type="button"
            className="btn"
            aria-pressed={mode === "count"}
            onClick={() => {
              setMode("count");
              setSlots([
                { id: "a", amount: 12 },
                { id: "b", amount: 24 },
                { id: "c", amount: 48 },
              ]);
              setActive("b");
            }}
          >
            Container count
          </button>
          <button
            type="button"
            className="btn"
            aria-pressed={mode === "weight"}
            onClick={() => {
              setMode("weight");
              const base = gramsToDisplay(selected.version.batchSizeDefaultG || 100, entryUnit);
              setSlots([
                { id: "a", amount: round(base / 2, 2) },
                { id: "b", amount: round(base, 2) },
                { id: "c", amount: round(base * 2, 2) },
              ]);
              setActive("b");
            }}
          >
            Total weight
          </button>
        </div>
      </article>
      <div className="compare-grid" data-testid="cost-compare">
        {compared.map((item) => (
          <article key={item.id} className="card stack">
            <label className="field">
              <span>{mode === "count" ? "Containers" : `Batch (${entryUnit})`}</span>
              <input
                type="number"
                min={0}
                step={mode === "count" ? 1 : 0.1}
                value={slots.find((slot) => slot.id === item.id)?.amount ?? 0}
                onChange={(event) => {
                  const amount = Number(event.target.value) || 0;
                  setSlots((current) => current.map((slot) => (slot.id === item.id ? { ...slot, amount } : slot)));
                }}
              />
            </label>
            <div className="kpi">
              <span className="muted">Batch COGS</span>
              <b>{money(item.batch)}</b>
            </div>
            <div className="kpi">
              <span className="muted">Per unit</span>
              <b>{money(item.unit)}</b>
            </div>
            <p className="muted">
              {item.title}
              {item.short ? " · short stock priced at the current bulk pack" : " · oldest lots first"}
            </p>
            <button type="button" className="btn" aria-pressed={focus?.id === item.id} onClick={() => setActive(item.id)}>
              Price this size
            </button>
          </article>
        ))}
      </div>
      {focus ? (
        <div className="grid-2">
          <article className="card stack">
            <h3>{focus.title}</h3>
            <div className="segment">
              <button type="button" className="btn" aria-pressed={pricing === "margin"} onClick={() => setPricing("margin")}>
                Set margin
              </button>
              <button type="button" className="btn" aria-pressed={pricing === "price"} onClick={() => setPricing("price")}>
                Set price
              </button>
            </div>
            <div className="fields cols-2">
              {pricing === "margin" ? (
                <>
                  <NumberField label="Retail margin %" value={retailMargin} onChange={setRetailMargin} />
                  <NumberField label="Wholesale margin %" value={wholesaleMargin} onChange={setWholesaleMargin} />
                </>
              ) : (
                <>
                  <NumberField label="Retail price" value={retailPrice} onChange={setRetailPrice} />
                  <NumberField label="Wholesale price" value={wholesalePrice} onChange={setWholesalePrice} />
                </>
              )}
            </div>
            <p className="muted">
              Lots {money(focus.fromLots)}
              {focus.fromBulk ? ` · bulk top-up ${money(focus.fromBulk)}` : ""} · {focus.units} units · {formatMass(focus.batchG, system)}
            </p>
          </article>
          <div className="stack">
            <PriceCard title="Retail" price={retail} margin={pricing === "price" ? marginFromPrice(focus.unit, retail) : retailMargin} unitCost={focus.unit} units={focus.units} />
            <PriceCard
              title="Wholesale"
              price={wholesale}
              margin={pricing === "price" ? marginFromPrice(focus.unit, wholesale) : wholesaleMargin}
              unitCost={focus.unit}
              units={focus.units}
            />
          </div>
        </div>
      ) : null}
      {state.batches.length ? (
        <article className="card stack">
          <h3>Finished batches</h3>
          <div className="inv-list">
            {state.batches.slice(0, 8).map((batch) => (
              <div key={batch.id} className="inv-row" role="group">
                <span className="inv-name">
                  {batch.lotCode} · {batch.versionSnapshot.name}
                </span>
                <span className="inv-qty">{money(batch.unitCogs)}</span>
                <span className="inv-meta">{money(batch.batchCogs)} batch</span>
              </div>
            ))}
          </div>
        </article>
      ) : null}
    </section>
  );
}

function costSlot(
  version: FormulaVersion,
  formulaId: string,
  state: ReturnType<typeof useStore>["state"],
  container: Container | undefined,
  mode: "weight" | "count",
  slot: SizeSlot,
  entryUnit: "g" | "oz",
) {
  const weightG = mode === "weight" ? displayToGrams(slot.amount, entryUnit) : 0;
  const plan = buildBatchPlan({
    formulaId,
    version,
    ingredients: state.ingredients,
    containers: state.containers,
    ingredientLots: state.ingredientLots,
    containerLots: state.containerLots,
    containerId: container?.id ?? "",
    scale: {
      mode,
      weightValue: weightG,
      weightUnit: "g",
      containerCount: mode === "count" ? slot.amount : 0,
      fillG: container?.approxFillG ?? 0,
      overagePct: mode === "count" ? 5 : 0,
    },
    lotCode: "estimate",
    madeDate: "2026-11-24",
    notes: "",
    rdOverride: false,
  });
  const cost = fefoBatchCost({
    lines: plan.lines.map((line) => ({
      deductions: line.deductions.map((row) => ({ grams: row.grams, unitCostPerG: row.unitCostPerG })),
      shortG: line.shortG,
      bulkPerG: effectiveCostPerG(state.ingredients.find((item) => item.id === line.ingredientId) ?? { bulk: emptyBulk() }) ?? 0,
    })),
    containerDeductions: plan.containerDeductions.map((row) => ({ units: row.units, unitCostUsd: row.unitCostUsd })),
    containerShort: plan.containerShort,
    containerBulk: container ? effectiveUnitCost(container) ?? 0 : 0,
    units: plan.units,
  });
  const title =
    mode === "count"
      ? `${plan.units} × ${container?.sizeLabel || "units"}`
      : formatMass(plan.batchG, entryUnit === "oz" ? "imperial" : "metric");
  return { id: slot.id, title, ...cost, units: plan.units, batchG: plan.batchG };
}

function emptyBulk() {
  return { supplier: "", packLabel: "", packSizeG: 0, packQty: 0, priceUsd: 0, url: "", checkedDate: "", entryAmount: 0, entryUnit: "g" as const };
}

function PriceCard({ title, price, margin, unitCost, units }: { title: string; price: number; margin: number; unitCost: number; units: number }) {
  const profit = price - unitCost;
  return (
    <article className="card stack">
      <h3>{title}</h3>
      <div className="grid-3">
        <Kpi label="Price" value={money(price)} />
        <Kpi label="Gross margin" value={`${round(margin, 1)}%`} />
        <Kpi label="Profit / unit" value={money(profit)} />
      </div>
      <p>Profit / batch {money(profit * units)}</p>
    </article>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="kpi">
      <span className="muted">{label}</span>
      <b>{value}</b>
    </div>
  );
}

function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type="number" step="0.1" value={value} onChange={(event) => onChange(Number(event.target.value) || 0)} />
    </label>
  );
}
