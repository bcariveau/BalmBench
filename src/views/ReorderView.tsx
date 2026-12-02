import { useEffect, useMemo, useState } from "react";
import {
  consumableGrams,
  packLabel,
  planReorder,
  type MaterialRecommendation,
  type PackOverrideLine,
  type PackOverrides,
  type PlannedBatch,
} from "../domain/reorder";
import { offersForMaterial, shippingNote, supplierAlternatives } from "../domain/stock";
import { Badge } from "../ui/bits";
import { CatalogUpdateBanner } from "../ui/SourcingImport";
import { unitPrice } from "../ui/StockParts";
import { money } from "../domain/format";
import { formatMass, formatQuantity, gramsToDisplay, displayToGrams } from "../domain/units";
import { latestVersion } from "../domain/versions";
import { useStore } from "../state/Store";
import type { AppState, Formula, UnitSystem } from "../types";

interface PlanRow {
  key: string;
  formulaId: string;
  mode: "weight" | "count";
  weight: number;
  weightUnit: "g" | "oz";
  containerId: string;
  containerCount: number;
  count: number;
  overagePct: number;
}

const DRAFT_KEY = "balmbench.reorderDraft";

interface ReorderDraft {
  horizon: number;
  rows: PlanRow[];
  overrides: PackOverrides;
}

/** The plan is a per-device scratch pad: kept in this browser so it survives switching tabs, never synced. */
function loadDraft(): ReorderDraft {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ReorderDraft>;
      return {
        horizon: Number(parsed.horizon) > 0 ? Number(parsed.horizon) : 3,
        rows: Array.isArray(parsed.rows) ? parsed.rows : [],
        overrides: parsed.overrides && typeof parsed.overrides === "object" ? parsed.overrides : {},
      };
    }
  } catch {
    /* Private window or blocked storage: start empty. */
  }
  return { horizon: 3, rows: [], overrides: {} };
}

