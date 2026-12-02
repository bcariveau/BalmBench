import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { nextBatchLotCode } from "../domain/batch";
import { buildInciItems, formatInciList, inciByDescendingWeight } from "../domain/inci";
import { addMonths, formatDay, todayISO } from "../domain/format";
import {
  BRAND_NAME,
  MAKER_LINE,
  labelCopy,
  layoutById,
  layoutsFor,
  suggestTemplate,
  tubeInciFits,
  type AveryLayout,
  type LabelTemplate,
} from "../domain/labels";
import { netWeightLabel } from "../domain/units";
import type { FormulaVersion, Ingredient, WaterInciName } from "../types";
import { Modal } from "./bits";

const TEMPLATES: { id: LabelTemplate; label: string }[] = [
  { id: "tube", label: "Lip tube" },
  { id: "tin", label: "Tin lid" },
  { id: "jar", label: "Lotion jar" },
];

export function LabelDialog({
  version,
  catalog,
  waterName,
  showCommonNames,
  netGrams,
  lotCode = "",
  madeDate,
  bestBy,
  containerType,
  onClose,
}: {
  version: FormulaVersion;
  catalog: Pick<Ingredient, "id" | "name" | "inciName">[];
  waterName: WaterInciName;
  showCommonNames: boolean;
  netGrams: number;
  lotCode?: string;
  madeDate?: string;
  bestBy?: string;
  containerType?: string;
  onClose: () => void;
}) {
  const suggested = suggestTemplate(containerType, netGrams);
  const [template, setTemplate] = useState<LabelTemplate>(suggested.template);
  const layouts = layoutsFor(template);
  const [layoutId, setLayoutId] = useState(suggested.layoutId);
  const layout = layouts.find((item) => item.id === layoutId) ?? layouts[0] ?? layoutById(layoutId);
  const [lot, setLot] = useState(lotCode.trim() || nextBatchLotCode([], version.productType));
  const [made, setMade] = useState(madeDate || todayISO());
  const [best, setBest] = useState(bestBy || addMonths(madeDate || todayISO(), version.estimatedShelfLifeMonths || 12));
  const copy = labelCopy(version.productType, version.directions, version.warnings);
  const [directions, setDirections] = useState(copy.directions);
  const [warnings, setWarnings] = useState(copy.warnings);
  const [count, setCount] = useState(layout.columns * layout.rows);
  const [scale, setScale] = useState(0.42);

  useEffect(() => {
    const dialog = document.querySelector<HTMLElement>("[data-testid=label-dialog] .modal-body");
    dialog?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const next = layoutsFor(template);
    if (!next.some((item) => item.id === layoutId)) setLayoutId(next[0].id);
  }, [layoutId, template]);

  useEffect(() => {
    setCount(layout.columns * layout.rows);
  }, [layout.id, layout.columns, layout.rows]);

  useEffect(() => {
    const frame = document.querySelector<HTMLElement>("[data-testid=label-sheet]");
    if (!frame) return;
    const fit = () => setScale(Math.max(0.22, Math.min(1, (frame.clientWidth || 320) / (8.5 * 96))));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [layout.id]);

  const inci = useMemo(() => {
    const items = inciByDescendingWeight(buildInciItems(version, catalog, { waterName, showCommonNames }));
    return formatInciList(items, { waterName, showCommonNames });
  }, [catalog, showCommonNames, version, waterName]);

  const perSheet = layout.columns * layout.rows;
  const onSheet = Math.min(perSheet, Math.max(1, count));
  const lotText = lot.trim() || nextBatchLotCode([], version.productType);
  const logo = `${import.meta.env.BASE_URL}brand/${layout.logo === "badge" ? "hnf-badge" : "hnf-lockup"}.svg`;
  const labelProps = {
    layout,
    logo,
    name: version.name,
    net: netWeightLabel(netGrams),
    inci,
    lot: lotText,
    made: formatDay(made),
    best: formatDay(best),
    directions,
    warnings,
    inciOnWrap: layout.template !== "tube" || tubeInciFits(layout, inci),
  };

  const renderSheet = () => (
    <div className="label-sheet">
      {Array.from({ length: layout.rows }, (_, row) =>
        Array.from({ length: layout.columns }, (_, column) => {
          const index = row * layout.columns + column;
          return (
            <div
              key={`${row}-${column}`}
              className="label-slot"
              style={{
                left: `${layout.leftIn + column * layout.pitchXIn}in`,
                top: `${layout.topIn + row * layout.pitchYIn}in`,
                width: `${layout.widthIn}in`,
                height: `${layout.heightIn}in`,
              }}
            >
              {index < onSheet ? <ProductLabel {...labelProps} /> : null}
            </div>
          );
        }),
      )}
    </div>
  );

  return (
    <Modal title="Print labels" onClose={onClose} wide className="label-modal" testId="label-dialog">
      <div className="label-pin no-print">
        <div className="segment" role="tablist" aria-label="Label template">
          {TEMPLATES.map((item) => (
            <button key={item.id} type="button" className="btn" aria-pressed={template === item.id} onClick={() => setTemplate(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
        <label className="field">
          <span>Sheet</span>
          <select value={layout.id} aria-label="Sheet layout" onChange={(event) => setLayoutId(event.target.value)}>
            {layouts.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} — {item.detail}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Lot</span>
          <input aria-label="Lot" value={lot} onChange={(event) => setLot(event.target.value)} />
        </label>
        <button className="btn primary" type="button" onClick={() => window.print()}>
          Print sheet
        </button>
      </div>
      <div className="no-print stack">
        <p className="muted">
          {BRAND_NAME}. One Letter sheet, portrait, 100% scale, margins off.
          {layout.template === "tube" ? " Directions and warnings stay off the tube wrap." : ""}
        </p>
        <div className="fields cols-3">
          <label className="field">
            <span>Made on</span>
            <input type="date" value={made} onChange={(event) => setMade(event.target.value)} />
          </label>
          <label className="field">
            <span>Best by</span>
            <input type="date" value={best} onChange={(event) => setBest(event.target.value)} />
          </label>
          <label className="field">
            <span>Labels on this sheet</span>
            <input type="number" min={1} max={perSheet} value={onSheet} onChange={(event) => setCount(Math.min(perSheet, Math.max(1, Number(event.target.value) || 1)))} />
          </label>
        </div>
        {layout.template === "tube" ? null : (
          <>
            <label className="field">
              <span>Directions</span>
              <textarea value={directions} onChange={(event) => setDirections(event.target.value)} />
            </label>
            <label className="field">
              <span>Warnings</span>
              <textarea value={warnings} onChange={(event) => setWarnings(event.target.value)} />
            </label>
          </>
        )}
        <div
          className={`label-hero${layout.template === "tube" ? " tube-hero" : ""}`}
          data-testid="label-preview"
          style={layout.template === "tube" ? { width: `${layout.widthIn}in`, height: `${layout.heightIn}in` } : undefined}
        >
          <ProductLabel {...labelProps} />
        </div>
        {!labelProps.inciOnWrap ? <p className="muted">The ingredient list does not fit this wrap. Put it on the carton, a hang tag, or a second label.</p> : null}
        <div className="sheet-frame" style={{ height: `${11 * scale}in` }} data-testid="label-sheet">
          <div style={{ transform: `scale(${scale})`, transformOrigin: "top left" }}>{renderSheet()}</div>
        </div>
      </div>
      {createPortal(<div className="print-root">{renderSheet()}</div>, document.body)}
    </Modal>
  );
}

function ProductLabel({
  layout,
  logo,
  name,
  net,
  inci,
  lot,
  made,
  best,
  directions,
  warnings,
  inciOnWrap,
}: {
  layout: AveryLayout;
  logo: string;
  name: string;
  net: string;
  inci: string;
  lot: string;
  made: string;
  best: string;
  directions: string;
  warnings: string;
  inciOnWrap: boolean;
}) {
  const tube = layout.template === "tube";
  return (
    <article className={`product-label ${layout.shape}${tube ? " tube-wrap" : ""}${layout.logo === "badge" ? " with-badge" : ""}`}>
      <img src={logo} alt="" className={layout.logo === "badge" && !tube ? "logo-badge" : "logo-lockup"} />
      <div className="label-copy">
        <h2>{name}</h2>
        <p className="label-net">Net wt {net}</p>
        <p className="label-meta">Lot {lot}</p>
        <p className="label-meta">
          Made {made} · Best by {best}
        </p>
        <p className="label-inci">{inciOnWrap ? `Ingredients: ${inci}` : "Ingredients: see the carton."}</p>
        {tube ? null : (
          <p className="label-use">
            {directions} {warnings}
          </p>
        )}
        <p className="label-maker">{MAKER_LINE}</p>
      </div>
    </article>
  );
}
