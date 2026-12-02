import { useState } from "react";
import { uid } from "../domain/format";
import { blankSupplier } from "../domain/suppliers";
import { useStore } from "../state/Store";
import type { Supplier } from "../types";
import { Modal } from "./bits";

export function SuppliersDialog({ onClose }: { onClose: () => void }) {
  const { state, mutate } = useStore();
  const [draft, setDraft] = useState<Supplier | null>(null);

  function save(supplier: Supplier) {
    mutate((current) => {
      const exists = current.suppliers.some((item) => item.id === supplier.id);
      return {
        ...current,
        suppliers: exists
          ? current.suppliers.map((item) => (item.id === supplier.id ? supplier : item))
          : [...current.suppliers, supplier],
      };
    });
    setDraft(null);
  }

  return (
    <Modal title="Suppliers" onClose={onClose} testId="suppliers-dialog">
      <div className="stack">
        <p className="muted">Flat shipping is added to an order unless the merchandise reaches the free-shipping threshold.</p>
        <button
          className="btn primary"
          type="button"
          onClick={() => setDraft(blankSupplier(uid("supplier"), ""))}
        >
          Add supplier
        </button>
        <div className="list">
          {state.suppliers.map((supplier) => (
            <article key={supplier.id} className="quote">
              <div className="split">
                <strong>{supplier.name || "Untitled supplier"}</strong>
                <span className="muted">${supplier.flatShippingUSD.toFixed(2)} ship</span>
              </div>
              <p className="muted">
                {supplier.freeShippingThresholdUSD == null ? "No free shipping" : `Free shipping at $${supplier.freeShippingThresholdUSD.toFixed(2)}`}
                {supplier.notes ? ` · ${supplier.notes}` : ""}
              </p>
              <div className="cluster">
                <button className="btn ghost" type="button" onClick={() => setDraft({ ...supplier })}>
                  Edit
                </button>
                <button
                  className="btn ghost"
                  type="button"
                  onClick={() => {
                    const used = state.ingredients.some((item) => item.purchaseOptions.some((option) => option.supplierId === supplier.id));
                    if (used) {
                      window.alert("This supplier still has purchase options. Move those packs first.");
                      return;
                    }
                    mutate((current) => ({ ...current, suppliers: current.suppliers.filter((item) => item.id !== supplier.id) }));
                  }}
                >
                  Delete
                </button>
              </div>
            </article>
          ))}
        </div>
        {draft ? <SupplierForm supplier={draft} onChange={setDraft} onSave={() => save(draft)} onCancel={() => setDraft(null)} /> : null}
      </div>
    </Modal>
  );
}

function SupplierForm({
  supplier,
  onChange,
  onSave,
  onCancel,
}: {
  supplier: Supplier;
  onChange: (supplier: Supplier) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <form
      className="card fields"
      onSubmit={(event) => {
        event.preventDefault();
        if (!supplier.name.trim()) return;
        onSave();
      }}
    >
      <label className="field">
        <span>Name</span>
        <input value={supplier.name} onChange={(event) => onChange({ ...supplier, name: event.target.value })} />
      </label>
      <label className="field">
        <span>Flat shipping (USD)</span>
        <input
          type="number"
          min={0}
          step="0.01"
          value={supplier.flatShippingUSD}
          onChange={(event) => onChange({ ...supplier, flatShippingUSD: Number(event.target.value) || 0 })}
        />
      </label>
      <label className="field">
        <span>Free shipping at (USD)</span>
        <input
          type="number"
          min={0}
          step="0.01"
          placeholder="Never"
          value={supplier.freeShippingThresholdUSD ?? ""}
          onChange={(event) =>
            onChange({
              ...supplier,
              freeShippingThresholdUSD: event.target.value === "" ? null : Number(event.target.value) || 0,
            })
          }
        />
      </label>
      <label className="field">
        <span>Notes</span>
        <input value={supplier.notes} onChange={(event) => onChange({ ...supplier, notes: event.target.value })} />
      </label>
      <label className="field">
        <span>Source URL</span>
        <input value={supplier.sourceUrl} onChange={(event) => onChange({ ...supplier, sourceUrl: event.target.value })} />
      </label>
      <div className="cluster">
        <button className="btn primary" type="submit">
          Save supplier
        </button>
        <button className="btn ghost" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
