import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { nextBatchLotCode } from "../domain/batch";
import { buildInciItems, formatInciList, inciByDescendingWeight } from "../domain/inci";
import { addMonths, formatDay, todayISO } from "../domain/format";
import {
  BRAND_NAME,
  CUSTOM_LAYOUT_ID,
  MAKER_LINE,
  MAX_TEXT_SCALE,
  MIN_INGREDIENT_PT,
  baseSizes,
  containerLabelFit,
  customLayoutFor,
  neededMeasurements,
  secondLabelSpot,
  labelCopy,
  largestFittingScale,
  layoutById,
  layoutProblems,
  layoutsFor,
  safePaddingIn,
  suggestTemplate,
  type AveryLayout,
  type ContainerFit,
  type LabelPlacement,
  type LabelTemplate,
} from "../domain/labels";
import { formatLength, localizeText, netWeightLabel } from "../domain/units";
import { useStore } from "../state/Store";
import type { Container, FormulaVersion, Ingredient, WaterInciName } from "../types";
import { Modal } from "./bits";

const TEMPLATES: { id: LabelTemplate; label: string }[] = [
  { id: "tube", label: "Lip tube" },
  { id: "tin", label: "Tin lid" },
  { id: "jar", label: "Lotion jar" },
];

/** CSS pixels per inch. Print and screen both lay out at 96 px to the inch. */
const PX_PER_IN = 96;

type LabelMode = "front" | "ingredients";

interface LabelContent {
  logo: string;
  name: string;
  net: string;
  inci: string;
  lot: string;
  made: string;
  best: string;
  directions: string;
  warnings: string;
  /** What the front says when the ingredient list is elsewhere: "see bottom of tin." */
  pointer: string;
}

/** What one fitted label shows, and at what size. Every copy on the sheet uses the same fit. */
interface LabelFit {
  scale: number;
  showInci: boolean;
  showUse: boolean;
  /** Smaller logo and headings, ingredient list still at the floor. */
  compact: boolean;
  /** True when even the smallest allowed text did not fit and some text is cut off. */
  clipped: boolean;
}

function customKey(template: LabelTemplate): string {
  return `balmbench.customLabelSheet.${template}`;
}

