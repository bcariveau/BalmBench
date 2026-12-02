import { useMemo, useState } from "react";
import { formatDay } from "../domain/format";
import packSizes from "../data/pack-sizes.json";
import { applySourcingImport, parseSourcingFile, previewSourcingImport, type ImportPreview, type SourcingFile } from "../domain/sourcingImport";
import { useStore } from "../state/Store";

export function SourcingImportButton() {
  const { state, mutate } = useStore();
  const [error, setError] = useState("");
  const [pending, setPending] = useState<{ file: SourcingFile; preview: ImportPreview } | null>(null);

  return (
    <>
      <label className="btn ghost">
        Import sourcing
        <input
          type="file"
          accept="application/json"
          hidden
          data-testid="sourcing-file"
          onChange={async (event) => {
            const chosen = event.target.files?.[0];
            event.target.value = "";
            if (!chosen) return;
            try {
              const parsed = parseSourcingFile(JSON.parse(await chosen.text()));
              if (!parsed.ok) {
                setError(parsed.error);
                setPending(null);
                return;
              }
              setError("");
              setPending({ file: parsed.file, preview: previewSourcingImport(state, parsed.file) });
            } catch {
              setError("Could not read that JSON file.");
              setPending(null);
            }
          }}
        />
      </label>
      {error ? <p className="banner danger sourcing-preview">{error}</p> : null}
      {pending ? (
        <div className="banner sourcing-preview" data-testid="import-preview">
          <p>
            Suppliers added {pending.preview.suppliersAdded}, updated {pending.preview.suppliersUpdated}. Materials updated{" "}
            {pending.preview.materialsUpdated}, created {pending.preview.materialsCreated}. Unmatched {pending.preview.unmatched.length}.
          </p>
          {pending.preview.unmatched.slice(0, 6).map((row) => (
            <p key={`${row.label}:${row.reason}`}>
              {row.label}: {row.reason}
            </p>
          ))}
          {pending.preview.gaps.length ? (
            <div>
              <p>Gaps ({pending.preview.gaps.length})</p>
              {pending.preview.gaps.slice(0, 6).map((gap) => (
                <p key={gap}>{gap}</p>
              ))}
            </div>
          ) : null}
          <div className="cluster">
            <button
              className="btn primary"
              type="button"
              onClick={() => {
                const file = pending.file;
                mutate((current) => applySourcingImport(current, file).state);
                setPending(null);
              }}
            >
              Apply import
            </button>
            <button className="btn ghost" type="button" onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}

export function LoadBundledCatalogButton() {
  const { state, mutate } = useStore();
  const [error, setError] = useState("");
  const [pending, setPending] = useState<{ file: SourcingFile; preview: ImportPreview } | null>(null);

  return (
    <>
      <button
        className="btn ghost"
        type="button"
        data-testid="load-bundled-catalog"
        onClick={() => {
          const parsed = parseSourcingFile(packSizes);
          if (!parsed.ok) {
            setError(parsed.error);
            setPending(null);
            return;
          }
          setError("");
          setPending({ file: parsed.file, preview: previewSourcingImport(state, parsed.file) });
        }}
      >
        Load bundled supplier catalog
      </button>
      {error ? <p className="banner danger sourcing-preview">{error}</p> : null}
      {pending ? (
        <div className="banner sourcing-preview" data-testid="import-preview">
          <p>
            Suppliers added {pending.preview.suppliersAdded}, updated {pending.preview.suppliersUpdated}. Materials updated{" "}
            {pending.preview.materialsUpdated}, created {pending.preview.materialsCreated}. Unmatched {pending.preview.unmatched.length}.
          </p>
          {pending.preview.gaps.length ? (
            <div>
              <p>Gaps ({pending.preview.gaps.length})</p>
              {pending.preview.gaps.slice(0, 6).map((gap) => (
                <p key={gap}>{gap}</p>
              ))}
            </div>
          ) : null}
          <div className="cluster">
            <button
              className="btn primary"
              type="button"
              onClick={() => {
                const file = pending.file;
                mutate((current) => applySourcingImport(current, file).state);
                setPending(null);
              }}
            >
              Apply import
            </button>
            <button className="btn ghost" type="button" onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}

const DISMISS_KEY = "balmbench.catalogUpdateDismissed";

/**
 * Offers the bundled supplier catalog when it has pack sizes or prices this bench does not.
 * It compares data, so a bench that already has everything never sees it, on any device.
 */
export function CatalogUpdateBanner() {
  const { state, mutate } = useStore();
  const generated = typeof (packSizes as { generatedDate?: unknown }).generatedDate === "string" ? (packSizes as { generatedDate: string }).generatedDate : "";
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === generated;
    } catch {
      return false;
    }
  });
  const parsed = useMemo(() => parseSourcingFile(packSizes), []);
  const preview = useMemo(() => (parsed.ok ? previewSourcingImport(state, parsed.file) : null), [parsed, state]);
  if (dismissed || !parsed.ok || !preview) return null;
  const changes = preview.packsAdded + preview.packsRepriced;
  if (!changes) return null;
  return (
    <div className="banner split catalog-update" data-testid="catalog-update">
      <span>
        Supplier catalog{generated ? ` checked ${formatDay(generated)}` : ""}:{" "}
        {preview.packsAdded ? `${preview.packsAdded} pack size${preview.packsAdded === 1 ? "" : "s"} you don't have yet` : ""}
        {preview.packsAdded && preview.packsRepriced ? " and " : ""}
        {preview.packsRepriced ? `${preview.packsRepriced} price change${preview.packsRepriced === 1 ? "" : "s"}` : ""}. Your lots and stock are not touched.
      </span>
      <span className="cluster">
        <button
          className="btn primary"
          type="button"
          onClick={() => {
            const file = parsed.file;
            mutate((current) => applySourcingImport(current, file).state);
          }}
        >
          Update sizes and prices
        </button>
        <button
          className="btn ghost"
          type="button"
          onClick={() => {
            try {
              localStorage.setItem(DISMISS_KEY, generated);
            } catch {
              /* Dismissed for this visit only. */
            }
            setDismissed(true);
          }}
        >
          Not now
        </button>
      </span>
    </div>
  );
}
