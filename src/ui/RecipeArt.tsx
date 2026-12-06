import { useState } from "react";
import { addLibraryRecipes, LIBRARY_ABOUT, libraryStatus } from "../domain/recipeLibrary";
import { STEP_TITLES, stepKind } from "../domain/steps";
import { localizeText } from "../domain/units";
import { useStore } from "../state/Store";
import type { RecipeSource } from "../types";
import { navigate } from "./router";
import { Badge } from "./bits";

function art(path: string): string {
  return `${import.meta.env.BASE_URL}${path}`;
}

/** A recipe's illustration, or nothing when it has none (recipes the owner writes start without one). */
export function RecipeImage({ image, name, className = "recipe-hero" }: { image?: string; name: string; className?: string }) {
  if (!image) return null;
  return <img className={className} src={art(image)} alt={`Illustration: ${name}`} loading="lazy" />;
}

export function StepIcon({ text }: { text: string }) {
  const kind = stepKind(text);
  return <img className="step-icon" src={art(`steps/${kind}.svg`)} alt="" title={STEP_TITLES[kind]} />;
}

/** Numbered steps, each with a picture of what the hands are doing. */
export function StepList({ steps }: { steps: string[] }) {
  const { state } = useStore();
  if (!steps.length) return <p className="muted">No steps written yet.</p>;
  return (
    <ol className="step-list" data-testid="step-list">
      {steps.map((step, index) => (
        <li key={`${index}-${step}`}>
          <StepIcon text={step} />
          <span>
            <span className="muted step-title">
              {index + 1}. {STEP_TITLES[stepKind(step)]}
            </span>
            {localizeText(step, state.settings.temperatureUnit, state.settings.unitSystem)}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function RecipeSources({ sources }: { sources?: RecipeSource[] }) {
  if (!sources?.length) return null;
  return (
    <div className="recipe-sources">
      <span className="muted">Based on</span>
      <ul>
        {sources.map((source) => (
          <li key={source.url}>
            <a href={source.url} target="_blank" rel="noopener noreferrer">
              {source.title}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Recipes bundled with the app that this bench does not have yet. Adding one also adds any ingredient,
 * container or supplier it needs, so it can be priced and reordered straight away.
 */
export function RecipeLibraryPanel() {
  const { state, mutate } = useStore();
  const rows = libraryStatus(state);
  const waiting = rows.filter((row) => !row.added);
  const [open, setOpen] = useState(false);
  if (!waiting.length) return null;
  function add(ids: string[]) {
    mutate((current) => addLibraryRecipes(current, ids));
  }
  return (
    <section className="card stack recipe-library" data-testid="recipe-library">
      <div className="split">
        <div>
          <h2>Recipe library</h2>
          <p className="muted">
            {waiting.length} tested starting recipe{waiting.length === 1 ? "" : "s"} you have not added yet. Every one uses ingredients from your catalog.
          </p>
        </div>
        <button className="btn ghost" type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
          {open ? "Hide" : "Browse"}
        </button>
      </div>
      {open ? (
        <>
          <p className="muted">{LIBRARY_ABOUT}</p>
          <div className="library-grid">
            {waiting.map(({ entry, missingIngredients, unpriced }) => (
              <article key={entry.id} className="library-card" data-testid="library-card">
                <img src={art(entry.image)} alt={`Illustration: ${entry.name}`} loading="lazy" />
                <div className="stack">
                  <strong>{entry.name}</strong>
                  <span className="cluster">
                    <Badge tone={entry.productType === "lip" ? "clay" : "sage"}>{entry.productType === "lip" ? "Lip" : "Body"}</Badge>
                    <Badge>{entry.isAnhydrous ? "No water" : "Lotion"}</Badge>
                    <Badge>{entry.ingredients.length} ingredients</Badge>
                  </span>
                  <span className="muted">{entry.summary}</span>
                  {missingIngredients.length ? (
                    <span className="muted">Also adds {missingIngredients.length} ingredient{missingIngredients.length === 1 ? "" : "s"} to your catalog.</span>
                  ) : null}
                  {unpriced.length ? <span className="hot">{unpriced.length} ingredient(s) have no purchase option yet.</span> : null}
                  <button
                    className="btn"
                    type="button"
                    onClick={() => {
                      add([entry.id]);
                      navigate(`/recipes/${entry.id}`);
                    }}
                  >
                    Add recipe
                  </button>
                </div>
              </article>
            ))}
          </div>
          {waiting.length > 1 ? (
            <button className="btn primary" type="button" onClick={() => add(waiting.map((row) => row.entry.id))}>
              Add all {waiting.length}
            </button>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
