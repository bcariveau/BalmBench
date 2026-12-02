import type { AppState } from "../types";
import { migrateState } from "./migrate";
import { catalogIsEmpty, createSeedState, mergeBundledCatalog, STORAGE_KEY } from "./seed";

export const RECOVERY_PREFIX = `${STORAGE_KEY}.recovery.`;

export interface LoadResult {
  state: AppState;
  /** Set when stored data could not be read. The raw text was copied to this key before the starter data took over. */
  recoveryKey: string | null;
}

function looksLikeState(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (record.app === "BalmBench") return true;
  return Array.isArray(record.ingredients) && Boolean(record.settings) && typeof record.settings === "object";
}

/**
 * Load the bench. Stored text that cannot be parsed or migrated is never thrown away:
 * it is copied to a recovery key first, so the next save cannot overwrite the only copy.
 */
export function loadStateWithRecovery(storage: Pick<Storage, "getItem" | "setItem"> = localStorage, now = new Date()): LoadResult {
  let raw: string | null = null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return { state: createSeedState(), recoveryKey: null };
  }
  if (!raw) return { state: createSeedState(), recoveryKey: null };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!looksLikeState(parsed)) throw new Error("Stored data is not a BalmBench bench.");
    const state = migrateState(parsed);
    return { state: catalogIsEmpty(state) ? mergeBundledCatalog(state) : state, recoveryKey: null };
  } catch {
    const recoveryKey = `${RECOVERY_PREFIX}${now.toISOString()}`;
    try {
      storage.setItem(recoveryKey, raw);
    } catch {
      /* Storage full: the caller still refuses to save over the original. */
      return { state: createSeedState(), recoveryKey: "" };
    }
    return { state: createSeedState(), recoveryKey };
  }
}

export function loadState(storage: Pick<Storage, "getItem" | "setItem"> = localStorage): AppState {
  return loadStateWithRecovery(storage).state;
}

export function saveState(state: AppState, storage: Pick<Storage, "setItem"> = localStorage): { ok: true } | { ok: false; error: string } {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not save in this browser." };
  }
}
