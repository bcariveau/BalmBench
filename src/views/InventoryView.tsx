import { useMemo, useState } from "react";
import {
  effectiveCostPerG,
  effectiveUnitCost,
  packPhrase,
  primaryOption,
  unitCostFromPaid,
} from "../domain/catalog";
import { categoryLabel, daysUntil, formatDay, money, todayISO, uid } from "../domain/format";
import { UNKNOWN_SUPPLIER_ID, unknownSupplier } from "../domain/suppliers";
import {
  defaultEntryUnit,
  densityGPerMl,
  displayToGrams,
  formatBench,
  formatLength,
  formatMass,
  formatQuantity,
  gramsToDisplay,
  inchesToLength,
  lengthToInches,
  lengthUnit,
  unitLabel,
  unitsFor,
} from "../domain/units";
import { useStore } from "../state/Store";
import { isExpiredOn } from "../domain/batch";
import { compareContainerPacks, comparePacks, containerStockStatus, stockStatus } from "../domain/stock";
import { Badge } from "../ui/bits";
import { LabelDialog } from "../ui/LabelDialog";
import { blankReceiptForm, ContainerPackTable, PackTable, ReceiveIngredientForm, StockBadges, unitPrice } from "../ui/StockParts";
import { CatalogUpdateBanner, LoadBundledCatalogButton, SourcingImportButton } from "../ui/SourcingImport";
import { SuppliersDialog } from "../ui/SuppliersDialog";
import type { InventorySegment } from "../ui/router";
import { navigate } from "../ui/router";
import type { BulkPrice, CompletedBatch, Container, ContainerDimensions, ContainerPurchaseOption, Ingredient, MeasureUnit, Phase, PurchaseOption, Supplier } from "../types";

const CATEGORIES = ["wax", "butter", "carrier_oil", "emulsifier", "preservative", "water", "antioxidant", "essential_oil", "hydrosol", "additive"];

export function InventoryView({ segment }: { segment: InventorySegment }) {
  const segments: { id: InventorySegment; label: string }[] = [
    { id: "raw", label: "Raw" },
    { id: "containers", label: "Containers" },
    { id: "finished", label: "Finished" },
    { id: "catalog", label: "Catalog" },
  ];
  return (
    <section>
      <div className="page-head">
        <div className="split">
          <h1>Inventory</h1>
          <a className="btn" href="#/reorder">
            Reorder
          </a>
        </div>
        <p className="lede">On-hand stock, what it cost, and the next lot to expire.</p>
      </div>
      <CatalogUpdateBanner />
      <div className="segment inventory-tabs" role="tablist">
        {segments.map((item) => (
          <button key={item.id} type="button" className="btn" aria-pressed={segment === item.id} onClick={() => navigate(`/inventory/${item.id}`)}>
            {item.label}
          </button>
        ))}
      </div>
      {segment === "raw" ? <RawMaterials /> : null}
      {segment === "containers" ? <ContainerStock /> : null}
      {segment === "finished" ? <FinishedGoods /> : null}
      {segment === "catalog" ? <Catalog /> : null}
    </section>
  );
}

