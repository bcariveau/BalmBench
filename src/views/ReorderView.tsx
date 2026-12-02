import { useMemo, useState } from "react";
import { planReorder, type PlannedBatch } from "../domain/reorder";
import { money } from "../domain/format";
import { formatQuantity, gramsToDisplay, displayToGrams } from "../domain/units";
import { latestVersion } from "../domain/versions";
import { useStore } from "../state/Store";
import { packPhrase } from "../domain/catalog";
import type { Formula } from "../types";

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

  function addRow() {
    const formula = state.formulas[0];
    if (!formula) return;
    setRows((current) => [...current, rowFromFormula(formula, system === "imperial" ? "oz" : "g", state.containers[0]?.id ?? "")]);
  }

  return (
    <section className="stack" data-testid="reorder-planner">
      <div className="page-head">
        <h1>Reorder</h1>
        <p className="lede">Cover planned batches and minimum stock with the cheapest usable packs, then group the order by supplier.</p>
      </div>
      <div className="card stack">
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
        {rows.length === 0 ? <p className="empty">Add a batch to see what to buy.</p> : null}
        {rows.length > 0 ? (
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
            <p className="muted">
              {result.savings >= 0
                ? `Saves ${money(result.savings)} versus buying the smallest packs that cover each need.`
                : `Costs ${money(Math.abs(result.savings))} more than the smallest packs, at a lower cost per usable gram.`}
            </p>
            {result.suggestions.map((suggestion) => (
              <p key={suggestion.message} className="banner">
                {suggestion.message}
              </p>
            ))}
            {result.orders.length === 0 ? <p className="empty">On-hand stock covers this plan.</p> : null}
            {result.orders.map((order) => (
              <article key={order.supplierId} className="card stack" data-testid="supplier-order">
                <div className="split">
                  <h2>{order.supplierName}</h2>
                  <strong>{money(order.total)}</strong>
                </div>
                <div>
                  {order.lines.map((line) => {
                    const material = result.materials.find((item) => item.ingredientId === line.ingredientId);
                    return (
                      <div key={`${line.ingredientId}-${line.optionId}`} className="order-line">
                        <span className="row-name">{line.ingredientName}</span>
                        <span>
                          {packPhrase(line.sizeValue, line.sizeUnit)} × {line.qty}
                        </span>
                        <span className="muted">
                          {money(line.lineTotal)}
                          {material ? ` · need ${formatQuantity(material.requiredG, system, state.ingredients.find((item) => item.id === line.ingredientId)?.category)}` : ""}
                          {line.url ? (
                            <>
                              {" · "}
                              <a href={line.url} target="_blank" rel="noopener noreferrer">
                                Link
                              </a>
                            </>
                          ) : null}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <p className="muted">
                  Subtotal {money(order.subtotal)} · {shippingText(order)}
                  {order.handling > 0 ? ` · Handling ${money(order.handling)}` : ""} · Total {money(order.total)}
                  {order.shippingUnknown ? " excl. unknown shipping" : ""}
                </p>
                {[...new Set(order.lines.map((line) => line.ingredientId))].flatMap((ingredientId) => {
                  const material = result.materials.find((item) => item.ingredientId === ingredientId);
                  if (!material?.warnings.length) return [];
                  return material.warnings.map((warning) => (
                    <p key={`${ingredientId}-${warning}`} className="banner">
                      {material.ingredientName}: {warning}
                    </p>
                  ));
                })}
              </article>
            ))}
            {result.materials
              .filter((material) => material.uncovered)
              .map((material) => (
                <p key={material.ingredientId} className="banner danger">
                  {material.ingredientName}: {material.warnings[0]}
                </p>
              ))}
          </div>
        ) : null}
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
