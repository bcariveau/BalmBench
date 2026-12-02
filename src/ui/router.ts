import { useEffect, useState } from "react";

export type TabName = "recipes" | "batch" | "inventory" | "costing" | "trace" | "reorder";
export type InventorySegment = "raw" | "containers" | "finished" | "catalog";

export interface BatchPrefill {
  formulaId?: string;
  mode?: "weight" | "count";
  containerId?: string;
  count?: number;
  weightG?: number;
  overage?: number;
}

export interface Route {
  tab: TabName;
  formulaId?: string;
  segment: InventorySegment;
  traceKind?: "batch" | "ingredient" | "container";
  traceId?: string;
  batch: BatchPrefill;
}

function numberParam(params: URLSearchParams, key: string): number | undefined {
  if (!params.has(key)) return undefined;
  const value = Number(params.get(key));
  return Number.isFinite(value) ? value : undefined;
}

export function parseHash(hash: string): Route {
  const [path, query = ""] = hash.replace(/^#/, "").split("?");
  const params = new URLSearchParams(query);
  const mode = params.get("mode");
  const batch: BatchPrefill = {
    formulaId: params.get("formula") || undefined,
    mode: mode === "count" || mode === "weight" ? mode : undefined,
    containerId: params.get("container") || undefined,
    count: numberParam(params, "count"),
    weightG: numberParam(params, "weight"),
    overage: numberParam(params, "overage"),
  };
  const parts = path.split("/").filter(Boolean);
  const [tab, a, b] = parts;
  const segment: InventorySegment = a === "containers" || a === "finished" || a === "catalog" ? a : "raw";
  if (tab === "batch") return { tab, segment: "raw", batch };
  if (tab === "inventory") return { tab, segment, batch };
  if (tab === "costing") return { tab: "costing", segment: "raw", batch };
  if (tab === "reorder") return { tab: "reorder", segment: "raw", batch };
  if (tab === "trace") {
    const kind = a === "batch" || a === "ingredient" || a === "container" ? a : undefined;
    return { tab, segment: "raw", traceKind: kind, traceId: b ? decodeURIComponent(b) : undefined, batch };
  }
  return { tab: "recipes", formulaId: a ? decodeURIComponent(a) : undefined, segment: "raw", batch };
}

export function navigate(path: string) {
  const next = path.startsWith("#") ? path : `#${path.startsWith("/") ? path : `/${path}`}`;
  if (window.location.hash !== next) window.location.hash = next;
}

export function useRoute(): Route {
  const [hash, setHash] = useState(() => window.location.hash || "#/recipes");
  useEffect(() => {
    const onChange = () => setHash(window.location.hash || "#/recipes");
    window.addEventListener("hashchange", onChange);
    if (!window.location.hash) window.location.replace("#/recipes");
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return parseHash(hash);
}