function loadCustom(template: LabelTemplate): AveryLayout {
  try {
    const raw = localStorage.getItem(customKey(template));
    return customLayoutFor(template, raw ? (JSON.parse(raw) as Partial<AveryLayout>) : null);
  } catch {
    return customLayoutFor(template);
  }
}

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
  container,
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
  /** The container being labeled. Its measurements, when entered, are checked against each sheet. */
  container?: Container;
  onClose: () => void;
}) {
  const { state } = useStore();
  const system = state.settings.unitSystem;
  // Read the latest measurements, so a change in the catalog shows up without reopening the dialog.
  const measuredContainer = container ? (state.containers.find((item) => item.id === container.id) ?? container) : undefined;
  const length = (inches: number) => formatLength(inches, system);
  const fitFor = (candidate: AveryLayout, placement: LabelPlacement = "front") =>
    containerLabelFit(candidate, measuredContainer?.dimensions, length, placement);
  const suggested = suggestTemplate(containerType, netGrams);
  const [template, setTemplate] = useState<LabelTemplate>(suggested.template);
  const [layoutId, setLayoutId] = useState(suggested.layoutId);
  const [custom, setCustom] = useState<AveryLayout>(() => loadCustom(suggested.template));
  const builtIn = layoutsFor(template);
  const layout = layoutId === CUSTOM_LAYOUT_ID ? custom : (builtIn.find((item) => item.id === layoutId) ?? builtIn[0] ?? layoutById(layoutId));
  const problems = layoutProblems(layout);

  const [lot, setLot] = useState(lotCode.trim() || nextBatchLotCode([], version.productType));
  const [made, setMade] = useState(madeDate || todayISO());
  const [best, setBest] = useState(bestBy || addMonths(madeDate || todayISO(), version.estimatedShelfLifeMonths || 12));
  const copy = labelCopy(version.productType, version.directions, version.warnings);
  // Label text follows the owner's units too: "Keep below 25 °C (77 °F)" prints as "Keep below 77 °F".
  const [directions, setDirections] = useState(() => localizeText(copy.directions, state.settings.temperatureUnit, system));
  const [warnings, setWarnings] = useState(() => localizeText(copy.warnings, state.settings.temperatureUnit, system));
  const [mode, setMode] = useState<LabelMode>("front");
  const [includeUse, setIncludeUse] = useState(true);
  const [alignment, setAlignment] = useState(false);
  const perSheet = layout.columns * layout.rows;
  const [startAt, setStartAt] = useState(1);
  const [count, setCount] = useState(perSheet);

  useEffect(() => {
    const dialog = document.querySelector<HTMLElement>("[data-testid=label-dialog] .modal-body");
    dialog?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    if (layoutId !== CUSTOM_LAYOUT_ID && !layoutsFor(template).some((item) => item.id === layoutId)) setLayoutId(layoutsFor(template)[0].id);
    setCustom(loadCustom(template));
  }, [template]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setStartAt(1);
    setCount(perSheet);
  }, [layout.id, perSheet]);

  function updateCustom(patch: Partial<AveryLayout>) {
    const next = customLayoutFor(template, { ...custom, ...patch });
    setCustom(next);
    try {
      localStorage.setItem(customKey(template), JSON.stringify(next));
    } catch {
      /* Kept for this visit only. */
    }
  }

  const inci = useMemo(() => {
    const items = inciByDescendingWeight(buildInciItems(version, catalog, { waterName, showCommonNames }));
    return formatInciList(items, { waterName, showCommonNames });
  }, [catalog, showCommonNames, version, waterName]);

  const tube = layout.template === "tube";
  const content: LabelContent = {
    logo: `${import.meta.env.BASE_URL}brand/${layout.logo === "badge" && !tube ? "hnf-badge" : "hnf-lockup"}.svg`,
    name: version.name,
    net: netWeightLabel(netGrams, system),
    inci,
    lot: lot.trim() || nextBatchLotCode([], version.productType),
    made: formatDay(made),
    best: formatDay(best),
    directions,
    warnings,
    pointer: secondLabelSpot(layout.template)?.pointer ?? "see packaging.",
  };
  // Tube wraps never carry directions and warnings: there is no room on a 0.15 oz tube.
  const wantUse = !tube && includeUse && Boolean(`${directions}${warnings}`.trim());
  // The front is always measured, so the dialog knows whether a second label is needed at all.
  const frontFit = useLabelFit(layout, content, "front", wantUse);
  const ingredientFit = useLabelFit(layout, content, "ingredients", false);
  const spot = secondLabelSpot(layout.template);
  const needsSecond = !frontFit.showInci;
  const offerSecond = needsSecond && spot != null;
  useEffect(() => {
    if (mode === "ingredients" && !offerSecond) setMode("front");
  }, [mode, offerSecond]);
  const fit = mode === "ingredients" ? ingredientFit : frontFit;
  const containerFit = fitFor(layout, mode === "ingredients" ? "bottom" : "front");
  const carries = useIngredientCapacity(builtIn, content);

  const first = Math.min(perSheet, Math.max(1, startAt));
  const room = perSheet - first + 1;
  const onSheet = Math.min(room, Math.max(1, count));
  const printable = problems.length === 0;

  const renderSheet = (forPrint: boolean) => (
    <div className={`label-sheet${alignment ? " alignment" : ""}`}>
      {Array.from({ length: layout.rows }, (_, row) =>
        Array.from({ length: layout.columns }, (_, column) => {
          const index = row * layout.columns + column;
          const filled = index >= first - 1 && index < first - 1 + onSheet;
          return (
            <div
              key={`${row}-${column}`}
              className={`label-slot ${layout.shape}`}
              style={{
                left: `${layout.leftIn + column * layout.pitchXIn}in`,
                top: `${layout.topIn + row * layout.pitchYIn}in`,
                width: `${layout.widthIn}in`,
                height: `${layout.heightIn}in`,
              }}
            >
              {alignment ? (
                <span className="slot-number">{index + 1}</span>
              ) : filled ? (
                <ProductLabel layout={layout} content={content} mode={mode} fit={fit} />
              ) : forPrint ? null : (
                <span className="slot-skip">skip</span>
              )}
            </div>
          );
        }),
      )}
    </div>
  );

  const fitNote = (() => {
    if (alignment) return "Alignment test: prints only the label outlines and numbers. Print it on plain paper, hold it behind a label sheet against a window, and check the outlines line up.";
    if (fit.clipped && mode === "ingredients") return `The ingredient list is too long for this label even at ${MIN_INGREDIENT_PT} pt. Print it on a bigger label (for example the 2½ in round or a jar label) or a card.`;
    if (fit.clipped) return `Even at the smallest readable size this label is too full and some text is cut off. ${spot ? "Shorten the directions or warnings." : "Pick a bigger sheet."}`;
    if (mode === "ingredients" && spot) {
      const base = `Ingredient label for ${spot.place}. The front label says “Ingredients: ${spot.pointer}”`;
      return fit.showUse ? base : `${base} Only the ingredients, lot and best-by date fit at ${MIN_INGREDIENT_PT} pt.`;
    }
    if (mode === "front" && !fit.showInci && !spot) {
      const better = builtIn.filter((item) => carries.get(item.id)).map((item) => item.name);
      return `The ingredient list does not fit on this wrap at ${MIN_INGREDIENT_PT} pt, and a lip tube has no room for a second label. ${
        better.length ? `Use a sheet that fits them: ${better.join(", ")}.` : "Use a bigger wrap, or list the ingredients on the outer packaging."
      }`;
    }
    if (mode === "front" && !fit.showInci && spot) return `The ingredient list does not fit on this label at ${MIN_INGREDIENT_PT} pt. Print an “Ingredient label” as well; it goes on ${spot.place}.`;
    if (mode === "front") {
      const dropped = wantUse && !fit.showUse ? " Directions and warnings did not fit, so they are left off." : "";
      return `One label is all you need: the ingredients fit on it.${dropped} ${textSizes()}`;
    }
    return textSizes();
  })();
  function textSizes(): string {
    return `Text is ${Math.round(fit.scale * MIN_INGREDIENT_PT * 10) / 10} pt for ingredients and ${Math.round(fit.scale * baseSizes(layout, fit.compact).namePt * 10) / 10} pt for the name.`;
  }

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
            {builtIn.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} — {item.detail}
                {carries.has(item.id) ? (carries.get(item.id) ? " · ingredients fit" : spot ? " · needs a 2nd label" : " · ingredients don't fit") : ""}
                {fitTag(fitFor(item))}
              </option>
            ))}
            <option value={CUSTOM_LAYOUT_ID}>Custom sheet — enter the measurements</option>
          </select>
        </label>
        <button className="btn primary" type="button" disabled={!printable} onClick={() => window.print()} data-testid="print-sheet">
          {alignment ? "Print alignment test" : "Print sheet"}
        </button>
      </div>
      <div className="no-print stack">
        <p className="muted">
          {BRAND_NAME}. In the print dialog choose Letter paper, portrait, scale 100% (or “Actual size”), and margins None.
        </p>

        {layout.id === CUSTOM_LAYOUT_ID ? <CustomSheetFields layout={custom} onChange={updateCustom} /> : null}
        {measuredContainer && !alignment ? (
          <ContainerFitBanner
            container={measuredContainer}
            layout={layout}
            fit={containerFit}
            length={length}
            placement={mode === "ingredients" ? "bottom" : "front"}
          />
        ) : null}
        {problems.length ? (
          <div className="banner danger">
            {problems.map((problem) => (
              <p key={problem}>{problem}</p>
            ))}
          </div>
        ) : null}

        <div className="segment" role="tablist" aria-label="What to print">
          <button type="button" className="btn" aria-pressed={!alignment && mode === "front"} onClick={() => { setAlignment(false); setMode("front"); }}>
            Front label
          </button>
          {offerSecond ? (
            <button type="button" className="btn" aria-pressed={!alignment && mode === "ingredients"} onClick={() => { setAlignment(false); setMode("ingredients"); }}>
              Ingredient label
            </button>
          ) : null}
          <button type="button" className="btn" aria-pressed={alignment} onClick={() => setAlignment(true)} data-testid="alignment-test">
            Alignment test
          </button>
        </div>

        <div className="fields cols-3">
          <label className="field">
            <span>Lot</span>
            <input aria-label="Lot" value={lot} onChange={(event) => setLot(event.target.value)} />
          </label>
          <label className="field">
            <span>Made on</span>
            <input type="date" value={made} onChange={(event) => setMade(event.target.value)} />
          </label>
          <label className="field">
            <span>Best by</span>
            <input type="date" value={best} onChange={(event) => setBest(event.target.value)} />
          </label>
          <label className="field">
            <span>Start at label #</span>
            <input
              type="number"
              min={1}
              max={perSheet}
              value={first}
              aria-label="Start at label"
              onChange={(event) => setStartAt(Math.min(perSheet, Math.max(1, Math.floor(Number(event.target.value) || 1))))}
            />
            <small>For a sheet you already used part of. Labels are numbered across, then down.</small>
          </label>
          <label className="field">
            <span>How many labels</span>
            <input
              type="number"
              min={1}
              max={room}
              value={onSheet}
              onChange={(event) => setCount(Math.min(room, Math.max(1, Math.floor(Number(event.target.value) || 1))))}
            />
          </label>
        </div>
        {!tube && mode === "front" ? (
          <>
            <label className="check">
              <input type="checkbox" checked={includeUse} onChange={(event) => setIncludeUse(event.target.checked)} /> Put directions and warnings on this label
            </label>
            {includeUse ? (
              <div className="fields cols-2">
                <label className="field">
                  <span>Directions</span>
                  <textarea value={directions} onChange={(event) => setDirections(event.target.value)} />
                </label>
                <label className="field">
                  <span>Warnings</span>
                  <textarea value={warnings} onChange={(event) => setWarnings(event.target.value)} />
                </label>
              </div>
            ) : null}
          </>
        ) : null}

        <p
          className={alignment ? "muted" : fit.clipped || (mode === "front" && needsSecond && !spot) ? "banner danger" : mode === "front" && needsSecond ? "banner" : "muted"}
          data-testid="fit-note"
        >
          {fitNote}
        </p>
        {!alignment ? <LabelPreview layout={layout} content={content} mode={mode} fit={fit} /> : null}
        <SheetPreview>{renderSheet(false)}</SheetPreview>
      </div>
      <LabelMeasure layout={layout} content={content} mode="front" />
      <LabelMeasure layout={layout} content={content} mode="ingredients" />
      <CapacityMeasure layouts={builtIn} content={content} />
      {createPortal(<div className="print-root">{printable ? renderSheet(true) : null}</div>, document.body)}
    </Modal>
  );
}