export function ReorderView() {
  const { state } = useStore();
  const system = state.settings.unitSystem;
  const [draft] = useState(loadDraft);
  const [horizon, setHorizon] = useState(draft.horizon);
  const [rows, setRows] = useState<PlanRow[]>(draft.rows);
  const [overrides, setOverrides] = useState<PackOverrides>(draft.overrides);
  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ horizon, rows, overrides }));
    } catch {
      /* Not saved; the plan still works for this visit. */
    }
  }, [horizon, rows, overrides]);

  function setOverride(key: string, lines: PackOverrideLine[] | null) {
    setOverrides((current) => {
      const next = { ...current };
      if (lines && lines.length) next[key] = lines;
      else delete next[key];
      return next;
    });
  }

  const plans = useMemo<PlannedBatch[]>(
    () =>
      rows.map((row) => ({
        formulaId: row.formulaId,
        mode: row.mode,
        weightG: row.mode === "weight" ? displayToGrams(row.weight, row.weightUnit) : 0,
        containerId: row.containerId || null,
        containerCount: row.containerCount,
        overagePct: row.overagePct,
        count: row.count,
      })),
    [rows],
  );
  const result = useMemo(
    () =>
      planReorder({
        ingredients: state.ingredients,
        suppliers: state.suppliers,
        formulas: state.formulas,
        containers: state.containers,
        ingredientLots: state.ingredientLots,
        containerLots: state.containerLots,
        plans,
        horizonMonths: horizon,
        overrides,
      }),
    [state, plans, horizon, overrides],
  );

  const toBuy = result.materials.filter((material) => material.requiredG > 0.0005);

  function addRow() {
    const formula = state.formulas[0];
    if (!formula) return;
    setRows((current) => [...current, rowFromFormula(formula, system === "imperial" ? "oz" : "g", state.containers[0]?.id ?? "")]);
  }

  return (
    <section className="stack" data-testid="reorder-planner">
      <div className="page-head">
        <h1>Reorder</h1>
        <p className="lede">
          What to buy to get every material back above its minimum stock, plus anything your planned batches need. Each material shows every supplier's
          best option so you can compare.
        </p>
      </div>
      <CatalogUpdateBanner />
      <div className="card stack">
        <h2>Planned batches (optional)</h2>
        <label className="field">
          <span>Use this plan over (months)</span>
          <input
            type="number"
            min={1}
            step={1}
            value={horizon}
            data-testid="reorder-horizon"
            onChange={(event) => setHorizon(Math.max(1, Number(event.target.value) || 1))}
          />
        </label>
        {rows.map((row, index) => (
          <div key={row.key} className="pack-row" data-testid="plan-row">
            <div className="pack-grid">
              <label className="field span-2">
                <span>Recipe</span>
                <select
                  value={row.formulaId}
                  data-testid={index === 0 ? "reorder-formula" : undefined}
                  onChange={(event) => updateRow(setRows, row.key, { formulaId: event.target.value })}
                >
                  {state.formulas.map((formula) => (
                    <option key={formula.id} value={formula.id}>
                      {latestVersion(formula)?.name || formula.id}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Size by</span>
                <select value={row.mode} onChange={(event) => updateRow(setRows, row.key, { mode: event.target.value === "count" ? "count" : "weight" })}>
                  <option value="weight">Batch weight</option>
                  <option value="count">Container count</option>
                </select>
              </label>
              {row.mode === "weight" ? (
                <>
                  <label className="field">
                    <span>Batch weight</span>
                    <input
                      type="number"
                      min={0}
                      step="0.1"
                      value={row.weight}
                      onChange={(event) => updateRow(setRows, row.key, { weight: Number(event.target.value) || 0 })}
                    />
                  </label>
                  <label className="field">
                    <span>Unit</span>
                    <select
                      value={row.weightUnit}
                      onChange={(event) => updateRow(setRows, row.key, { weightUnit: event.target.value === "oz" ? "oz" : "g" })}
                    >
                      <option value="g">g</option>
                      <option value="oz">oz</option>
                    </select>
                  </label>
                </>
              ) : (
                <>
                  <label className="field span-2">
                    <span>Container</span>
                    <select value={row.containerId} onChange={(event) => updateRow(setRows, row.key, { containerId: event.target.value })}>
                      {state.containers.map((container) => (
                        <option key={container.id} value={container.id}>
                          {container.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>Containers</span>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={row.containerCount}
                      onChange={(event) => updateRow(setRows, row.key, { containerCount: Math.max(0, Math.floor(Number(event.target.value) || 0)) })}
                    />
                  </label>
                </>
              )}
              <label className="field">
                <span>Batches</span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={row.count}
                  data-testid={index === 0 ? "reorder-count" : undefined}
                  onChange={(event) => updateRow(setRows, row.key, { count: Math.max(1, Math.floor(Number(event.target.value) || 1)) })}
                />
              </label>
              <label className="field">
                <span>Overage %</span>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={row.overagePct}
                  onChange={(event) => updateRow(setRows, row.key, { overagePct: Math.max(0, Number(event.target.value) || 0) })}
                />
              </label>
            </div>
            <button className="btn ghost" type="button" onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}>
              Remove
            </button>
          </div>
        ))}
        <button className="btn primary" type="button" data-testid="reorder-add" onClick={addRow} disabled={!state.formulas.length}>
          Add batch
        </button>
      </div>

      <div data-testid="reorder-results">
        <div className="stack">
          <div className="kpi-row">
            <div className="card kpi">
              <span className="muted">Grand total</span>
              <b data-testid="grand-total">{money(result.grandTotal)}</b>
              {result.shippingUnknown ? <span className="muted">excl. unknown shipping</span> : null}
            </div>
            <div className="card kpi">
              <span className="muted">Shipping</span>
              <b>
                {result.shippingUnknown
                  ? result.shippingTotal > 0
                    ? `${money(result.shippingTotal)} + unknown`
                    : "Unknown"
                  : money(result.shippingTotal)}
              </b>
            </div>
            <div className="card kpi">
              <span className="muted">Vs smallest packs</span>
              <b>{money(result.savings)}</b>
            </div>
          </div>
          {toBuy.length ? (
            <p className="muted">
              {result.savings >= 0
                ? `Saves ${money(result.savings)} versus buying the smallest packs that cover each need.`
                : `Costs ${money(Math.abs(result.savings))} more than the smallest packs, at a lower cost per usable unit.`}
            </p>
          ) : null}
          {result.suggestions.map((suggestion) => (
            <p key={suggestion.message} className="banner">
              {suggestion.message}
            </p>
          ))}

          <h2>What to buy</h2>
          {toBuy.length === 0 ? (
            <p className="empty">
              {rows.length ? "On-hand stock covers this plan and every minimum." : "Every material is at or above its minimum stock. Add planned batches to see what they need."}
            </p>
          ) : null}
          {Object.keys(overrides).length ? (
            <div className="split">
              <span className="muted">{Object.keys(overrides).length} material(s) use packs you picked.</span>
              <button className="btn ghost" type="button" onClick={() => setOverrides({})}>
                Reset all to best value
              </button>
            </div>
          ) : null}
          {toBuy.map((material) => (
            <MaterialCard
              key={material.ingredientId}
              material={material}
              state={state}
              system={system}
              horizon={horizon}
              override={overrides[material.ingredientId] ?? null}
              onOverride={(lines) => setOverride(material.ingredientId, lines)}
            />
          ))}

          {result.orders.length ? <h2>Orders by supplier</h2> : null}
          {result.orders.map((order) => (
            <article key={order.supplierId} className="card stack" data-testid="supplier-order">
              <div className="split">
                <h3>{order.supplierName}</h3>
                <strong>{money(order.total)}</strong>
              </div>
              <div>
                {order.lines.map((line) => (
                  <div key={`${line.ingredientId}-${line.optionId}`} className="order-line">
                    <span className="row-name">{line.ingredientName}</span>
                    <span>
                      {packLabel(line)} × {line.qty}
                    </span>
                    <span className="muted">
                      {money(line.lineTotal)}
                      {line.url ? (
                        <>
                          {" · "}
                          <a href={line.url} target="_blank" rel="noopener noreferrer">
                            Shop
                          </a>
                        </>
                      ) : null}
                    </span>
                  </div>
                ))}
              </div>
              <p className="muted">
                Subtotal {money(order.subtotal)} · {shippingText(order)}
                {order.handling > 0 ? ` · Handling ${money(order.handling)}` : ""} · Total {money(order.total)}
                {order.shippingUnknown ? " excl. unknown shipping" : ""}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function rowFromFormula(formula: Formula, weightUnit: "g" | "oz", fallbackContainerId: string): PlanRow {
  const version = latestVersion(formula);
  const preferred = formula.preferredBatch;
  const weightG = preferred?.weightG || version?.batchSizeDefaultG || 100;
  return {
    key: `${formula.id}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    formulaId: formula.id,
    mode: preferred?.mode ?? "weight",
    weight: Math.round(gramsToDisplay(weightG, weightUnit) * 1000) / 1000,
    weightUnit,
    containerId: preferred?.containerId || version?.defaultContainerId || fallbackContainerId,
    containerCount: preferred?.containerCount || 12,
    count: 1,
    overagePct: preferred?.overagePct ?? 0,
  };
}

function shippingText(order: { shipping: number | null; shippingEstimated: boolean; shippingUnknown: boolean }): string {
  if (order.shippingUnknown) return "Shipping: unknown, add estimate";
  if (order.shippingEstimated) return `Shipping est. ${money(order.shipping ?? 0)}`;
  return `Shipping ${money(order.shipping ?? 0)}`;
}

function updateRow(setRows: (fn: (rows: PlanRow[]) => PlanRow[]) => void, key: string, patch: Partial<PlanRow>) {
  setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
}

function MaterialCard({
  material,
  state,
  system,
  horizon,
  override,
  onOverride,
}: {
  material: MaterialRecommendation;
  state: AppState;
  system: UnitSystem;
  horizon: number;
  override: PackOverrideLine[] | null;
  onOverride: (lines: PackOverrideLine[] | null) => void;
}) {
  const isContainer = material.kind === "container";
  const ingredient = isContainer ? undefined : state.ingredients.find((item) => item.id === material.itemId);
  const qty = (amount: number) => (isContainer ? `${Math.ceil(amount - 1e-9)} units` : formatQuantity(amount, system, ingredient?.category));
  const consumable = isContainer ? null : consumableGrams(material.plannedDemandG, ingredient?.shelfLifeMonths ?? null, horizon);
  const offers = useMemo(() => offersForMaterial(material, state.ingredients, state.containers), [material, state.ingredients, state.containers]);
  const alternatives = useMemo(
    () => supplierAlternatives(offers, state.suppliers, material.requiredG, consumable),
    [offers, state.suppliers, material.requiredG, consumable],
  );
  const supplierName = (id: string) => state.suppliers.find((item) => item.id === id)?.name ?? (id || "Unknown supplier");
  const unitCost = (price: number, amount: number) => (amount > 0 ? (isContainer ? `${money(price / amount, 3)} each` : unitPrice(price / amount, system)) : "—");
  const chosenQty = new Map(material.lines.map((line) => [line.optionId, line.qty]));
  const autoLine = new Set((override ?? []).filter((line) => line.qty == null).map((line) => line.optionId));
  const sortedOffers = [...offers].sort((a, b) => a.priceUSD / a.grams - b.priceUSD / b.grams);
  const [showAll, setShowAll] = useState(false);
  const SHORT_LIST = 6;
  const visibleOffers = showAll ? sortedOffers : sortedOffers.filter((offer, index) => index < SHORT_LIST || (chosenQty.get(offer.id) ?? 0) > 0);
  const chosenSuppliers = new Set(material.lines.map((line) => line.supplierId));

  /** Start from what is in the plan now, so editing one pack keeps the others as they are. */
  function currentLines(): PackOverrideLine[] {
    if (override) return override.map((line) => ({ ...line }));
    return material.lines.map((line) => ({ optionId: line.optionId, qty: line.qty }));
  }

  function setQty(optionId: string, value: number | null) {
    const lines = currentLines().filter((line) => line.optionId !== optionId);
    if (value == null || value > 0) lines.push({ optionId, qty: value });
    onOverride(lines.length ? lines : null);
  }

  const why = [
    material.plannedDemandG > 0.0005 ? `batches need ${qty(material.plannedDemandG)}` : "",
    material.minStockG > 0 ? `keep ${qty(material.minStockG)} on hand` : "",
    `have ${qty(material.onHandG)}`,
    material.expiredG > 0.0005 ? `${formatMass(material.expiredG, system)} expired not counted` : "",
  ].filter(Boolean);

  return (
    <details className="card material-card" data-testid="material-card">
      <summary>
        <span className="material-head">
          <strong>
            {material.ingredientName} {isContainer ? <Badge tone="blue">Container</Badge> : null}{" "}
            {material.overridden ? <Badge tone="amber">Your pick</Badge> : null}
          </strong>
          <span>
            {material.uncovered ? (
              <Badge tone="clay">No pack covers this</Badge>
            ) : (
              <>
                {material.lines.map((line) => `${packLabel(line)} × ${line.qty}`).join(" + ")} · <b>{money(material.priceUSD)}</b>
              </>
            )}
          </span>
        </span>
        <small className="muted">
          Buy at least {qty(material.requiredG)}: {why.join(", ")}.
        </small>
      </summary>
      <div className="stack">
        {material.warnings
          .filter(() => !material.uncovered)
          .map((warning) => (
            <p key={warning} className="banner">
              {warning}
            </p>
          ))}

        <div className="split">
          <h4>Choose packs</h4>
          {material.overridden ? (
            <button className="btn ghost" type="button" onClick={() => onOverride(null)} data-testid="reset-pick">
              Reset to best value
              {material.auto?.lines.length ? ` (${material.auto.lines.map((line) => `${packLabel(line)} × ${line.qty}`).join(" + ")}, ${money(material.auto.priceUSD)})` : ""}
            </button>
          ) : (
            <span className="muted">Best value is picked for you. Change any amount, or tap “Only this size”.</span>
          )}
        </div>
        <div className="pack-cmp" data-testid="pack-picker">
          <div className="pack-cmp-row pack-cmp-head" aria-hidden="true">
            <span>Supplier</span>
            <span>Pack</span>
            <span>Price</span>
            <span>Unit price</span>
            <span>Buy</span>
          </div>
          {visibleOffers.map((offer) => {
            const inPlan = chosenQty.get(offer.id) ?? 0;
            return (
              <div key={offer.id} className={inPlan > 0 ? "pack-cmp-row best" : "pack-cmp-row"} data-testid="pack-pick-row">
                <span className="pack-cmp-supplier">
                  <strong>{supplierName(offer.supplierId)}</strong>
                  <small className="muted">{shippingNote(state.suppliers.find((item) => item.id === offer.supplierId))}</small>
                </span>
                <span>
                  {packLabel(offer)}
                  {offer.url ? (
                    <>
                      {" "}
                      <a href={offer.url} target="_blank" rel="noopener noreferrer">
                        Shop
                      </a>
                    </>
                  ) : null}
                </span>
                <span>{money(offer.priceUSD)}</span>
                <span>{unitCost(offer.priceUSD, offer.grams)}</span>
                <span className="cluster pack-qty">
                  <input
                    type="number"
                    min={0}
                    step={1}
                    aria-label={`How many ${packLabel(offer)} from ${supplierName(offer.supplierId)}`}
                    value={inPlan}
                    onChange={(event) => setQty(offer.id, Math.max(0, Math.floor(Number(event.target.value) || 0)))}
                  />
                  {autoLine.has(offer.id) ? <small className="muted">auto</small> : null}
                  <button className="btn ghost" type="button" onClick={() => onOverride([{ optionId: offer.id, qty: null }])}>
                    Only this size
                  </button>
                </span>
              </div>
            );
          })}
        </div>
        {sortedOffers.length > visibleOffers.length || showAll ? (
          <button className="btn ghost" type="button" onClick={() => setShowAll((value) => !value)}>
            {showAll ? "Show the cheapest sizes only" : `Show all ${sortedOffers.length} sizes`}
          </button>
        ) : null}
        <p className="muted">
          “Only this size” buys just enough of that pack and grows or shrinks with your planned batches. A number you type stays fixed.
        </p>

        {alternatives.length > 1 ? (
          <>
            <h4>Best option at each supplier</h4>
            <div className="pack-cmp">
              <div className="pack-cmp-row pack-cmp-head" aria-hidden="true">
                <span>Supplier</span>
                <span>Buy</span>
                <span>Product</span>
                <span>Alone, with shipping</span>
                <span />
              </div>
              {alternatives.map((alt) => (
                <div key={alt.supplierId} className={chosenSuppliers.has(alt.supplierId) ? "pack-cmp-row best" : "pack-cmp-row"}>
                  <span className="pack-cmp-supplier">
                    <strong>{alt.supplierName}</strong>
                    <small className="muted">{alt.shippingNote}</small>
                  </span>
                  <span>{alt.solution.lines.map((line) => `${packLabel(line)} × ${line.qty}`).join(" + ")}</span>
                  <span>
                    {money(alt.solution.priceUSD)} <small className="muted">{unitCost(alt.solution.priceUSD, alt.solution.usableG)}</small>
                  </span>
                  <span>{alt.standaloneTotal == null ? "Shipping unknown" : money(alt.standaloneTotal)}</span>
                  <span>
                    <button
                      className="btn ghost"
                      type="button"
                      onClick={() =>
                        onOverride(
                          alt.solution.lines.length === 1
                            ? [{ optionId: alt.solution.lines[0].optionId, qty: null }]
                            : alt.solution.lines.map((line) => ({ optionId: line.optionId, qty: line.qty })),
                        )
                      }
                    >
                      Use this
                    </button>
                  </span>
                </div>
              ))}
            </div>
          </>
        ) : null}
      </div>
    </details>
  );
}
