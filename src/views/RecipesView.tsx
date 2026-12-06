import { useEffect, useState } from "react";
import { effectiveCostPerG } from "../domain/catalog";
import { diffIsEmpty, diffVersions } from "../domain/diff";
import { formatTempRange, money, phaseLabel, productLabel, tempIn, tempToC, uid } from "../domain/format";
import { evaluateGuardrails, guardrailCounts } from "../domain/guardrails";
import { scaleFormula } from "../domain/scale";
import { blankVersion, createSeedState } from "../domain/seed";
import { displayToGrams, formatBench, formatMass, gramsToDisplay, localizeText, netWeightLabel } from "../domain/units";
import { cloneFormula, commitDraft, latestVersion, nextVersionLabel, restoreAsNewVersion, startDraft } from "../domain/versions";
import { useStore } from "../state/Store";
import { Badge, NamePicker, useNarrow } from "../ui/bits";
import { InciDialog } from "../ui/InciDialog";
import { LabelDialog } from "../ui/LabelDialog";
import { RecipeImage, RecipeLibraryPanel, RecipeSources, StepList } from "../ui/RecipeArt";
import { navigate } from "../ui/router";
import type { FormulaVersion, Phase, PhWindow, PreferredBatch, ProductType, RecipeSource } from "../types";

const PHASES: Phase[] = ["water", "oil", "cool_down"];
const TEMP_KEYS = [
  ["melt", "Melt"],
  ["waterHeat", "Water heat"],
  ["oilHeat", "Oil heat"],
  ["coolDownAdd", "Cool-down"],
  ["pour", "Pour"],
] as const;