function RawMaterials() {
  const { state, mutate } = useStore();
  const system = state.settings.unitSystem;
  const [openId, setOpenId] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReturnType<typeof blankReceiptForm> | null>(null);
  const [filter, setFilter] = useState<"all" | "attention">("all");
  const [query, setQuery] = useState("");
  const today = todayISO();
  const rows = useMemo(
    () =>
      state.ingredients.map((item) => ({
        item,
        status: stockStatus(item, state.ingredientLots, today),
        best: comparePacks(item, state.suppliers)[0] ?? null,
      })),
    [state.ingredients, state.ingredientLots, state.suppliers, today],
  );
  const counts = {
    out: rows.filter((row) => row.status.level === "out").length,
    low: rows.filter((row) => row.status.level === "low").length,
    expired: rows.filter((row) => row.status.expiredG > 0.0005).length,
    soon: rows.filter((row) => row.status.expiringSoonG > 0.0005).length,
  };
  const needle = query.trim().toLowerCase();
  const visible = rows.filter(
    (row) => (filter === "all" || row.status.attention) && (!needle || `${row.item.name} ${row.item.inciName}`.toLowerCase().includes(needle)),
  );

  function startReceipt(ingredient: Ingredient | undefined, optionId?: string) {
    setReceipt(blankReceiptForm(ingredient, system, state.suppliers, optionId));
  }

  return (
    <div className="stack">
      <div className="kpi-row" data-testid="stock-summary">
        <button type="button" className="card kpi kpi-button" onClick={() => setFilter("attention")}>
          <span className="muted">Out or low</span>
          <b>{counts.out + counts.low}</b>
        </button>
        <button type="button" className="card kpi kpi-button" onClick={() => setFilter("attention")}>
          <span className="muted">Expired or expiring</span>
          <b>{counts.expired + counts.soon}</b>
        </button>
        <a className="card kpi kpi-button" href="#/reorder">
          <span className="muted">Next step</span>
          <b>Reorder →</b>
        </a>
      </div>
      <div className="cluster">
        <button className="btn primary" type="button" onClick={() => (receipt ? setReceipt(null) : startReceipt(state.ingredients.find((item) => item.id === openId) ?? state.ingredients[0]))}>
          Receive stock
        </button>
        <div className="segment" role="tablist" aria-label="Show">
          <button type="button" className="btn" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
            All
          </button>
          <button type="button" className="btn" aria-pressed={filter === "attention"} onClick={() => setFilter("attention")}>
            Needs attention
          </button>
        </div>
        <input className="search" placeholder="Find a material" value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      {receipt ? <ReceiveIngredientForm key={`${receipt.ingredientId}-${receipt.optionId}`} initial={receipt} onDone={() => setReceipt(null)} /> : null}
      <div className="inv-list" data-testid="inventory-rows">
        {visible.length === 0 ? <p className="empty">{filter === "attention" ? "Nothing is low, out, or expiring." : "No materials match."}</p> : null}
        {visible.map(({ item, status, best }) => {
          const lots = state.ingredientLots.filter((lot) => lot.ingredientId === item.id);
          const days = status.nextExpiry ? daysUntil(status.nextExpiry, today) : null;
          const open = openId === item.id;
          return (
            <div key={item.id} className="inv-block">
              <button type="button" className="inv-row" aria-expanded={open} onClick={() => setOpenId(open ? null : item.id)}>
                <span className="inv-name">{item.name}</span>
                <span className="inv-qty">{formatQuantity(status.usableG, system, item.category)}</span>
                <span className="inv-meta">
                  <StockBadges status={status} system={system} />
                  {status.minStockG > 0 ? ` min ${formatQuantity(status.minStockG, system, item.category)} · ` : " "}
                  {best ? `best ${unitPrice(best.costPerG, system)} at ${best.supplierName}` : "No pack prices"}
                  {" · "}
                  <span className={days != null && days <= 60 ? "soon" : ""}>{status.nextExpiry ? `next exp ${formatDay(status.nextExpiry)}` : "No expiry"}</span>
                </span>
              </button>
              {open ? (
                <div className="inv-detail">
                  <p className="muted">
                    {formatBench(status.usableG, system, item.category)} usable
                    {status.expiredG > 0.0005 ? ` · ${formatMass(status.expiredG, system)} expired (batches skip it)` : ""}
                    {status.minStockG > 0 ? ` · keep at least ${formatQuantity(status.minStockG, system, item.category)}` : ""}
                  </p>
                  <h4>Pack sizes and prices</h4>
                  <PackTable
                    ingredient={item}
                    suppliers={state.suppliers}
                    system={system}
                    onReceive={(choice) => {
                      startReceipt(item, choice.option.id);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  />
                  <div className="fields cols-2">
                    <MinStockFields ingredient={item} />
                  </div>
                  <h4>Lots on hand</h4>
                  {lots.map((lot) => {
                    const expired = isExpiredOn(lot.expirationDate, today);
                    return (
                      <div key={lot.id} className="stack">
                        <div className="split">
                          <strong>
                            {lot.lotCode} {expired && lot.qtyRemainingG > 0 ? <Badge tone="clay">Expired</Badge> : null}
                          </strong>
                          <button
                            className="btn ghost"
                            type="button"
                            onClick={() => {
                              if (!window.confirm("Delete this lot?")) return;
                              mutate((current) => ({ ...current, ingredientLots: current.ingredientLots.filter((row) => row.id !== lot.id) }));
                            }}
                          >
                            Delete
                          </button>
                        </div>
                        <div className="fields cols-2">
                          <label className="field">
                            <span>Remaining ({unitLabel(system === "imperial" ? "oz" : "g")})</span>
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={roundInput(gramsToDisplay(lot.qtyRemainingG, system === "imperial" ? "oz" : "g"))}
                              onChange={(event) => {
                                const qtyRemainingG = displayToGrams(Number(event.target.value) || 0, system === "imperial" ? "oz" : "g");
                                mutate((current) => ({
                                  ...current,
                                  ingredientLots: current.ingredientLots.map((row) => (row.id === lot.id ? { ...row, qtyRemainingG } : row)),
                                }));
                              }}
                            />
                          </label>
                          <label className="field">
                            <span>Paid for this lot</span>
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={roundInput(lot.paidUsd)}
                              onChange={(event) => {
                                const paidUsd = Number(event.target.value) || 0;
                                mutate((current) => ({
                                  ...current,
                                  ingredientLots: current.ingredientLots.map((row) =>
                                    row.id === lot.id ? { ...row, paidUsd, unitCostPerG: unitCostFromPaid(paidUsd, row.qtyOriginalG) } : row,
                                  ),
                                }));
                              }}
                            />
                          </label>
                          <label className="field">
                            <span>Expires</span>
                            <input
                              type="date"
                              value={lot.expirationDate}
                              onChange={(event) => {
                                const expirationDate = event.target.value;
                                mutate((current) => ({
                                  ...current,
                                  ingredientLots: current.ingredientLots.map((row) => (row.id === lot.id ? { ...row, expirationDate } : row)),
                                }));
                              }}
                            />
                          </label>
                          <p className="muted">
                            {unitPrice(lot.unitCostPerG, system)} paid · {lot.supplier || "supplier not recorded"} · bought {formatDay(lot.purchaseDate)}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                  {!lots.length ? <p className="muted">Nothing received yet.</p> : null}
                  <button className="btn" type="button" onClick={() => startReceipt(item)}>
                    Receive {item.name}
                  </button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ContainerStock() {
  const { state, mutate } = useStore();
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<ContainerReceipt | null>(null);
  const container = form ? state.containers.find((item) => item.id === form.containerId) : undefined;

  function start(target: Container | undefined, optionId?: string) {
    setForm(blankContainerReceipt(target, state.suppliers, optionId));
  }

  return (
    <div className="stack">
      <button className="btn primary" type="button" onClick={() => (form ? setForm(null) : start(state.containers.find((item) => item.id === openId) ?? state.containers[0]))}>
        Receive stock
      </button>
      {form ? (
        <form
          className="card stack"
          data-testid="container-receive-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!form.containerId || form.qty <= 0 || !form.lotCode.trim()) return;
            mutate((current) => ({
              ...current,
              containerLots: [
                {
                  id: uid("clot"),
                  containerId: form.containerId,
                  lotCode: form.lotCode.trim(),
                  supplier: form.supplier.trim(),
                  qtyRemaining: form.qty,
                  qtyOriginal: form.qty,
                  paidUsd: form.paid,
                  unitCostUsd: unitCostFromPaid(form.paid, form.qty),
                  purchaseDate: form.purchase,
                  expirationDate: "",
                  notes: "",
                },
                ...current.containerLots,
              ],
            }));
            setForm(null);
          }}
        >
          <h3>Receive containers</h3>
          <div className="fields cols-2">
            <label className="field">
              <span>Container</span>
              <select value={form.containerId} onChange={(event) => start(state.containers.find((item) => item.id === event.target.value))}>
                {state.containers.map((item) => (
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
                onChange={(event) => setForm(withContainerPack({ ...form, paidTouched: false }, container, state.suppliers, event.target.value, form.packs))}
              >
                {(container ? compareContainerPacks(container, state.suppliers) : []).map((choice) => (
                  <option key={choice.option.id} value={choice.option.id}>
                    {choice.supplierName} · {choice.option.packQty} per pack · {money(choice.option.priceUSD)}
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
                  onChange={(event) => setForm(withContainerPack(form, container, state.suppliers, form.optionId, Number(event.target.value)))}
                />
              </label>
            ) : null}
            <label className="field">
              <span>Units received</span>
              <input
                type="number"
                min={0}
                step={1}
                value={form.qty}
                onChange={(event) => setForm({ ...form, qty: Math.max(0, Math.floor(Number(event.target.value) || 0)), optionId: "" })}
              />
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
              <small>{form.qty > 0 && form.paid > 0 ? `${money(form.paid / form.qty, 3)} each` : "List price is filled in; change it to what you actually paid."}</small>
            </label>
            <label className="field">
              <span>Supplier</span>
              <input list="receive-container-suppliers" value={form.supplier} onChange={(event) => setForm({ ...form, supplier: event.target.value })} />
              <datalist id="receive-container-suppliers">
                {state.suppliers.map((supplier) => (
                  <option key={supplier.id} value={supplier.name} />
                ))}
              </datalist>
            </label>
            <label className="field">
              <span>Lot or order number</span>
              <input value={form.lotCode} onChange={(event) => setForm({ ...form, lotCode: event.target.value })} required />
            </label>
            <label className="field">
              <span>Purchased</span>
              <input type="date" value={form.purchase} onChange={(event) => setForm({ ...form, purchase: event.target.value })} />
            </label>
          </div>
          <div className="cluster">
            <button className="btn primary" type="submit" disabled={!(form.qty > 0) || !form.lotCode.trim()}>
              Save lot{form.qty > 0 ? ` · ${form.qty} units` : ""}
            </button>
            <button className="btn ghost" type="button" onClick={() => setForm(null)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}
      <div className="inv-list">
        {state.containers.map((item) => {
          const lots = state.containerLots.filter((lot) => lot.containerId === item.id);
          const status = containerStockStatus(item, state.containerLots);
          const best = compareContainerPacks(item, state.suppliers)[0];
          const open = openId === item.id;
          return (
            <div key={item.id} className="inv-block">
              <button type="button" className="inv-row" aria-expanded={open} onClick={() => setOpenId(open ? null : item.id)}>
                <span className="inv-name">{item.name}</span>
                <span className="inv-qty">{status.onHand}</span>
                <span className="inv-meta">
                  {status.level === "out" ? <Badge tone="clay">Out</Badge> : null}
                  {status.level === "low" ? <Badge tone="amber">Low</Badge> : null}
                  {status.minUnits > 0 ? ` min ${status.minUnits} · ` : " "}
                  {best && best.unitCost != null ? `best ${money(best.unitCost, 3)} each at ${best.supplierName}` : "No pack prices"}
                </span>
              </button>
              {open ? (
                <div className="inv-detail">
                  <p className="muted">Fill {formatMass(item.approxFillG, state.settings.unitSystem)} · {status.onHand} on hand</p>
                  <h4>Pack sizes and prices</h4>
                  <ContainerPackTable
                    container={item}
                    suppliers={state.suppliers}
                    onReceive={(choice) => {
                      start(item, choice.option.id);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  />
                  <label className="field">
                    <span>Reorder at (units)</span>
                    <input
                      type="number"
                      min={0}
                      value={item.reorderThresholdUnits}
                      onChange={(event) => {
                        const reorderThresholdUnits = Number(event.target.value) || 0;
                        mutate((current) => ({
                          ...current,
                          containers: current.containers.map((row) => (row.id === item.id ? { ...row, reorderThresholdUnits } : row)),
                        }));
                      }}
                    />
                  </label>
                  <h4>Lots on hand</h4>
                  {lots.map((lot) => (
                    <div key={lot.id} className="split">
                      <span>
                        {lot.lotCode} · {lot.qtyRemaining} left · paid {money(lot.paidUsd)}
                        {lot.supplier ? ` · ${lot.supplier}` : ""}
                      </span>
                      <button
                        className="btn ghost"
                        type="button"
                        onClick={() => {
                          if (!window.confirm("Delete this lot?")) return;
                          mutate((current) => ({ ...current, containerLots: current.containerLots.filter((row) => row.id !== lot.id) }));
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  ))}
                  {!lots.length ? <p className="muted">Nothing received yet.</p> : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FinishedGoods() {
  const { state, mutate } = useStore();
  const [openId, setOpenId] = useState<string | null>(null);
  const [labelFor, setLabelFor] = useState<CompletedBatch | null>(null);
  const [adjust, setAdjust] = useState({ qty: 1, reason: "personal" as const });
  if (!state.batches.length) return <p className="empty">Completed batches will land here.</p>;
  return (
    <div className="stack">
      <div className="inv-list">
        {state.batches.map((batch) => {
          const open = openId === batch.id;
          const days = daysUntil(batch.expirationDate);
          return (
            <div key={batch.id} className="inv-block">
              <button type="button" className="inv-row" aria-expanded={open} onClick={() => setOpenId(open ? null : batch.id)}>
                <span className="inv-name">{batch.versionSnapshot.name}</span>
                <span className="inv-qty">{batch.unitsRemaining} left</span>
                <span className="inv-meta">
                  {money(batch.unitCogs)} each · <span className={days < 0 ? "hot" : days <= 60 ? "soon" : ""}>{formatDay(batch.expirationDate)}</span>
                </span>
              </button>
              {open ? (
                <div className="inv-detail">
                  <p className="muted">
                    {batch.lotCode} · made {formatDay(batch.madeDate)} · batch {money(batch.batchCogs)}
                  </p>
                  <div className="fields cols-2">
                    <label className="field">
                      <span>Units to remove</span>
                      <input type="number" min={1} value={adjust.qty} onChange={(event) => setAdjust({ ...adjust, qty: Number(event.target.value) || 1 })} />
                    </label>
                    <label className="field">
                      <span>Reason</span>
                      <select value={adjust.reason} onChange={(event) => setAdjust({ ...adjust, reason: event.target.value as typeof adjust.reason })}>
                        <option value="personal">Personal use</option>
                        <option value="gifted">Gifted</option>
                        <option value="sold">Sold</option>
                        <option value="damaged">Damaged</option>
                        <option value="correction">Correction</option>
                      </select>
                    </label>
                  </div>
                  <div className="cluster">
                    <button
                      className="btn"
                      type="button"
                      onClick={() => {
                        mutate((current) => ({
                          ...current,
                          batches: current.batches.map((item) => {
                            if (item.id !== batch.id) return item;
                            const unitsRemaining = Math.max(0, item.unitsRemaining - adjust.qty);
                            return {
                              ...item,
                              unitsRemaining,
                              adjustments: [
                                ...item.adjustments,
                                { at: new Date().toISOString(), delta: unitsRemaining - item.unitsRemaining, reason: adjust.reason, note: "" },
                              ],
                            };
                          }),
                        }));
                      }}
                    >
                      Remove units
                    </button>
                    <button className="btn ghost" type="button" onClick={() => navigate(`/trace/batch/${encodeURIComponent(batch.id)}`)}>
                      Trace
                    </button>
                    <button className="btn ghost" type="button" onClick={() => setLabelFor(batch)}>
                      Print labels
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      {labelFor ? (
        <LabelDialog
          version={labelFor.versionSnapshot}
          catalog={labelFor.ingredientSnapshots}
          lotCode={labelFor.lotCode}
          netGrams={labelFor.fillWeightG}
          madeDate={labelFor.madeDate}
          bestBy={labelFor.expirationDate}
          containerType={state.containers.find((item) => item.id === labelFor.containerId)?.type}
          container={state.containers.find((item) => item.id === labelFor.containerId)}
          waterName={state.settings.waterInciName}
          showCommonNames={state.settings.showCommonNames}
          onClose={() => setLabelFor(null)}
        />
      ) : null}
    </div>
  );
}

function Catalog() {
  const { state, mutate } = useStore();
  const system = state.settings.unitSystem;
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [suppliersOpen, setSuppliersOpen] = useState(false);
  const needle = query.trim().toLowerCase();
  const ingredients = state.ingredients.filter((item) => {
    const suppliers = item.purchaseOptions.map((option) => state.suppliers.find((supplier) => supplier.id === option.supplierId)?.name ?? "").join(" ");
    return !needle || `${item.name} ${item.inciName} ${item.category} ${item.notes} ${suppliers}`.toLowerCase().includes(needle);
  });
  const containers = state.containers.filter((item) => !needle || `${item.name} ${item.type} ${item.notes} ${item.purchaseOptions.map((option) => state.suppliers.find((supplier) => supplier.id === option.supplierId)?.name ?? "").join(" ")}`.toLowerCase().includes(needle));

  return (
    <div className="stack">
      <input className="search" placeholder="Search ingredients, INCI, suppliers" value={query} onChange={(event) => setQuery(event.target.value)} />
      <div className="cluster">
        <button
          className="btn primary"
          type="button"
          onClick={() => {
            const ingredient = emptyIngredient();
            mutate((current) => ({ ...current, ingredients: [ingredient, ...current.ingredients] }));
            setOpenId(ingredient.id);
          }}
        >
          Add ingredient
        </button>
        <button
          className="btn"
          type="button"
          onClick={() => {
            const container = emptyContainer();
            mutate((current) => ({ ...current, containers: [container, ...current.containers] }));
            setOpenId(container.id);
          }}
        >
          Add container
        </button>
        <button className="btn" type="button" onClick={() => setSuppliersOpen(true)}>
          Suppliers
        </button>
        <SourcingImportButton />
        <LoadBundledCatalogButton />
      </div>
      <div className="inv-list">
        {ingredients.map((item) => {
          const cost = effectiveCostPerG(item);
          const open = openId === item.id;
          const pack = primaryOption(item);
          const supplier = state.suppliers.find((row) => row.id === pack?.supplierId);
          return (
            <div key={item.id} className="inv-block">
              <button type="button" className="inv-row" aria-expanded={open} onClick={() => setOpenId(open ? null : item.id)}>
                <span className="inv-name">{item.name || "New ingredient"}</span>
                <span className="inv-qty">{cost == null ? "—" : `${money(cost, 4)}/g`}</span>
                <span className="inv-meta">
                  {pack ? packPhrase(pack.sizeValue, pack.sizeUnit) : "No purchase option"} · {supplier?.name || categoryLabel(item.category)}
                </span>
              </button>
              {open ? <IngredientEditor ingredient={item} system={system} /> : null}
            </div>
          );
        })}
        {containers.map((item) => {
          const cost = effectiveUnitCost(item);
          const open = openId === item.id;
          return (
            <div key={item.id} className="inv-block">
              <button type="button" className="inv-row" aria-expanded={open} onClick={() => setOpenId(open ? null : item.id)}>
                <span className="inv-name">{item.name || "New container"}</span>
                <span className="inv-qty">{cost == null ? "—" : `${money(cost, 3)} ea`}</span>
                <span className="inv-meta">
                  {item.purchaseOptions.length} pack {item.purchaseOptions.length === 1 ? "size" : "sizes"} · fill {formatMass(item.approxFillG, system)}
                </span>
              </button>
              {open ? <ContainerEditor container={item} system={system} /> : null}
            </div>
          );
        })}
      </div>
      {suppliersOpen ? <SuppliersDialog onClose={() => setSuppliersOpen(false)} /> : null}
      <details className="card caveat-fold">
        <summary>Sourcing caveats</summary>
        <ul className="caveat">
          {state.caveats.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </details>
      </div>
  );
}

function packUnits(system: ReturnType<typeof useStore>["state"]["settings"]["unitSystem"], category: string, current: MeasureUnit): MeasureUnit[] {
  const units = unitsFor(system, category);
  return units.includes(current) ? units : [current, ...units];
}

function IngredientEditor({ ingredient, system }: { ingredient: Ingredient; system: ReturnType<typeof useStore>["state"]["settings"]["unitSystem"] }) {
  const { mutate } = useStore();
  function patch(next: Ingredient) {
    mutate((current) => ({
      ...current,
      ingredients: current.ingredients.map((item) => (item.id === ingredient.id ? next : item)),
    }));
  }
  return (
    <div className="inv-detail">
      <div className="fields cols-2">
        <Text label="Name" value={ingredient.name} onChange={(name) => patch({ ...ingredient, name })} />
        <Text label="INCI" value={ingredient.inciName} onChange={(inciName) => patch({ ...ingredient, inciName })} />
        <label className="field">
          <span>Category</span>
          <select value={ingredient.category} onChange={(event) => patch({ ...ingredient, category: event.target.value })}>
            {CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Default phase</span>
          <select value={ingredient.defaultPhase} onChange={(event) => patch({ ...ingredient, defaultPhase: event.target.value as Phase })}>
            <option value="water">Water</option>
            <option value="oil">Oil</option>
            <option value="cool_down">Cool-down</option>
          </select>
        </label>
        <label className="field">
          <span>Shelf life (months)</span>
          <input
            type="number"
            min={0}
            step="1"
            placeholder="Unknown"
            value={ingredient.shelfLifeMonths ?? ""}
            onChange={(event) => patch({ ...ingredient, shelfLifeMonths: event.target.value === "" ? null : Number(event.target.value) || 0 })}
          />
        </label>
        <MinStockFields ingredient={ingredient} />
      </div>
      <PurchaseOptions ingredient={ingredient} system={system} />
      <p className="muted">
        {effectiveCostPerG(ingredient) == null
          ? "Add a pack size and price."
          : `${money(effectiveCostPerG(ingredient) ?? 0, 4)} per gram from the cheapest pack. Shortages use that price.`}
      </p>
      <label className="field">
        <span>Notes</span>
        <textarea value={ingredient.notes} onChange={(event) => patch({ ...ingredient, notes: event.target.value })} />
      </label>
    </div>
  );
}

function ContainerEditor({ container, system }: { container: Container; system: ReturnType<typeof useStore>["state"]["settings"]["unitSystem"] }) {
  const { mutate } = useStore();
  function patch(next: Container) {
    mutate((current) => ({
      ...current,
      containers: current.containers.map((item) => (item.id === container.id ? next : item)),
    }));
  }
  return (
    <div className="inv-detail">
      <div className="fields cols-2">
        <Text label="Name" value={container.name} onChange={(name) => patch({ ...container, name })} />
        <Text label="Type" value={container.type} onChange={(type) => patch({ ...container, type })} />
        <Text label="Size label" value={container.sizeLabel} onChange={(sizeLabel) => patch({ ...container, sizeLabel })} />
        <Num
          label={`Fill weight (${system === "imperial" ? "oz" : "g"})`}
          value={roundInput(gramsToDisplay(container.approxFillG, system === "imperial" ? "oz" : "g"))}
          onChange={(value) => patch({ ...container, approxFillG: displayToGrams(value, system === "imperial" ? "oz" : "g") })}
        />
      </div>
      <ContainerMeasurements container={container} system={system} onChange={(dimensions) => patch({ ...container, dimensions })} />
      <ContainerPurchaseOptions container={container} />
      <p className="muted">
        {effectiveUnitCost(container) == null ? "Add a pack with a count and price." : `${money(effectiveUnitCost(container) ?? 0, 3)} each from the cheapest pack.`}
      </p>
    </div>
  );
}

const NO_DIMENSIONS: ContainerDimensions = { bodyDiameterIn: null, labelHeightIn: null, lidDiameterIn: null, bottomDiameterIn: null };

/** Where labels go on this container. The print dialog checks every sheet against these. */
function ContainerMeasurements({
  container,
  system,
  onChange,
}: {
  container: Container;
  system: ReturnType<typeof useStore>["state"]["settings"]["unitSystem"];
  onChange: (dimensions: ContainerDimensions) => void;
}) {
  const dims = container.dimensions ?? NO_DIMENSIONS;
  const unit = lengthUnit(system);
  const set = (patch: Partial<ContainerDimensions>) => onChange({ ...dims, ...patch });
  const around = dims.bodyDiameterIn != null ? dims.bodyDiameterIn * Math.PI : null;
  return (
    <div className="card stack" data-testid="container-measurements">
      <h4>Measurements for labels</h4>
      <p className="muted">
        Measure an empty container. For the way around, wrap a strip of paper around the body, mark where it meets itself, and measure the strip. Side height is the
        straight part a label can cover, between the cap or shoulder and the base.
      </p>
      <div className="fields cols-2">
        <LengthField
          label={`Way around (${unit})`}
          inches={around}
          system={system}
          onChange={(inches) => set({ bodyDiameterIn: inches == null ? null : inches / Math.PI })}
          hint={dims.bodyDiameterIn != null ? `Diameter ${formatLength(dims.bodyDiameterIn, system)}` : undefined}
        />
        <LengthField label={`Body diameter (${unit})`} inches={dims.bodyDiameterIn} system={system} onChange={(inches) => set({ bodyDiameterIn: inches })} />
        <LengthField label={`Side height for labels (${unit})`} inches={dims.labelHeightIn} system={system} onChange={(inches) => set({ labelHeightIn: inches })} />
        <LengthField
          label={`Lid diameter (${unit})`}
          inches={dims.lidDiameterIn}
          system={system}
          onChange={(inches) => set({ lidDiameterIn: inches })}
          hint="Only for a label on the lid, like a tin."
        />
        <LengthField
          label={`Bottom diameter (${unit})`}
          inches={dims.bottomDiameterIn ?? null}
          system={system}
          onChange={(inches) => set({ bottomDiameterIn: inches })}
          hint="Only if a second, ingredient label goes underneath."
        />
      </div>
    </div>
  );
}

/** A length typed in mm or inches and stored in inches. Keeps what is typed while the field has focus. */
function LengthField({
  label,
  inches,
  system,
  onChange,
  hint,
}: {
  label: string;
  inches: number | null;
  system: ReturnType<typeof useStore>["state"]["settings"]["unitSystem"];
  onChange: (inches: number | null) => void;
  hint?: string;
}) {
  const shown = inches == null ? "" : String(Math.round(inchesToLength(inches, system) * (system === "metric" ? 10 : 1000)) / (system === "metric" ? 10 : 1000));
  const [text, setText] = useState(shown);
  const [editing, setEditing] = useState(false);
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        inputMode="decimal"
        min={0}
        step={system === "metric" ? "0.5" : "0.01"}
        placeholder="Not measured"
        value={editing ? text : shown}
        onFocus={() => {
          setText(shown);
          setEditing(true);
        }}
        onBlur={() => setEditing(false)}
        onChange={(event) => {
          setText(event.target.value);
          const value = Number(event.target.value);
          onChange(event.target.value === "" || !Number.isFinite(value) || value <= 0 ? null : lengthToInches(value, system));
        }}
      />
      {hint ? <small>{hint}</small> : null}
    </label>
  );
}

function ContainerPurchaseOptions({ container }: { container: Container }) {
  const { state, mutate } = useStore();
  function commit(purchaseOptions: ContainerPurchaseOption[], suppliers = state.suppliers) {
    mutate((current) => ({
      ...current,
      suppliers,
      containers: current.containers.map((item) => (item.id === container.id ? { ...item, purchaseOptions } : item)),
    }));
  }
  function update(optionId: string, patch: Partial<ContainerPurchaseOption>) {
    commit(container.purchaseOptions.map((option) => (option.id === optionId ? { ...option, ...patch } : option)));
  }
  return (
    <div className="pack-list" data-testid="container-purchase-options">
      {container.purchaseOptions.map((option) => (
        <div key={option.id} className="pack-row">
          <div className="pack-grid">
            <label className="field span-2">
              <span>Supplier</span>
              <select value={option.supplierId} onChange={(event) => update(option.id, { supplierId: event.target.value })}>
                {state.suppliers.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </option>
                ))}
              </select>
            </label>
            <Num label="Per pack" value={option.packQty} onChange={(packQty) => update(option.id, { packQty: Math.max(0, Math.round(packQty)) })} />
            <Num label="Price USD" value={option.priceUSD} onChange={(priceUSD) => update(option.id, { priceUSD })} />
            <label className="field">
              <span>Checked</span>
              <input type="date" value={option.checkedDate} onChange={(event) => update(option.id, { checkedDate: event.target.value })} />
            </label>
            <label className="field span-2">
              <span>Notes (color, stock #)</span>
              <input value={option.notes} onChange={(event) => update(option.id, { notes: event.target.value })} />
            </label>
            <label className="field span-2">
              <span>URL</span>
              <input value={option.url} onChange={(event) => update(option.id, { url: event.target.value })} />
            </label>
          </div>
          <button className="btn ghost" type="button" onClick={() => commit(container.purchaseOptions.filter((item) => item.id !== option.id))}>
            Delete pack
          </button>
        </div>
      ))}
      <button
        className="btn"
        type="button"
        onClick={() => {
          const suppliers = state.suppliers.length ? state.suppliers : [unknownSupplier()];
          commit(
            [
              ...container.purchaseOptions,
              { id: uid("cpack"), supplierId: suppliers[0]?.id ?? UNKNOWN_SUPPLIER_ID, packQty: 0, priceUSD: 0, url: "", checkedDate: todayISO(), notes: "" },
            ],
            suppliers,
          );
        }}
      >
        Add pack
      </button>
    </div>
  );
}

function MinStockFields({ ingredient }: { ingredient: Ingredient }) {
  const { state, mutate } = useStore();
  const density = densityGPerMl(ingredient.category) ?? 1;
  const unit = ingredient.minStock?.unit ?? "g";
  const value = ingredient.minStock?.value ?? 0;
  function commit(next: { value: number; unit: MeasureUnit }) {
    const reorderThresholdG = displayToGrams(next.value, next.unit, density);
    mutate((current) => ({
      ...current,
      ingredients: current.ingredients.map((item) => (item.id === ingredient.id ? { ...item, minStock: next, reorderThresholdG } : item)),
    }));
  }
  return (
    <>
      <Num label="Min stock" value={value} onChange={(next) => commit({ value: next, unit })} />
      <label className="field">
        <span>Min stock unit</span>
        <select value={unit} onChange={(event) => commit({ value, unit: event.target.value as MeasureUnit })}>
          {packUnits(state.settings.unitSystem, ingredient.category, unit).map((item) => (
            <option key={item} value={item}>
              {unitLabel(item)}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

function PurchaseOptions({ ingredient, system }: { ingredient: Ingredient; system: ReturnType<typeof useStore>["state"]["settings"]["unitSystem"] }) {
  const { state, mutate } = useStore();
  function commit(purchaseOptions: PurchaseOption[], suppliers = state.suppliers) {
    mutate((current) => ({
      ...current,
      suppliers,
      ingredients: current.ingredients.map((item) => (item.id === ingredient.id ? { ...item, purchaseOptions } : item)),
    }));
  }
  function update(optionId: string, patch: Partial<PurchaseOption>) {
    commit(ingredient.purchaseOptions.map((option) => (option.id === optionId ? { ...option, ...patch } : option)));
  }
  return (
    <div className="pack-list" data-testid="purchase-options">
      {ingredient.purchaseOptions.map((option) => (
        <div key={option.id} className="pack-row" data-testid="pack-row">
          <div className="pack-grid">
            <label className="field span-2">
              <span>Supplier</span>
              <select value={option.supplierId} onChange={(event) => update(option.id, { supplierId: event.target.value })}>
                {state.suppliers.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </option>
                ))}
              </select>
            </label>
            <Num label="Size" value={option.sizeValue} onChange={(sizeValue) => update(option.id, { sizeValue })} />
            <label className="field">
              <span>Unit</span>
              <select value={option.sizeUnit} onChange={(event) => update(option.id, { sizeUnit: event.target.value as MeasureUnit })}>
                {packUnits(system, ingredient.category, option.sizeUnit).map((unit) => (
                  <option key={unit} value={unit}>
                    {unitLabel(unit)}
                  </option>
                ))}
              </select>
            </label>
            <Num label="Price USD" value={option.priceUSD} onChange={(priceUSD) => update(option.id, { priceUSD })} />
            <label className="field">
              <span>Checked</span>
              <input type="date" value={option.checkedDate} onChange={(event) => update(option.id, { checkedDate: event.target.value })} />
            </label>
            <label className="field span-2">
              <span>URL</span>
              <input value={option.url} onChange={(event) => update(option.id, { url: event.target.value })} />
            </label>
          </div>
          <button
            className="btn ghost"
            type="button"
            onClick={() => commit(ingredient.purchaseOptions.filter((item) => item.id !== option.id))}
          >
            Delete pack
          </button>
        </div>
      ))}
      <button
        className="btn"
        type="button"
        onClick={() => {
          const suppliers = state.suppliers.length ? state.suppliers : [unknownSupplier()];
          commit(
            [
              ...ingredient.purchaseOptions,
              {
                id: uid("pack"),
                supplierId: suppliers[0]?.id ?? UNKNOWN_SUPPLIER_ID,
                sizeValue: 0,
                sizeUnit: defaultEntryUnit(system, ingredient.category),
                priceUSD: 0,
                url: "",
                checkedDate: todayISO(),
              },
            ],
            suppliers,
          );
        }}
      >
        Add pack
      </button>
    </div>
  );
}

function Text({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function Num({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type="number" step="0.01" value={value} onChange={(event) => onChange(Number(event.target.value) || 0)} />
    </label>
  );
}

interface ContainerReceipt {
  containerId: string;
  optionId: string;
  packs: number;
  qty: number;
  paid: number;
  paidTouched: boolean;
  supplier: string;
  lotCode: string;
  purchase: string;
}

function withContainerPack(form: ContainerReceipt, container: Container | undefined, suppliers: Supplier[], optionId: string, packs: number): ContainerReceipt {
  const option = container?.purchaseOptions.find((item) => item.id === optionId);
  if (!option) return { ...form, optionId: "" };
  const count = Math.max(1, Math.floor(packs) || 1);
  return {
    ...form,
    optionId,
    packs: count,
    qty: option.packQty * count,
    paid: form.paidTouched ? form.paid : Math.round(option.priceUSD * count * 100) / 100,
    supplier: suppliers.find((item) => item.id === option.supplierId)?.name ?? form.supplier,
  };
}

function blankContainerReceipt(container: Container | undefined, suppliers: Supplier[], optionId?: string): ContainerReceipt {
  const base: ContainerReceipt = {
    containerId: container?.id ?? "",
    optionId: "",
    packs: 1,
    qty: 0,
    paid: 0,
    paidTouched: false,
    supplier: "",
    lotCode: "",
    purchase: todayISO(),
  };
  const pick = optionId ?? (container ? compareContainerPacks(container, suppliers)[0]?.option.id : undefined);
  return pick ? withContainerPack(base, container, suppliers, pick, 1) : base;
}

function emptyBulk(): BulkPrice {
  return { supplier: "", packLabel: "", packSizeG: 0, packQty: 0, priceUsd: 0, url: "", checkedDate: todayISO(), entryAmount: 0, entryUnit: "g" };
}

function emptyIngredient(): Ingredient {
  return {
    id: uid("ing"),
    name: "",
    inciName: "",
    category: "carrier_oil",
    defaultPhase: "oil",
    typicalUsagePct: { min: 1, max: 10 },
    maxSafePct: { lip: null, bodyLotion: null, notes: "" },
    lipSafe: true,
    shelfLifeMonths: 12,
    phWindow: null,
    phototoxic: null,
    notes: "",
    purchaseOptions: [],
    minStock: { value: 0, unit: "g" },
    reorderThresholdG: 0,
  };
}

function emptyContainer(): Container {
  return {
    id: uid("container"),
    name: "",
    type: "jar",
    sizeLabel: "",
    approxFillG: 0,
    notes: "",
    bulk: { ...emptyBulk(), entryAmount: 0 },
    purchaseOptions: [],
    reorderThresholdUnits: 0,
  };
}

function roundInput(value: number): number {
  return Math.round(value * 1000) / 1000;
}