function fitTag(fit: ContainerFit): string {
  if (!fit.checked) return "";
  if (fit.level === "error") return " · won't fit";
  if (fit.level === "warn") return " · check fit";
  return " · fits";
}

function ContainerFitBanner({
  container,
  layout,
  fit,
  length,
  placement,
}: {
  container: Container;
  layout: AveryLayout;
  fit: ContainerFit;
  length: (inches: number) => string;
  placement: LabelPlacement;
}) {
  if (!fit.checked) {
    return (
      <p className="muted" data-testid="container-fit">
        To check this {placement === "bottom" ? "label fits the bottom of" : "sheet fits"} {container.name}, add {neededMeasurements(layout, placement)} under
        Inventory → Catalog.
      </p>
    );
  }
  const size = layout.shape === "round" ? `${length(layout.widthIn)} round` : `${length(layout.widthIn)} × ${length(layout.heightIn)}`;
  const tone = fit.level === "error" ? "banner danger" : fit.level === "warn" ? "banner" : "banner ok";
  return (
    <div className={tone} data-testid="container-fit">
      <p>
        <b>
          {fit.level === "error" ? "Won't fit" : fit.level === "warn" ? "Check the fit" : "Fits"} {container.name}
        </b>{" "}
        ({size} label).
      </p>
      {fit.notes.map((note) => (
        <p key={note.message}>{note.message}</p>
      ))}
    </div>
  );
}

