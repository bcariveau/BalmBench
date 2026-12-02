import { useState } from "react";
import {
  containerOnHand,
  effectiveCostPerG,
  effectiveUnitCost,
  ingredientOnHand,
  minStockGrams,
  nearestExpiry,
  optionGrams,
  packPhrase,
  primaryOption,
  proratePaid,
  recomputeBulk,
  unitCostFromPaid,
} from "../domain/catalog";
import { addMonths, categoryLabel, daysUntil, formatDay, money, todayISO, uid } from "../domain/format";
import { UNKNOWN_SUPPLIER_ID, unknownSupplier } from "../domain/suppliers";
import { defaultEntryUnit, densityGPerMl, displayToGrams, formatMass, formatQuantity, gramsToDisplay, isLiquidCategory, unitLabel, unitsFor } from "../domain/units";
import { useStore } from "../state/Store";
import { LabelDialog } from "../ui/LabelDialog";
import { LoadBundledCatalogButton, SourcingImportButton } from "../ui/SourcingImport";
import { SuppliersDialog } from "../ui/SuppliersDialog";
import type { InventorySegment } from "../ui/router";
import { navigate } from "../ui/router";
import type { BulkPrice, CompletedBatch, Container, Ingredient, MeasureUnit, Phase, PurchaseOption } from "../types";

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
  const [receiving, setReceiving] = useState(false);
  const [ingredientId, setIngredientId] = useState(state.ingredients[0]?.id ?? "");
  const ingredient = state.ingredients.find((item) => item.id === ingredientId);
  const [form, setForm] = useState(() => blankReceipt(ingredient, system, state.suppliers));

  return (
    <div className="stack">
      <button
        className="btn primary"
        type="button"
        onClick={() => {
          setReceiving((value) => !value);
          setForm(blankReceipt(ingredient, system, state.suppliers));
        }}
      >
        Receive stock
      </button>
      {receiving ? (
        <form
          className="card fields cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!ingredient || form.qty <= 0 || !form.lotCode.trim()) return;
            const density = densityGPerMl(ingredient.category) ?? 1;
            const grams = displayToGrams(form.qty, form.unit, density);
            const paidUsd = form.paid;
            mutate((current) => ({
              ...current,
              ingredientLots: [
                {
                  id: uid("lot"),
                  ingredientId,
                  lotCode: form.lotCode.trim(),
                  supplier: form.supplier,
                  qtyRemainingG: grams,
                  qtyOriginalG: grams,
                  paidUsd,
                  unitCostPerG: unitCostFromPaid(paidUsd, grams),
                  purchaseDate: form.purchase,
                  expirationDate: form.expiration || (ingredient.shelfLifeMonths != null ? addMonths(form.purchase, ingredient.shelfLifeMonths) : ""),
                  notes: form.notes,
                },
                ...current.ingredientLots,
              ],
            }));
            setReceiving(false);
          }}
        >
          <label className="field">
            <span>Ingredient</span>
            <select
              value={ingredientId}
              onChange={(event) => {
                const next = state.ingredients.find((item) => item.id === event.target.value);
                setIngredientId(event.target.value);
                setForm(blankReceipt(next, system, state.suppliers));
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
            <span>Lot code</span>
            <input value={form.lotCode} onChange={(event) => setForm({ ...form, lotCode: event.target.value })} required />
          </label>
          <label className="field">
            <span>Quantity ({unitLabel(form.unit)})</span>
            <input
              type="number"
              min={0}
              step="0.01"
              value={form.qty}
              onChange={(event) => {
                const qty = Number(event.target.value) || 0;
                const grams = ingredient ? displayToGrams(qty, form.unit, densityGPerMl(ingredient.category) ?? 1) : 0;
                const pack = ingredient ? primaryOption(ingredient) : null;
                const paid = form.paidTouched || !ingredient || !pack ? form.paid : proratePaid(grams, optionGrams(pack, densityGPerMl(ingredient.category) ?? 1), pack.priceUSD);
                setForm({ ...form, qty, paid });
              }}
            />
          </label>
          <label className="field">
            <span>Unit</span>
            <select
              value={form.unit}
              onChange={(event) => {
                const unit = event.target.value as MeasureUnit;
                const grams = ingredient ? displayToGrams(form.qty, form.unit, densityGPerMl(ingredient.category) ?? 1) : 0;
                const qty = gramsToDisplay(grams, unit, densityGPerMl(ingredient?.category) ?? 1);
                setForm({ ...form, unit, qty });
              }}
            >
              {unitsFor(system, ingredient?.category).map((unit) => (
                <option key={unit} value={unit}>
                  {unitLabel(unit)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Amount paid</span>
            <input
              type="number"
              min={0}
              step="0.01"
              value={form.paid}
              onChange={(event) => setForm({ ...form, paid: Number(event.target.value) || 0, paidTouched: true })}
            />
          </label>
          <label className="field">
            <span>Supplier</span>
            <input value={form.supplier} onChange={(event) => setForm({ ...form, supplier: event.target.value })} />
          </label>
          <label className="field">
            <span>Purchased</span>
            <input type="date" value={form.purchase} onChange={(event) => setForm({ ...form, purchase: event.target.value })} />
          </label>
          <label className="field">
            <span>Expires</span>
            <input type="date" value={form.expiration} onChange={(event) => setForm({ ...form, expiration: event.target.value })} />
          </label>
          <button className="btn primary" type="submit">
            Save lot
          </button>
        </form>
      ) : null}
      <div className="inv-list" data-testid="inventory-rows">
        {state.ingredients.map((item) => {
          const lots = state.ingredientLots.filter((lot) => lot.ingredientId === item.id);
          const onHand = ingredientOnHand(lots, item.id);
          const cost = effectiveCostPerG(item);
          const expiry = nearestExpiry(lots.map((lot) => ({ qty: lot.qtyRemainingG, expirationDate: lot.expirationDate })));
          const days = expiry ? daysUntil(expiry) : null;
          const threshold = minStockGrams(item);
          const low = threshold > 0 && onHand <= threshold;
          const pack = primaryOption(item);
          const supplier = state.suppliers.find((row) => row.id === pack?.supplierId);
          const open = openId === item.id;
          return (
            <div key={item.id} className="inv-block">
              <button type="button" className="inv-row" aria-expanded={open} onClick={() => setOpenId(open ? null : item.id)}>
                <span className="inv-name">{item.name}</span>
                <span className="inv-qty">{formatMass(onHand, system)}</span>
                <span className="inv-meta">
                  {isLiquidCategory(item.category) && onHand > 0 ? `${formatQuantity(onHand, system, item.category)} · ` : ""}
                  {cost == null ? "No bulk price" : `${money(cost, 4)}/g`}
                  {" · "}
                  <span className={days != null && days < 0 ? "hot" : days != null && days <= 60 ? "soon" : ""}>
                    {expiry ? formatDay(expiry) : "No expiry"}
                  </span>
                  {low ? " · Low" : ""}
                </span>
              </button>
              {open ? (
                <div className="inv-detail">
                  <p className="muted">
                    {pack ? `${packPhrase(pack.sizeValue, pack.sizeUnit)} · ${money(pack.priceUSD)}` : "No pack"}
                    {supplier ? ` · ${supplier.name}` : ""} · {formatMass(onHand, system)} on hand
                  </p>
                  <MinStockFields ingredient={item} />
                  {lots.map((lot) => (
                    <div key={lot.id} className="stack">
                      <div className="split">
                        <strong>{lot.lotCode}</strong>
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
                        <p className="muted">
                          {money(lot.unitCostPerG, 4)}/g · bought {formatDay(lot.purchaseDate)} · exp {formatDay(lot.expirationDate)}
                        </p>
                      </div>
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

function ContainerStock() {
  const { state, mutate } = useStore();
  const [openId, setOpenId] = useState<string | null>(null);
  const [receiving, setReceiving] = useState(false);
  const [containerId, setContainerId] = useState(state.containers[0]?.id ?? "");
  const container = state.containers.find((item) => item.id === containerId);
  const [form, setForm] = useState(() => blankContainerReceipt(container));
  return (
    <div className="stack">
      <button className="btn primary" type="button" onClick={() => setReceiving((value) => !value)}>
        Receive stock
      </button>
      {receiving ? (
        <form
          className="card fields cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!containerId || form.qty <= 0 || !form.lotCode.trim()) return;
            mutate((current) => ({
              ...current,
              containerLots: [
                {
                  id: uid("clot"),
                  containerId,
                  lotCode: form.lotCode.trim(),
                  supplier: form.supplier,
                  qtyRemaining: form.qty,
                  qtyOriginal: form.qty,
                  paidUsd: form.paid,
                  unitCostUsd: unitCostFromPaid(form.paid, form.qty),
                  purchaseDate: form.purchase,
                  expirationDate: form.expiration,
                  notes: "",
                },
                ...current.containerLots,
              ],
            }));
            setReceiving(false);
          }}
        >
          <label className="field">
            <span>Container</span>
            <select
              value={containerId}
              onChange={(event) => {
                setContainerId(event.target.value);
                setForm(blankContainerReceipt(state.containers.find((item) => item.id === event.target.value)));
              }}
            >
              {state.containers.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Lot code</span>
            <input value={form.lotCode} onChange={(event) => setForm({ ...form, lotCode: event.target.value })} />
          </label>
          <label className="field">
            <span>Units</span>
            <input
              type="number"
              min={0}
              value={form.qty}
              onChange={(event) => {
                const qty = Number(event.target.value) || 0;
                const paid = form.paidTouched || !container ? form.paid : proratePaid(qty, container.bulk.packQty, container.bulk.priceUsd);
                setForm({ ...form, qty, paid });
              }}
            />
          </label>
          <label className="field">
            <span>Amount paid</span>
            <input
              type="number"
              min={0}
              step="0.01"
              value={form.paid}
              onChange={(event) => setForm({ ...form, paid: Number(event.target.value) || 0, paidTouched: true })}
            />
          </label>
          <label className="field">
            <span>Supplier</span>
            <input value={form.supplier} onChange={(event) => setForm({ ...form, supplier: event.target.value })} />
          </label>
          <label className="field">
            <span>Purchased</span>
            <input type="date" value={form.purchase} onChange={(event) => setForm({ ...form, purchase: event.target.value })} />
          </label>
          <button className="btn primary" type="submit">
            Save lot
          </button>
        </form>
      ) : null}
      <div className="inv-list">
        {state.containers.map((item) => {
          const lots = state.containerLots.filter((lot) => lot.containerId === item.id);
          const onHand = containerOnHand(lots, item.id);
          const cost = effectiveUnitCost(item);
          const expiry = nearestExpiry(lots.map((lot) => ({ qty: lot.qtyRemaining, expirationDate: lot.expirationDate })));
          const low = item.reorderThresholdUnits > 0 && onHand <= item.reorderThresholdUnits;
          const open = openId === item.id;
          return (
            <div key={item.id} className="inv-block">
              <button type="button" className="inv-row" aria-expanded={open} onClick={() => setOpenId(open ? null : item.id)}>
                <span className="inv-name">{item.name}</span>
                <span className="inv-qty">{onHand}</span>
                <span className="inv-meta">
                  {money(cost ?? 0)} each · {expiry ? formatDay(expiry) : "No expiry"}
                  {low ? " · Low" : ""}
                </span>
              </button>
              {open ? (
                <div className="inv-detail">
                  <p className="muted">
                    Fill {formatMass(item.approxFillG, state.settings.unitSystem)} · {item.bulk.packLabel || "No pack"} · {money(item.bulk.priceUsd)}
                  </p>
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
                  {lots.map((lot) => (
                    <div key={lot.id} className="split">
                      <span>
                        {lot.lotCode} · {lot.qtyRemaining} left · paid {money(lot.paidUsd)}
                      </span>
                      <button
                        className="btn ghost"
                        type="button"
                        onClick={() => mutate((current) => ({ ...current, containerLots: current.containerLots.filter((row) => row.id !== lot.id) }))}
                      >
                        Delete
                      </button>
                    </div>
                  ))}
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
  const containers = state.containers.filter((item) => !needle || `${item.name} ${item.type} ${item.notes} ${item.bulk.supplier}`.toLowerCase().includes(needle));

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
                <span className="inv-qty">{money(cost ?? 0)} ea</span>
                <span className="inv-meta">
                  {item.bulk.packLabel || "No bulk pack"} · fill {formatMass(item.approxFillG, system)}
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
        <Text label="Supplier" value={container.bulk.supplier} onChange={(supplier) => patch({ ...container, bulk: { ...container.bulk, supplier } })} />
        <Num
          label="Pack quantity"
          value={container.bulk.entryAmount}
          onChange={(entryAmount) => patch({ ...container, bulk: recomputeBulk({ ...container.bulk, entryAmount }, "count") })}
        />
        <Num
          label="Pack price"
          value={container.bulk.priceUsd}
          onChange={(priceUsd) => patch({ ...container, bulk: { ...container.bulk, priceUsd } })}
        />
        <Text label="Pack label" value={container.bulk.packLabel} onChange={(packLabel) => patch({ ...container, bulk: { ...container.bulk, packLabel } })} />
        <Text label="Supplier URL" value={container.bulk.url} onChange={(url) => patch({ ...container, bulk: { ...container.bulk, url } })} />
      </div>
      <p className="muted">{money(effectiveUnitCost(container) ?? 0)} each from this pack.</p>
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

function blankReceipt(
  ingredient: Ingredient | undefined,
  system: ReturnType<typeof useStore>["state"]["settings"]["unitSystem"],
  suppliers: { id: string; name: string }[],
) {
  const today = todayISO();
  const unit = unitsFor(system, ingredient?.category)[0] ?? "g";
  const pack = ingredient ? primaryOption(ingredient) : null;
  return {
    lotCode: "",
    supplier: suppliers.find((item) => item.id === pack?.supplierId)?.name ?? "",
    qty: 0,
    unit,
    paid: 0,
    paidTouched: false,
    purchase: today,
    expiration: ingredient && ingredient.shelfLifeMonths != null ? addMonths(today, ingredient.shelfLifeMonths) : today,
    notes: "",
  };
}

function blankContainerReceipt(container?: Container) {
  return {
    lotCode: "",
    supplier: container?.bulk.supplier ?? "",
    qty: 0,
    paid: 0,
    paidTouched: false,
    purchase: todayISO(),
    expiration: "",
  };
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
    reorderThresholdUnits: 0,
  };
}

function roundInput(value: number): number {
  return Math.round(value * 1000) / 1000;
}