export function RecipesView({ formulaId }: { formulaId?: string }) {
  const { state, mutate } = useStore();
  const narrow = useNarrow();
  const formula = formulaId ? state.formulas.find((item) => item.id === formulaId) : narrow ? undefined : state.formulas[0];
  const [versionId, setVersionId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState("");
  const [history, setHistory] = useState(false);
  const [inciOpen, setInciOpen] = useState(false);
  const [labelsOpen, setLabelsOpen] = useState(() => new URLSearchParams((window.location.hash.split("?")[1] ?? "")).get("labels") === "1");
  const [batch, setBatch] = useState<PreferredBatch | null>(null);
  const [compareA, setCompareA] = useState("");
  const [compareB, setCompareB] = useState("");

  useEffect(() => {
    setVersionId(formula?.versions.at(-1)?.id ?? null);
    setEditing(Boolean(formula && formula.versions.length === 0 && formula.draft));
    setNote("");
    setHistory(false);
  }, [formula?.id, formula?.versions.length]);

  useEffect(() => {
    setBatch(formula?.preferredBatch ?? null);
  }, [formula?.id]);

  function createFormula() {
    const id = uid("formula");
    mutate((current) => ({
      ...current,
      formulas: [
        ...current.formulas,
        {
          id,
          createdAt: new Date().toISOString(),
          versions: [],
          draft: blankVersion(),
          preferredBatch: { mode: "weight", containerId: null, containerCount: 24, weightG: 100, overagePct: 0 },
        },
      ],
    }));
    navigate(`/recipes/${id}`);
  }

  if (!state.formulas.length) {
    return (
      <section>
        <div className="page-head">
          <h1>Recipes</h1>
          <p className="lede">No formulas yet.</p>
        </div>
        <button className="btn primary" type="button" onClick={createFormula}>
          New formula
        </button>
      </section>
    );
  }

  if (!formula) {
    return (
      <section>
        <div className="page-head">
          <div className="split">
            <div>
              <h1>Recipes</h1>
              <p className="lede">Formulas, version history, and live safety checks.</p>
            </div>
            <button className="btn primary" type="button" onClick={createFormula}>
              New formula
            </button>
          </div>
        </div>
        <div className="list">
          {state.formulas.map((item) => {
            const version = latestVersion(item);
            const preview = item.draft ?? version;
            return (
              <button key={item.id} type="button" className="choice" onClick={() => navigate(`/recipes/${item.id}`)}>
                <span className="recipe-choice">
                  <RecipeImage image={item.image} name={preview?.name ?? item.id} className="recipe-thumb" />
                  <span className="recipe-choice-text">
                    <strong>{preview?.name ?? item.id}</strong>
                    {item.summary ? <span className="muted">{item.summary}</span> : null}
                  </span>
                </span>
                <span className="cluster">
                  <Badge tone={preview?.productType === "lip" ? "clay" : "sage"}>{preview ? productLabel(preview.productType) : "Draft"}</Badge>
                  <Badge>{version?.versionLabel ?? "draft"}</Badge>
                </span>
              </button>
            );
          })}
        </div>
        <RecipeLibraryPanel />
      </section>
    );
  }

  const recipe = formula;
  const selected = recipe.versions.find((version) => version.id === versionId) ?? latestVersion(recipe);
  const shown = editing && formula.draft ? formula.draft : selected;
  const findings = shown ? evaluateGuardrails(shown, state.ingredients) : [];
  const counts = guardrailCounts(findings);
  const used = selected ? state.batches.some((batch) => batch.formulaId === recipe.id && batch.versionId === selected.id) : false;

  function patchDraft(partial: Partial<FormulaVersion>) {
    mutate((current) => ({
      ...current,
      formulas: current.formulas.map((item) =>
        item.id === recipe.id && item.draft ? { ...item, draft: { ...item.draft, ...partial } } : item,
      ),
    }));
  }

  function beginEdit() {
    if (!selected && !recipe.draft) return;
    mutate((current) => ({
      ...current,
      formulas: current.formulas.map((item) =>
        item.id === recipe.id ? { ...item, draft: item.draft ?? (selected ? startDraft(selected) : blankVersion()) } : item,
      ),
    }));
    setEditing(true);
  }

  const showList = !narrow || !formulaId;
  const showDetail = Boolean(formula && shown) && (!narrow || Boolean(formulaId));

  return (
    <section>
      <div className="page-head">
        {narrow && formula ? (
          <button className="btn ghost" type="button" onClick={() => navigate("/recipes")}>
            Back
          </button>
        ) : null}
        <div className="split">
          <div>
            <h1 data-testid={narrow && formula ? "recipe-title" : undefined}>{narrow && formula && shown ? shown.name : "Recipes"}</h1>
            {narrow && formula ? null : <p className="lede">Formulas, version history, and live safety checks.</p>}
          </div>
          {narrow && formula ? null : (
            <button className="btn primary" type="button" onClick={createFormula}>
              New formula
            </button>
          )}
        </div>
      </div>
      <div className="recipe-layout">
        {showList ? <div className="list">
          {state.formulas.map((item) => {
            const version = latestVersion(item);
            const preview = item.draft ?? version;
            const itemFindings = preview ? evaluateGuardrails(preview, state.ingredients) : [];
            return (
              <button
                key={item.id}
                type="button"
                className="choice"
                aria-current={item.id === formula.id}
                onClick={() => navigate(`/recipes/${item.id}`)}
              >
                <span className="recipe-choice">
                  <RecipeImage image={item.image} name={preview?.name ?? item.id} className="recipe-thumb" />
                  <span className="recipe-choice-text">
                    <strong>{preview?.name ?? item.id}</strong>
                    {item.summary ? <span className="muted">{item.summary}</span> : null}
                  </span>
                </span>
                <span className="cluster">
                  <Badge tone={preview?.productType === "lip" ? "clay" : "sage"}>{preview ? productLabel(preview.productType) : "Draft"}</Badge>
                  <Badge>{version?.versionLabel ?? "draft"}</Badge>
                  {guardrailCounts(itemFindings).error > 0 ? <Badge tone="clay">Blocked</Badge> : null}
                </span>
              </button>
            );
          })}
          <RecipeLibraryPanel />
        </div> : null}
        {showDetail && shown && formula ? (
          <div className="stack">
            <article className="card stack">
              <RecipeImage image={formula.image} name={shown.name} />
              {formula.summary ? <p className="lede recipe-summary">{formula.summary}</p> : null}
              <div className="split">
                <div>
                  {narrow ? null : <h2 data-testid="recipe-title">{shown.name}</h2>}
                  <p className="muted">
                    {productLabel(shown.productType)} · {editing ? "Draft" : shown.versionLabel}
                    {used ? " · locked by a completed batch" : ""}
                  </p>
                </div>
                <div className="cluster">
                  <button className="btn" type="button" onClick={() => setLabelsOpen(true)}>
                    Print labels
                  </button>
                  <button className="btn ghost" type="button" onClick={() => setInciOpen(true)}>
                    INCI text
                  </button>
                  <button className="btn ghost" type="button" onClick={() => setHistory((open) => !open)}>
                    History
                  </button>
                  <button
                    className="btn ghost"
                    type="button"
                    onClick={() => {
                      const id = uid("formula");
                      const sourceId = selected?.id ?? formula.versions.at(-1)?.id ?? "v1.0";
                      mutate((current) => ({ ...current, formulas: [...current.formulas, cloneFormula(formula, sourceId, id)] }));
                      navigate(`/recipes/${id}`);
                    }}
                  >
                    Clone
                  </button>
                </div>
              </div>
              {formula.draft && !editing ? (
                <div className="banner">
                  A draft is in progress.
                  <div className="cluster">
                    <button className="btn" type="button" onClick={() => setEditing(true)}>
                      Resume draft
                    </button>
                    <button
                      className="btn ghost"
                      type="button"
                      onClick={() => {
                        if (!window.confirm("Discard this draft?")) return;
                        mutate((current) => ({
                          ...current,
                          formulas: current.formulas.map((item) => (item.id === formula.id ? { ...item, draft: null } : item)),
                        }));
                      }}
                    >
                      Discard draft
                    </button>
                  </div>
                </div>
              ) : null}
              <div className="cluster">
                <Badge tone={counts.error ? "clay" : "sage"}>{counts.error} blocking</Badge>
                <Badge tone={counts.warning ? "amber" : "ink"}>{counts.warning} warnings</Badge>
                <Badge tone="blue">{counts.info} notes</Badge>
              </div>
              <div data-testid="guardrail-list" className="stack">
                {findings.length === 0 ? <p className="muted">No guardrail notes.</p> : null}
                <ul className="findings">
                  {findings.map((finding, index) => (
                    <li key={`${finding.ruleId}-${index}`} className={`finding ${finding.severity}`}>
                      <strong>{finding.severity === "error" ? "Blocking" : finding.severity === "warning" ? "Warning" : "Note"}</strong>
                      <span>{localizeText(finding.message, state.settings.temperatureUnit, state.settings.unitSystem)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </article>

            <div className="cluster">
              {!editing ? (
                <button className="btn primary" type="button" onClick={beginEdit}>
                  Edit draft
                </button>
              ) : (
                <>
                  <label className="field">
                    <span>Change note</span>
                    <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="What changed?" />
                  </label>
                  <button
                    className="btn primary"
                    type="button"
                    onClick={() => {
                      if (!note.trim()) return;
                      const label = nextVersionLabel(formula.versions);
                      mutate((current) => ({
                        ...current,
                        formulas: current.formulas.map((item) => (item.id === formula.id && item.draft ? commitDraft(item, item.draft, note) : item)),
                      }));
                      setVersionId(label);
                      setEditing(false);
                      setNote("");
                    }}
                  >
                    Save new version
                  </button>
                  <button className="btn ghost" type="button" onClick={() => setEditing(false)}>
                    Close editor
                  </button>
                </>
              )}
            </div>

            {shown ? (
              <BatchSizer
                version={shown}
                containers={state.containers}
                ingredients={state.ingredients}
                system={state.settings.unitSystem}
                batch={batch ?? formula.preferredBatch}
                onChange={(next) => {
                  setBatch(next);
                  mutate((current) => ({
                    ...current,
                    formulas: current.formulas.map((item) => (item.id === formula.id ? { ...item, preferredBatch: next } : item)),
                  }));
                }}
                onMake={(next) => {
                  const params = new URLSearchParams({
                    formula: formula.id,
                    mode: next.mode,
                    count: String(next.containerCount),
                    weight: String(next.weightG),
                    overage: String(next.overagePct),
                  });
                  if (next.containerId) params.set("container", next.containerId);
                  navigate(`/batch?${params.toString()}`);
                }}
              />
            ) : null}

            {editing && formula.draft ? (
              <Editor draft={formula.draft} patchDraft={patchDraft} containers={state.containers} ingredients={state.ingredients} system={state.settings.unitSystem} />
            ) : selected ? (
              <RecipeRead
                version={selected}
                ingredients={state.ingredients}
                containers={state.containers}
                system={state.settings.unitSystem}
                batch={batch ?? formula.preferredBatch}
                sources={formula.sources}
              />
            ) : null}

            <details className="more-menu card">
              <summary className="btn ghost">More</summary>
              <button
                className="btn danger"
                type="button"
                onClick={() => {
                  if (state.batches.some((item) => item.formulaId === formula.id)) {
                    window.alert("Completed batches still point at this formula, so it stays in the book.");
                    return;
                  }
                  if (!window.confirm("Delete this formula?")) return;
                  mutate((current) => ({ ...current, formulas: current.formulas.filter((item) => item.id !== formula.id) }));
                  navigate("/recipes");
                }}
              >
                Delete formula
              </button>
            </details>

            {history ? (
              <article className="card stack">
                <h3>Version history</h3>
                <div className="cluster">
                  {formula.versions.map((version) => (
                    <button
                      key={version.id}
                      className="btn ghost"
                      type="button"
                      aria-pressed={version.id === selected?.id}
                      onClick={() => {
                        setVersionId(version.id);
                        setEditing(false);
                      }}
                    >
                      {version.versionLabel}
                    </button>
                  ))}
                </div>
                <div className="list">
                  {formula.versions.map((version) => (
                    <div key={version.id} className="quote">
                      <div className="split">
                        <strong>{version.versionLabel}</strong>
                        <button
                          className="btn ghost"
                          type="button"
                          onClick={() => {
                            const label = nextVersionLabel(formula.versions);
                            mutate((current) => ({
                              ...current,
                              formulas: current.formulas.map((item) =>
                                item.id === formula.id ? restoreAsNewVersion(item, version.id, `Restored from ${version.versionLabel}.`) : item,
                              ),
                            }));
                            setVersionId(label);
                          }}
                        >
                          Restore as new version
                        </button>
                      </div>
                      <p className="muted">
                        {new Date(version.createdAt).toLocaleString()} · {version.changeNote || "No note"}
                      </p>
                    </div>
                  ))}
                </div>
                {formula.versions.length > 1 ? (
                  <div className="stack">
                    <h3>Compare</h3>
                    <div className="fields cols-2">
                      <label className="field">
                        <span>From</span>
                        <select value={compareA} onChange={(event) => setCompareA(event.target.value)}>
                          <option value="">Choose</option>
                          {formula.versions.map((version) => (
                            <option key={version.id} value={version.id}>
                              {version.versionLabel}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        <span>To</span>
                        <select value={compareB} onChange={(event) => setCompareB(event.target.value)}>
                          <option value="">Choose</option>
                          {formula.versions.map((version) => (
                            <option key={version.id} value={version.id}>
                              {version.versionLabel}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <DiffPanel formulaVersions={formula.versions} fromId={compareA} toId={compareB} ingredients={state.ingredients} />
                  </div>
                ) : null}
              </article>
            ) : null}
          </div>
        ) : null}
      </div>
      {labelsOpen && shown ? (
        <LabelDialog
          version={shown}
          catalog={state.ingredients}
          waterName={state.settings.waterInciName}
          showCommonNames={state.settings.showCommonNames}
          netGrams={state.containers.find((item) => item.id === (batch ?? formula.preferredBatch).containerId)?.approxFillG || shown.batchSizeDefaultG}
          containerType={state.containers.find((item) => item.id === (batch ?? formula.preferredBatch).containerId)?.type}
          container={state.containers.find((item) => item.id === (batch ?? formula.preferredBatch).containerId)}
          onClose={() => setLabelsOpen(false)}
        />
      ) : null}
      {inciOpen && shown ? (
        <InciDialog
          version={shown}
          catalog={state.ingredients}
          waterName={state.settings.waterInciName}
          showCommonNames={state.settings.showCommonNames}
          netGrams={state.containers.find((item) => item.id === shown.defaultContainerId)?.approxFillG}
          onClose={() => setInciOpen(false)}
          onOrderChange={
            editing && formula.draft
              ? (order) => patchDraft({ inciMinorOrder: order })
              : undefined
          }
        />
      ) : null}
    </section>
  );
}

function RecipeRead({
  version,
  ingredients,
  containers,
  system,
  batch,
  sources,
}: {
  sources?: RecipeSource[];
  version: FormulaVersion;
  ingredients: ReturnType<typeof createSeedState>["ingredients"];
  containers: ReturnType<typeof createSeedState>["containers"];
  system: "metric" | "imperial";
  batch: PreferredBatch;
}) {
  const temperature = useStore().state.settings.temperatureUnit;
  const container = containers.find((item) => item.id === batch.containerId);
  const scaled = scaleFormula(version.ingredients, {
    mode: batch.mode,
    weightValue: batch.weightG,
    weightUnit: "g",
    containerCount: batch.containerCount,
    fillG: container?.approxFillG ?? 0,
    overagePct: batch.mode === "count" ? batch.overagePct : 0,
  });
  return (
    <article className="card stack">
      <div className="grid-3">
        <Meta label="This batch" value={formatMass(scaled.batchG, system)} />
        <Meta label="Shelf life" value={`${version.estimatedShelfLifeMonths} months`} />
        <Meta label="Target pH" value={version.targetPhRange ? `${version.targetPhRange.min}–${version.targetPhRange.max}` : "—"} />
        <Meta label="System" value={version.isAnhydrous ? "Anhydrous" : "Emulsion / aqueous"} />
        <Meta label="Containers" value={version.recommendedContainerIds.map((id) => containers.find((item) => item.id === id)?.name ?? id).join(", ") || "—"} />
      </div>
      <div className="cluster">
        {TEMP_KEYS.map(([key, label]) => (
          <Badge key={key}>
            {label}: {formatTempRange(version.phaseTempsC[key], temperature)}
          </Badge>
        ))}
      </div>
      <div className="list">
        {scaled.lines.map((line) => {
          const ingredient = ingredients.find((item) => item.id === line.ingredientId);
          const cost = ingredient ? effectiveCostPerG(ingredient) : null;
          return (
            <div key={`${line.ingredientId}-${line.phase}`} className="split">
              <div>
                <strong>{ingredient?.name ?? line.ingredientId}</strong>
                <div className="muted">
                  {line.pct}% · {phaseLabel(line.phase)} · {formatBench(line.grams, system, ingredient?.category)}
                </div>
              </div>
              <span>{cost == null ? "No cost" : money(line.grams * cost, 2)}</span>
            </div>
          );
        })}
      </div>
      <h3>How to make it</h3>
      <StepList steps={version.steps} />
      {version.notes ? (
        <div className="recipe-notes">
          <h3>Notes</h3>
          <p>{localizeText(version.notes, temperature, system)}</p>
        </div>
      ) : null}
      <RecipeSources sources={sources} />
    </article>
  );
}

function Editor({
  draft,
  patchDraft,
  ingredients,
  containers,
  system,
}: {
  draft: FormulaVersion;
  patchDraft: (partial: Partial<FormulaVersion>) => void;
  ingredients: ReturnType<typeof createSeedState>["ingredients"];
  containers: ReturnType<typeof createSeedState>["containers"];
  system: "metric" | "imperial";
}) {
  const batchUnit = system === "imperial" ? "oz" : "g";
  const temperature = useStore().state.settings.temperatureUnit;
  const total = draft.ingredients.reduce((sum, line) => sum + line.pct, 0);
  return (
    <article className="card stack">
      <div className="fields cols-2">
        <label className="field">
          <span>Name</span>
          <input value={draft.name} onChange={(event) => patchDraft({ name: event.target.value })} />
        </label>
        <label className="field">
          <span>Product</span>
          <select
            value={draft.productType}
            onChange={(event) => {
              const productType = event.target.value as ProductType;
              patchDraft({
                productType,
                isAnhydrous: productType === "lip",
                phaseTempsC: {
                  ...draft.phaseTempsC,
                  coolDownAdd: { ...(draft.phaseTempsC.coolDownAdd ?? {}), max: productType === "lip" ? 65 : 45 },
                },
              });
            }}
          >
            <option value="lip">Lip</option>
            <option value="bodyLotion">Body lotion</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={draft.isAnhydrous} onChange={(event) => patchDraft({ isAnhydrous: event.target.checked })} />
          <span>Anhydrous</span>
        </label>
        <label className="field">
          <span>Default batch ({batchUnit})</span>
          <input
            type="number"
            min={0}
            step="0.01"
            value={gramsToDisplay(draft.batchSizeDefaultG, batchUnit)}
            onChange={(event) => patchDraft({ batchSizeDefaultG: displayToGrams(Number(event.target.value) || 0, batchUnit) })}
          />
        </label>
        <label className="field">
          <span>Shelf life (months)</span>
          <input
            type="number"
            min={0}
            value={draft.estimatedShelfLifeMonths}
            onChange={(event) => patchDraft({ estimatedShelfLifeMonths: Number(event.target.value) || 0 })}
          />
        </label>
        <label className="field">
          <span>Target pH min</span>
          <input value={draft.targetPhRange?.min ?? ""} onChange={(event) => patchDraft({ targetPhRange: phRange(draft.targetPhRange, "min", event.target.value) })} />
        </label>
        <label className="field">
          <span>Target pH max</span>
          <input value={draft.targetPhRange?.max ?? ""} onChange={(event) => patchDraft({ targetPhRange: phRange(draft.targetPhRange, "max", event.target.value) })} />
        </label>
      </div>
      <div className="fields cols-2">
        {TEMP_KEYS.map(([key, label]) => (
          <div key={key} className="fields cols-2">
            <label className="field">
              <span>
                {label} min °{temperature}
              </span>
              <input
                inputMode="decimal"
                value={draft.phaseTempsC[key]?.min != null ? tempIn(draft.phaseTempsC[key]?.min ?? 0, temperature) : ""}
                onChange={(event) => patchDraft({ phaseTempsC: tempPatch(draft, key, "min", event.target.value, temperature) })}
              />
            </label>
            <label className="field">
              <span>
                {label} max °{temperature}
              </span>
              <input
                inputMode="decimal"
                value={draft.phaseTempsC[key]?.max != null ? tempIn(draft.phaseTempsC[key]?.max ?? 0, temperature) : ""}
                onChange={(event) => patchDraft({ phaseTempsC: tempPatch(draft, key, "max", event.target.value, temperature) })}
              />
            </label>
          </div>
        ))}
      </div>
      <div className="split">
        <h3>Ingredients</h3>
        <strong className={Math.abs(total - 100) > 0.01 ? "banner danger" : "banner ok"}>Total {total.toFixed(2)}%</strong>
      </div>
      {draft.ingredients.some((line, index) => draft.ingredients.findIndex((other) => other.ingredientId === line.ingredientId) !== index) ? (
        <p className="banner">This formula lists the same ingredient more than once. That works, but merging the lines keeps the batch sheet simpler.</p>
      ) : null}
      {draft.ingredients.map((line, index) => (
        <div key={`${line.ingredientId}-${index}`} className="fields cols-3">
          <select
            value={line.ingredientId}
            onChange={(event) => {
              const ingredient = ingredients.find((item) => item.id === event.target.value);
              const next = draft.ingredients.slice();
              next[index] = { ...line, ingredientId: event.target.value, phase: ingredient?.defaultPhase ?? line.phase };
              patchDraft({ ingredients: next });
            }}
          >
            {ingredients.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            step="0.1"
            value={line.pct}
            aria-label="Percent"
            onChange={(event) => {
              const next = draft.ingredients.slice();
              next[index] = { ...line, pct: Number(event.target.value) || 0 };
              patchDraft({ ingredients: next });
            }}
          />
          <div className="cluster">
            <select
              value={line.phase}
              aria-label="Phase"
              onChange={(event) => {
                const next = draft.ingredients.slice();
                next[index] = { ...line, phase: event.target.value as Phase };
                patchDraft({ ingredients: next });
              }}
            >
              {PHASES.map((phase) => (
                <option key={phase} value={phase}>
                  {phaseLabel(phase)}
                </option>
              ))}
            </select>
            <button
              className="btn ghost"
              type="button"
              onClick={() => patchDraft({ ingredients: draft.ingredients.filter((_, item) => item !== index) })}
            >
              Remove
            </button>
          </div>
        </div>
      ))}
      <button
        className="btn"
        type="button"
        onClick={() => {
          const used = new Set(draft.ingredients.map((line) => line.ingredientId));
          const ingredient = ingredients.find((item) => !used.has(item.id)) ?? ingredients[0];
          if (!ingredient) return;
          patchDraft({ ingredients: [...draft.ingredients, { ingredientId: ingredient.id, pct: 0, phase: ingredient.defaultPhase }] });
        }}
      >
        Add ingredient
      </button>
      <h3>Recommended containers</h3>
      <div className="list">
        {containers.map((container) => (
          <label key={container.id} className="check">
            <input
              type="checkbox"
              checked={draft.recommendedContainerIds.includes(container.id)}
              onChange={(event) => {
                const ids = event.target.checked
                  ? [...draft.recommendedContainerIds, container.id]
                  : draft.recommendedContainerIds.filter((id) => id !== container.id);
                patchDraft({
                  recommendedContainerIds: ids,
                  defaultContainerId: ids.includes(draft.defaultContainerId ?? "") ? draft.defaultContainerId : ids[0] ?? null,
                });
              }}
            />
            <span>
              {container.name} · {container.sizeLabel} · {formatMass(container.approxFillG, system)}
            </span>
          </label>
        ))}
      </div>
      <h3>Steps</h3>
      {draft.steps.map((step, index) => (
        <div key={index} className="cluster">
          <textarea
            value={step}
            aria-label={`Step ${index + 1}`}
            onChange={(event) => {
              const steps = draft.steps.slice();
              steps[index] = event.target.value;
              patchDraft({ steps });
            }}
          />
          <button className="btn ghost" type="button" onClick={() => patchDraft({ steps: draft.steps.filter((_, item) => item !== index) })}>
            Remove
          </button>
        </div>
      ))}
      <button className="btn" type="button" onClick={() => patchDraft({ steps: [...draft.steps, ""] })}>
        Add step
      </button>
              <label className="field">
        <span>Notes</span>
        <textarea value={draft.notes} onChange={(event) => patchDraft({ notes: event.target.value })} />
      </label>
      <label className="field">
        <span>Label directions</span>
        <textarea value={draft.directions ?? ""} placeholder="Used on the printed label when filled in." onChange={(event) => patchDraft({ directions: event.target.value })} />
      </label>
      <label className="field">
        <span>Label warnings</span>
        <textarea value={draft.warnings ?? ""} onChange={(event) => patchDraft({ warnings: event.target.value })} />
      </label>
    </article>
  );
}

function DiffPanel({
  formulaVersions,
  fromId,
  toId,
  ingredients,
}: {
  formulaVersions: FormulaVersion[];
  fromId: string;
  toId: string;
  ingredients: ReturnType<typeof createSeedState>["ingredients"];
}) {
  const from = formulaVersions.find((version) => version.id === fromId);
  const to = formulaVersions.find((version) => version.id === toId);
  if (!from || !to) return <p className="muted">Choose two versions.</p>;
  const diff = diffVersions(from, to, ingredients, useStore().state.settings.temperatureUnit);
  if (diffIsEmpty(diff)) return <p className="muted">No differences.</p>;
  return (
    <div className="stack">
      {diff.ingredients.map((row) => (
        <p key={row.ingredientId}>
          {row.name}: {row.from == null ? "added" : `${row.from}%`} → {row.to == null ? "removed" : `${row.to}%`}
          {row.phaseFrom !== row.phaseTo ? ` (${row.phaseFrom ?? "—"} → ${row.phaseTo ?? "—"})` : ""}
        </p>
      ))}
      {diff.ph ? (
        <p>
          pH {diff.ph.from} → {diff.ph.to}
        </p>
      ) : null}
      {diff.temps.map((row) => (
        <p key={row.key}>
          {row.key}: {row.from} → {row.to}
        </p>
      ))}
      {diff.fields.map((row) => (
        <p key={row.label}>
          {row.label}: {row.from} → {row.to}
        </p>
      ))}
      {diff.stepsAdded.map((step) => (
        <p key={step}>Step added: {step}</p>
      ))}
      {diff.stepsRemoved.map((step) => (
        <p key={step}>Step removed: {step}</p>
      ))}
      {diff.stepsReordered ? <p>Step order changed.</p> : null}
    </div>
  );
}

function containerNoun(type: string): string {
  const name = type.toLowerCase();
  if (name.includes("tube")) return "tubes";
  if (name.includes("tin")) return "tins";
  if (name.includes("jar")) return "jars";
  return "containers";
}

function BatchSizer({
  version,
  containers,
  ingredients,
  system,
  batch,
  onChange,
  onMake,
}: {
  version: FormulaVersion;
  containers: ReturnType<typeof createSeedState>["containers"];
  ingredients: ReturnType<typeof createSeedState>["ingredients"];
  system: "metric" | "imperial";
  batch: PreferredBatch;
  onChange: (batch: PreferredBatch) => void;
  onMake: (batch: PreferredBatch) => void;
}) {
  const container = containers.find((item) => item.id === batch.containerId) ?? containers.find((item) => item.id === version.defaultContainerId) ?? containers[0];
  const entryUnit = system === "imperial" ? "oz" : "g";
  const scaled = scaleFormula(version.ingredients, {
    mode: batch.mode,
    weightValue: batch.weightG,
    weightUnit: "g",
    containerCount: batch.containerCount,
    fillG: container?.approxFillG ?? 0,
    overagePct: batch.mode === "count" ? batch.overagePct : 0,
  });
  const ordered = [...containers].sort((a, b) => Number(version.recommendedContainerIds.includes(b.id)) - Number(version.recommendedContainerIds.includes(a.id)));
  return (
    <article className="card stack batch-size" data-testid="batch-sizer">
      <div className="split">
        <h3>Batch size</h3>
        <strong>{formatMass(scaled.batchG, system)}</strong>
      </div>
      <div className="segment">
        <button type="button" className="btn" aria-pressed={batch.mode === "count"} onClick={() => onChange({ ...batch, mode: "count", containerId: container?.id ?? null, overagePct: batch.overagePct || 5 })}>
          Container count
        </button>
        <button type="button" className="btn" aria-pressed={batch.mode === "weight"} onClick={() => onChange({ ...batch, mode: "weight", overagePct: 0, weightG: scaled.batchG || batch.weightG })}>
          Total weight
        </button>
      </div>
      <NamePicker
        label="Container"
        value={container?.id ?? ""}
        onChange={(id) => onChange({ ...batch, containerId: id })}
        options={ordered.map((item) => ({
          id: item.id,
          label: `${item.name} · ${item.sizeLabel} · fill ${formatMass(item.approxFillG, system)}`,
        }))}
      />
      {batch.mode === "count" ? (
        <div className="fields cols-2">
          <label className="field">
            <span>How many</span>
            <input
              type="number"
              min={0}
              value={batch.containerCount}
              onChange={(event) => onChange({ ...batch, containerId: container?.id ?? null, containerCount: Math.max(0, Math.floor(Number(event.target.value) || 0)) })}
            />
          </label>
          <label className="field">
            <span>Pouring overage %</span>
            <input type="number" min={0} step="0.5" value={batch.overagePct} onChange={(event) => onChange({ ...batch, overagePct: Number(event.target.value) || 0 })} />
          </label>
        </div>
      ) : (
        <label className="field">
          <span>Total weight ({entryUnit})</span>
          <input
            type="number"
            min={0}
            step="0.01"
            value={gramsToDisplay(batch.weightG, entryUnit)}
            onChange={(event) => onChange({ ...batch, weightG: displayToGrams(Number(event.target.value) || 0, entryUnit) })}
          />
        </label>
      )}
      <p className="muted">
        {batch.mode === "count"
          ? `${batch.containerCount} × ${container?.sizeLabel ?? "container"}${batch.overagePct ? ` plus ${batch.overagePct}% overage` : ""}`
          : `${formatMass(scaled.batchG, system)} total${container ? ` · about ${scaled.units} × ${container.sizeLabel} ${containerNoun(container.type)}` : ""}`}
        . Each unit labels as {netWeightLabel(container?.approxFillG ?? 0, system)}.
      </p>
      <div className="list">
        {scaled.lines.map((line) => {
          const ingredient = ingredients.find((item) => item.id === line.ingredientId);
          return (
            <div key={`${line.ingredientId}-${line.phase}`} className="split">
              <span>{ingredient?.name ?? line.ingredientId}</span>
              <strong>{formatBench(line.grams, system, ingredient?.category)}</strong>
            </div>
          );
        })}
      </div>
      <div className="make-bar">
        <button className="btn primary" type="button" onClick={() => onMake({ ...batch, containerId: container?.id ?? null, weightG: batch.mode === "weight" ? batch.weightG : scaled.batchG })}>
          Make this batch
        </button>
      </div>
    </article>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="kpi">
      <span className="muted">{label}</span>
      <b>{value}</b>
    </div>
  );
}

function phRange(current: PhWindow | null, side: "min" | "max", value: string): PhWindow | null {
  const next = { min: current?.min ?? 0, max: current?.max ?? 0, [side]: value === "" ? Number.NaN : Number(value) };
  if (!Number.isFinite(next.min) && !Number.isFinite(next.max)) return null;
  if (!Number.isFinite(next.min) || !Number.isFinite(next.max)) return current;
  return { min: next.min, max: next.max };
}

/** Temperatures are typed in the owner's unit and stored in °C. */
function tempPatch(draft: FormulaVersion, key: (typeof TEMP_KEYS)[number][0], side: "min" | "max", value: string, unit: "F" | "C") {
  const current = { ...(draft.phaseTempsC[key] ?? {}) };
  if (value === "" || !Number.isFinite(Number(value))) delete current[side];
  else current[side] = tempToC(Number(value), unit);
  const next = { ...draft.phaseTempsC };
  if (current.min == null && current.max == null) delete next[key];
  else next[key] = current;
  return next;
}