function labelStyle(layout: AveryLayout, scale: number, compact: boolean): CSSProperties {
  const sizes = baseSizes(layout, compact);
  const pad = safePaddingIn(layout);
  return {
    "--k": String(scale),
    "--name-pt": String(sizes.namePt),
    "--net-pt": String(sizes.netPt),
    "--meta-pt": String(sizes.metaPt),
    "--inci-pt": String(sizes.ingredientPt),
    "--use-pt": String(sizes.usePt),
    "--maker-pt": String(sizes.makerPt),
    "--logo-in": String(sizes.logoIn),
    padding: `${pad.y}in ${pad.x}in`,
  } as CSSProperties;
}

function ProductLabel({ layout, content, mode, fit }: { layout: AveryLayout; content: LabelContent; mode: LabelMode; fit: LabelFit }) {
  const badge = layout.logo === "badge" && layout.template !== "tube";
  return (
    <article className={`product-label ${layout.shape}${badge ? " with-badge" : ""}`} style={labelStyle(layout, fit.scale, fit.compact)}>
      <LabelBody content={content} mode={mode} showInci={fit.showInci} showUse={fit.showUse} badge={badge} />
    </article>
  );
}

function LabelBody({ content, mode, showInci, showUse, badge }: { content: LabelContent; mode: LabelMode; showInci: boolean; showUse: boolean; badge: boolean }) {
  if (mode === "ingredients") {
    // On an ingredient label, showUse means "room for the product name and maker line too".
    return (
      <>
        {showUse ? <h2 className="label-name small">{content.name}</h2> : null}
        <p className="label-inci">
          <b>Ingredients:</b> {content.inci}
        </p>
        <p className="label-meta">
          Lot {content.lot} · Best by {content.best}
        </p>
        {showUse ? <p className="label-maker">{MAKER_LINE}</p> : null}
      </>
    );
  }
  return (
    <>
      <img src={content.logo} alt="" className={badge ? "label-logo badge" : "label-logo"} />
      <h2 className="label-name">{content.name}</h2>
      <p className="label-net">Net wt {content.net}</p>
      <p className="label-meta">
        Lot {content.lot} · Made {content.made} · Best by {content.best}
      </p>
      {showUse ? (
        <p className="label-use">
          {content.directions} {content.warnings}
        </p>
      ) : null}
      <p className="label-inci">
        <b>Ingredients:</b> {showInci ? content.inci : content.pointer}
      </p>
      <p className="label-maker">{MAKER_LINE}</p>
    </>
  );
}

