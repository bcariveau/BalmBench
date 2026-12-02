import { useMemo, useState } from "react";
import { consumableGrams, planReorder, type MaterialRecommendation, type PlannedBatch } from "../domain/reorder";
import { supplierAlternatives } from "../domain/stock";
import { Badge } from "../ui/bits";
import { PackTable, unitPrice } from "../ui/StockParts";
import { money } from "../domain/format";
import { formatMass, formatQuantity, gramsToDisplay, displayToGrams } from "../domain/units";
import { latestVersion } from "../domain/versions";
import { useStore } from "../state/Store";
import { packPhrase } from "../domain/catalog";
import type { Formula, Ingredient, Supplier, UnitSystem } from "../types";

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

export function ReorderView() {
  const { state } = useStore();
  const system = state.settings.unitSystem;
  const [horizon, setHorizon] = useState(3);
  const [rows, setRows] = useState<PlanRow[]>([]);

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
        plans,
        horizonMonths: horizon,
      }),
    [state, plans, horizon],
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
          {toBuy.map((material) => {
            const ingredient = state.ingredients.find((item) => item.id === material.ingredientId);
            if (!ingredient) return null;
            return (
              <MaterialCard
                key={material.ingredientId}
                material={material}
                ingredient={ingredient}
                suppliers={state.suppliers}
                system={system}
                horizon={horizon}
              />
            );
          })}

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
                      {packPhrase(line.sizeValue, line.sizeUnit)} × {line.qty}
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
  ingredient,
  suppliers,
  system,
  horizon,
}: {
  material: MaterialRecommendation;
  ingredient: Ingredient;
  suppliers: Supplier[];
  system: UnitSystem;
  horizon: number;
}) {
  const qty = (grams: number) => formatQuantity(grams, system, ingredient.category);
  const consumable = consumableGrams(material.plannedDemandG, ingredient.shelfLifeMonths, horizon);
  const alternatives = useMemo(
    () => supplierAlternatives(ingredient, suppliers, material.requiredG, consumable),
    [ingredient, suppliers, material.requiredG, consumable],
  );
  const chosenSuppliers = new Set(material.lines.map((line) => line.supplierId));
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
          <strong>{material.ingredientName}</strong>
          <span>
            {material.uncovered ? (
              <Badge tone="clay">No pack covers this</Badge>
            ) : (
              <>
                {material.lines.map((line) => `${packPhrase(line.sizeValue, line.sizeUnit)} × ${line.qty}`).join(" + ")} · <b>{money(material.priceUSD)}</b>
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
        {alternatives.length ? (
          <>
            <h4>Best option at each supplier</h4>
            <div className="pack-cmp">
              <div className="pack-cmp-row pack-cmp-head" aria-hidden="true">
                <span>Supplier</span>
                <span>Buy</span>
                <span>Product</span>
                <span>Unit price</span>
                <span>Alone, with shipping</span>
              </div>
              {alternatives.map((alt) => (
                <div key={alt.supplierId} className={chosenSuppliers.has(alt.supplierId) ? "pack-cmp-row best" : "pack-cmp-row"}>
                  <span className="pack-cmp-supplier">
                    <strong>{alt.supplierName}</strong>
                    <small className="muted">{alt.shippingNote}</small>
                  </span>
                  <span>{alt.solution.lines.map((line) => `${packPhrase(line.sizeValue, line.sizeUnit)} × ${line.qty}`).join(" + ")}</span>
                  <span>{money(alt.solution.priceUSD)}</span>
                  <span>
                    {unitPrice(alt.solution.costPerUsableG, system)}
                    {chosenSuppliers.has(alt.supplierId) ? (
                      <>
                        {" "}
                        <Badge tone="sage">In plan</Badge>
                      </>
                    ) : null}
                  </span>
                  <span>{alt.standaloneTotal == null ? "Shipping unknown" : money(alt.standaloneTotal)}</span>
                </div>
              ))}
            </div>
          </>
        ) : null}
        <details className="pack-fold">
          <summary>Every pack size ({ingredient.purchaseOptions.length})</summary>
          <PackTable ingredient={ingredient} suppliers={suppliers} system={system} />
        </details>
      </div>
    </details>
  );
}
