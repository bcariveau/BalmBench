import type { AppState } from "../types";
import { migrateState } from "./migrate";
import { createSeedState, STORAGE_KEY } from "./seed";

export function loadState(storage: Pick<Storage, "getItem"> = localStorage): AppState {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return createSeedState();
    return migrateState(JSON.parse(raw));
  } catch {
    return createSeedState();
  }
}

export function saveState(state: AppState, storage: Pick<Storage, "setItem"> = localStorage): { ok: true } | { ok: false; error: string } {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not save in this browser." };
  }
}