/**
 * Hidden, real-size copies of the label, one per variant the fitter may fall back to.
 * Every size on the label is in points or inches times --k, so measuring here predicts the printout exactly.
 */
function LabelMeasure({ layout, content, mode }: { layout: AveryLayout; content: LabelContent; mode: LabelMode }) {
  const badge = layout.logo === "badge" && layout.template !== "tube";
  const variants: Variant[] = [];
  for (const inci of [true, false]) for (const use of [true, false]) for (const compact of [false, true]) variants.push([inci, use, compact]);
  return (
    <div className="label-measure" aria-hidden="true" data-scope={mode}>
      {variants.map(([inci, use, compact]) => (
        <div key={variantKey(inci, use, compact)} style={{ width: `${layout.widthIn}in`, height: `${layout.heightIn}in` }}>
          <article
            className={`product-label ${layout.shape}${badge ? " with-badge" : ""}`}
            style={labelStyle(layout, 1, compact)}
            data-variant={variantKey(inci, use, compact)}
          >
            <LabelBody content={content} mode={mode} showInci={inci} showUse={use} badge={badge} />
          </article>
        </div>
      ))}
    </div>
  );
}

/** For the sheet list: a front label with the ingredients but no directions, on every sheet of this container type. */
function CapacityMeasure({ layouts, content }: { layouts: AveryLayout[]; content: LabelContent }) {
  return (
    <div className="label-measure" aria-hidden="true" data-scope="capacity">
      {layouts.flatMap((layout) => {
        const badge = layout.logo === "badge" && layout.template !== "tube";
        return [false, true].map((compact) => (
          <div key={`${layout.id}-${compact}`} style={{ width: `${layout.widthIn}in`, height: `${layout.heightIn}in` }}>
            <article
              className={`product-label ${layout.shape}${badge ? " with-badge" : ""}`}
              style={labelStyle(layout, 1, compact)}
              data-sheet={layout.id}
              data-compact={String(compact)}
            >
              <LabelBody content={content} mode="front" showInci showUse={false} badge={badge} />
            </article>
          </div>
        ));
      })}
    </div>
  );
}

