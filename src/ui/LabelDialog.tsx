import { useEffect, useMemo, useRef, useState } from "react";
import { buildInciItems, formatInciList, inciByDescendingWeight } from "../domain/inci";
import { addMonths, formatDay, todayISO } from "../domain/format";
import {
  BRAND_NAME,
  MAKER_LINE,
  labelCopy,
  layoutById,
  layoutsFor,
  suggestTemplate,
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
  const [lot, setLot] = useState(lotCode);
  const [made, setMade] = useState(madeDate || todayISO());
  const [best, setBest] = useState(bestBy || addMonths(madeDate || todayISO(), version.estimatedShelfLifeMonths || 12));
  const copy = labelCopy(version.productType, version.directions, version.warnings);
  const [directions, setDirections] = useState(copy.directions);
  const [warnings, setWarnings] = useState(copy.warnings);
  const [count, setCount] = useState(layout.columns * layout.rows);
  const [scale, setScale] = useState(0.4);
  const frameRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const next = layoutsFor(template);
    if (!next.some((item) => item.id === layoutId)) setLayoutId(next[0].id);
  }, [layoutId, template]);

  useEffect(() => {
    setCount(layout.columns * layout.rows);
  }, [layout.id, layout.columns, layout.rows]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const fit = () => {
      const width = frame.clientWidth || 320;
      setScale(Math.max(0.2, Math.min(1, width / (8.5 * 96))));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  const inci = useMemo(() => {
    const items = inciByDescendingWeight(buildInciItems(version, catalog, { waterName, showCommonNames }));
    return formatInciList(items, { waterName, showCommonNames });
  }, [catalog, showCommonNames, version, waterName]);

  const perSheet = layout.columns * layout.rows;
  const sheets = Math.max(1, Math.ceil(Math.max(1, count) / perSheet));
  const logo = `${import.meta.env.BASE_URL}brand/${layout.logo === "badge" ? "hnf-badge" : "hnf-lockup"}.svg`;
  const labelProps = {
    layout,
    logo,
    name: version.name,
    net: netWeightLabel(netGrams),
    inci,
    lot,
    made: formatDay(made),
    best: formatDay(best),
    directions,
    warnings,
  };

  return (
    <Modal title="Print labels" onClose={onClose} wide testId="label-dialog">
      <div className="no-print stack">
        <p className="muted">{BRAND_NAME}. Pick a template, then an Avery sheet. Print at 100% scale, portrait, with margins off.</p>
        <div className="segment" role="tablist" aria-label="Label template">
          {TEMPLATES.map((item) => (
            <button key={item.id} type="button" className="btn" aria-pressed={template === item.id} onClick={() => setTemplate(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
        <label className="field">
          <span>Sheet layout</span>
          <select value={layout.id} onChange={(event) => setLayoutId(event.target.value)}>
            {layouts.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} — {item.detail}
              </option>
            ))}
          </select>
        </label>
        <div className="fields cols-3">
          <label className="field">
            <span>Lot</span>
            <input value={lot} onChange={(event) => setLot(event.target.value)} />
          </label>
          <label className="field">
            <span>Made on</span>
            <input type="date" value={made} onChange={(event) => setMade(event.target.value)} />
          </label>
          <label className="field">
            <span>Best by</span>
            <input type="date" value={best} onChange={(event) => setBest(event.target.value)} />
          </label>
        </div>
        <label className="field">
          <span>Directions</span>
          <textarea value={directions} onChange={(event) => setDirections(event.target.value)} />
        </label>
        <label className="field">
          <span>Warnings</span>
          <textarea value={warnings} onChange={(event) => setWarnings(event.target.value)} />
        </label>
        <label className="field">
          <span>Labels to print</span>
          <input type="number" min={1} max={perSheet * 8} value={count} onChange={(event) => setCount(Math.max(1, Number(event.target.value) || 1))} />
        </label>
        <p className="muted">
          {layout.name} holds {perSheet}. This run is {sheets} sheet{sheets === 1 ? "" : "s"}. Net wt {netWeightLabel(netGrams)}.
        </p>
        <div className="label-hero" data-testid="label-preview">
          <ProductLabel {...labelProps} />
        </div>
        <button className="btn primary" type="button" onClick={() => window.print()}>
          Print sheet
        </button>
      </div>
      <div className="sheet-frame" ref={frameRef} style={{ height: `${11 * scale}in` }} data-testid="label-sheet">
        {Array.from({ length: sheets }, (_, page) => (
          <div
            key={page}
            className={page === 0 ? "label-sheet" : "label-sheet print-only"}
            style={{ transform: `scale(${scale})` }}
          >
            {Array.from({ length: layout.rows }, (_, row) =>
              Array.from({ length: layout.columns }, (_, column) => {
                const index = page * perSheet + row * layout.columns + column;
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
                    {index < count ? <ProductLabel {...labelProps} /> : null}
                  </div>
                );
              }),
            )}
          </div>
        ))}
      </div>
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
}: {
  layout: ReturnType<typeof layoutById>;
  logo: string;
  name: string;
  net: string;
  inci: string;
  lot: string;
  made: string;
  best: string;
  directions: string;
  warnings: string;
}) {
  const wide = layout.shape === "rect" && layout.widthIn / layout.heightIn >= 1.7;
  return (
    <article className={`product-label ${layout.shape}${wide ? " wide" : ""}${layout.logo === "badge" ? " with-badge" : ""}`}>
      <img src={logo} alt={BRAND_NAME} className={layout.logo === "badge" ? "logo-badge" : "logo-lockup"} />
      <div className="label-copy">
        <h2>{name}</h2>
        <p className="label-net">Net wt {net}</p>
        <p className="label-inci">
          <span>Ingredients: </span>
          {inci}
        </p>
        <p className="label-meta">
          {lot ? `Lot ${lot} · ` : ""}Made {made} · Best by {best}
        </p>
        <p className="label-use">
          {directions} {warnings}
        </p>
        <p className="label-maker">{MAKER_LINE}</p>
      </div>
    </article>
  );
}
