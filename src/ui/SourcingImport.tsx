import { useState } from "react";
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