/** Which sheets can carry the ingredient list on the front, at the 6 pt floor. */
function useIngredientCapacity(layouts: AveryLayout[], content: LabelContent): Map<string, boolean> {
  const [result, setResult] = useState<Map<string, boolean>>(new Map());
  const key = JSON.stringify([layouts.map((layout) => [layout.id, layout.widthIn, layout.heightIn]), content]);
  useLayoutEffect(() => {
    const next = new Map<string, boolean>();
    for (const layout of layouts) {
      const nodes = [...document.querySelectorAll<HTMLElement>(`.label-measure[data-scope="capacity"] [data-sheet="${layout.id}"]`)];
      if (nodes.length) next.set(layout.id, nodes.some((node) => !overflows(node)));
    }
    setResult(next);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return result;
}

/** [ingredients shown, directions and warnings shown, compact sizes] */
type Variant = [boolean, boolean, boolean];

function variantKey(inci: boolean, use: boolean, compact: boolean): string {
  return `${inci ? "inci" : "noinci"}-${use ? "use" : "nouse"}-${compact ? "compact" : "full"}`;
}

function overflows(node: HTMLElement): boolean {
  return node.scrollHeight > node.clientHeight + 0.5 || node.scrollWidth > node.clientWidth + 0.5;
}

/**
 * Find the biggest text that fits. Order of preference: everything; without directions and warnings;
 * without the ingredient list (it moves to an ingredient label). Text never shrinks below the 6 pt floor.
 */
function useLabelFit(layout: AveryLayout, content: LabelContent, mode: LabelMode, wantUseInput: boolean): LabelFit {
  const wantUse = mode === "front" && wantUseInput;
  const [fit, setFit] = useState<LabelFit>({ scale: 1, showInci: true, showUse: wantUse, compact: false, clipped: false });
  const [fontsReady, setFontsReady] = useState(0);
  useEffect(() => {
    let live = true;
    void document.fonts?.ready.then(() => live && setFontsReady((n) => n + 1));
    return () => {
      live = false;
    };
  }, []);
  const key = JSON.stringify([layout.widthIn, layout.heightIn, layout.shape, layout.logo, layout.template, content, mode, wantUse]);
  useLayoutEffect(() => {
    const attempt = ([inci, use, compact]: Variant): number | null => {
      const node = document.querySelector<HTMLElement>(`.label-measure[data-scope="${mode}"] [data-variant="${variantKey(inci, use, compact)}"]`);
      if (!node) return null;
      const result = largestFittingScale((scale) => {
        node.style.setProperty("--k", String(scale));
        return !overflows(node);
      }, 1, MAX_TEXT_SCALE);
      node.style.setProperty("--k", "1");
      return result;
    };
    // Keep as much as possible first, then make room: compact sizes, then drop directions, then move ingredients off.
    const order: Variant[] =
      mode === "ingredients"
        ? [[true, true, false], [true, true, true], [true, false, true]]
        : wantUse
          ? [[true, true, false], [true, true, true], [true, false, false], [true, false, true], [false, true, false], [false, false, false], [false, false, true]]
          : [[true, false, false], [true, false, true], [false, false, false], [false, false, true]];
    for (const variant of order) {
      const scale = attempt(variant);
      if (scale != null) {
        setFit({ scale, showInci: variant[0], showUse: variant[1], compact: variant[2], clipped: false });
        return;
      }
    }
    const last = order[order.length - 1];
    setFit({ scale: 1, showInci: last[0], showUse: last[1], compact: last[2], clipped: true });
  }, [key, fontsReady]); // eslint-disable-line react-hooks/exhaustive-deps
  return fit;
}

/** One label at its true proportions, enlarged to be easy to read on screen. */
function LabelPreview({ layout, content, mode, fit }: { layout: AveryLayout; content: LabelContent; mode: LabelMode; fit: LabelFit }) {
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1.4);
  const widthPx = layout.widthIn * PX_PER_IN;
  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const update = () => setScale(Math.max(0.5, Math.min(2, (node.clientWidth || widthPx) / widthPx)));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [widthPx]);
  return (
    <div className="label-preview-frame" ref={frame} data-testid="label-preview">
      <div style={{ width: widthPx * scale, height: layout.heightIn * PX_PER_IN * scale, margin: "0 auto" }}>
        <div
          className={`label-slot preview ${layout.shape}`}
          style={{ position: "relative", width: `${layout.widthIn}in`, height: `${layout.heightIn}in`, transform: `scale(${scale})`, transformOrigin: "top left" }}
        >
          <ProductLabel layout={layout} content={content} mode={mode} fit={fit} />
        </div>
      </div>
    </div>
  );
}

