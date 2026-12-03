/**
 * Client-side JSON export — no network call.
 */

import type { Card, Source, StringLink } from "../types";

export interface ExportableState {
  cards: Map<string, Card>;
  links: Map<string, StringLink>;
  sources: Map<string, Source>;
}

/**
 * Serialise board state to a JSON string and trigger a browser download.
 * No HTTP request is made.
 */
export function exportJSON(state: ExportableState): string {
  const payload = {
    cards: Array.from(state.cards.values()),
    links: Array.from(state.links.values()),
    sources: Array.from(state.sources.values()),
  };
  const json = JSON.stringify(payload, null, 2);

  // Trigger download in browser contexts.
  if (typeof document !== "undefined") {
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "rabbit-hole-investigation.json";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return json;
}