/** The whole Letter sheet, scaled down to the width of the dialog. It is the same markup that prints. */
function SheetPreview({ children }: { children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.42);
  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const fit = () => setScale(Math.max(0.22, Math.min(1, (node.clientWidth || 320) / (8.5 * PX_PER_IN))));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="sheet-frame" ref={frame} style={{ height: `${11 * scale}in` }} data-testid="label-sheet">
      <div style={{ transform: `scale(${scale})`, transformOrigin: "top left" }}>{children}</div>
    </div>
  );
}

function CustomSheetFields({ layout, onChange }: { layout: AveryLayout; onChange: (patch: Partial<AveryLayout>) => void }) {
  const num = (label: string, key: keyof AveryLayout, hint?: string, step = "0.0625") => (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        step={step}
        min={0}
        value={layout[key] as number}
        onChange={(event) => onChange({ [key]: Number(event.target.value) })}
      />
      {hint ? <small>{hint}</small> : null}
    </label>
  );
  return (
    <div className="card stack" data-testid="custom-sheet">
      <p className="muted">
        Use the numbers from the label package or the maker's template page, in inches. Pitch is the distance from one label's edge to the same edge of the
        next label.
      </p>
      <div className="fields cols-3">
        <label className="field">
          <span>Shape</span>
          <select value={layout.shape} onChange={(event) => onChange({ shape: event.target.value === "round" ? "round" : "rect" })}>
            <option value="rect">Rectangle</option>
            <option value="round">Round</option>
          </select>
        </label>
        {num(layout.shape === "round" ? "Diameter" : "Label width", "widthIn")}
        {layout.shape === "round" ? null : num("Label height", "heightIn")}
        {num("Columns", "columns", undefined, "1")}
        {num("Rows", "rows", undefined, "1")}
        {num("Top margin", "topIn", "Sheet top to the first row")}
        {num("Left margin", "leftIn", "Sheet left to the first column")}
        {num("Horizontal pitch", "pitchXIn")}
        {num("Vertical pitch", "pitchYIn")}
      </div>
    </div>
  );
}
