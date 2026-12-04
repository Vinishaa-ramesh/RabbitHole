/**
 * Client-side JSON export and import — no network call.
 */

import type { Card, CardType, Note, Source, StringLink } from "../types";

export interface ExportableState {
  cards: Map<string, Card>;
  links: Map<string, StringLink>;
  sources: Map<string, Source>;
  /** User-written sticky notes. Exported separately from cards/links/sources. */
  notes?: Map<string, Note>;
}

export interface ExportPayload {
  cards: Card[];
  links: StringLink[];
  sources: Source[];
  notes: Note[];
}

const NOTE_MAX_LENGTH = 2000;
const CARD_TYPES: readonly CardType[] = [
  "story",
  "person",
  "organization",
  "event",
  "quote",
  "document",
  "question",
];

/**
 * Serialise board state to a JSON string and trigger a browser download.
 * No HTTP request is made.
 *
 * Link `category` and card `image` (Image_Credit) fields are carried by the
 * card/link objects themselves. Notes are user-written and live only in the
 * top-level `notes` array, each marked `is_user_written: true`.
 */
export function exportJSON(state: ExportableState): string {
  const payload: Record<string, unknown> = {
    cards: Array.from(state.cards.values()),
    links: Array.from(state.links.values()),
    sources: Array.from(state.sources.values()),
  };
  if (state.notes) {
    payload.notes = Array.from(state.notes.values()).map((n) => ({
      ...n,
      is_user_written: true,
    }));
  }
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

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isXY(v: unknown): v is { x: number; y: number } {
  return isObj(v) && Number.isFinite(v.x) && Number.isFinite(v.y);
}

function arrayField(root: Record<string, unknown>, key: string, required: boolean): unknown[] {
  const v = root[key];
  if (v === undefined || v === null) {
    if (required) throw new Error(`Invalid investigation file: missing "${key}" array.`);
    return [];
  }
  if (!Array.isArray(v)) throw new Error(`Invalid investigation file: "${key}" must be an array.`);
  return v;
}

const CLASSIFICATIONS = ["fact", "allegation", "hypothesis", "unknown", "disputed"];
/**
 * Additive card fields: keep well-formed values, drop malformed ones so an
 * older or hand-edited file still imports. Unknown source ids are kept as
 * written; display code skips ids that do not resolve.
 */
function normaliseSourceFields(c: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...c };
  if (Array.isArray(c.additional_source_ids)) {
    out.additional_source_ids = c.additional_source_ids.filter((x): x is string => typeof x === "string");
  } else {
    delete out.additional_source_ids;
  }
  if (typeof c.claim_classification !== "string" || !CLASSIFICATIONS.includes(c.claim_classification)) {
    delete out.claim_classification;
  }
  if (Array.isArray(c.competing_accounts)) {
    out.competing_accounts = c.competing_accounts.filter(
      (a) => isObj(a) && typeof a.source_id === "string" && typeof a.quote === "string"
    );
  } else {
    delete out.competing_accounts;
  }
  return out;
}
function preview(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > 40 ? `${t.slice(0, 40)}…` : t;
}

/**
 * Parse and validate an exported investigation. Nothing is applied here; the
 * caller receives a validated payload or an Error. Notes whose card_id does
 * not resolve are demoted to free notes and described in `noteConversions`.
 */
export function importJSON(json: string): { payload: ExportPayload; noteConversions: string[] } {
  let root: unknown;
  try {
    root = JSON.parse(json);
  } catch {
    throw new Error("Invalid investigation file: not valid JSON.");
  }
  if (!isObj(root)) throw new Error("Invalid investigation file: expected a JSON object.");

  const cards: Card[] = arrayField(root, "cards", true).map((c, i) => {
    if (
      !isObj(c) ||
      typeof c.id !== "string" ||
      !c.id ||
      typeof c.title !== "string" ||
      typeof c.type !== "string" ||
      !CARD_TYPES.includes(c.type as CardType)
    ) {
      throw new Error(`Invalid investigation file: card at index ${i} is malformed.`);
    }
    if (c.image !== undefined && c.image !== null && !isObj(c.image)) {
      throw new Error(`Invalid investigation file: card "${c.id}" has a malformed image credit.`);
    }
    if (c.position !== undefined && !isXY(c.position)) {
      throw new Error(`Invalid investigation file: card "${c.id}" has a malformed position.`);
    }
    // Image_Credit (card.image) is restored unchanged.
    return normaliseSourceFields(c) as unknown as Card;
  });

  const links: StringLink[] = arrayField(root, "links", true).map((l, i) => {
    if (
      !isObj(l) ||
      typeof l.id !== "string" ||
      typeof l.source_card_id !== "string" ||
      typeof l.target_card_id !== "string"
    ) {
      throw new Error(`Invalid investigation file: link at index ${i} is malformed.`);
    }
    return l as unknown as StringLink;
  });

  const sources: Source[] = arrayField(root, "sources", true).map((s, i) => {
    if (!isObj(s) || typeof s.id !== "string" || typeof s.url !== "string") {
      throw new Error(`Invalid investigation file: source at index ${i} is malformed.`);
    }
    return s as unknown as Source;
  });

  const cardIds = new Set(cards.map((c) => c.id));
  const noteConversions: string[] = [];

  const notes: Note[] = arrayField(root, "notes", false).map((n, i) => {
    if (
      !isObj(n) ||
      typeof n.id !== "string" ||
      typeof n.text !== "string" ||
      !isXY(n.position) ||
      (n.card_id !== null && n.card_id !== undefined && typeof n.card_id !== "string") ||
      (n.offset !== undefined && !isXY(n.offset))
    ) {
      throw new Error(`Invalid investigation file: note at index ${i} is malformed.`);
    }
    const text = n.text.slice(0, NOTE_MAX_LENGTH);
    const createdAt = typeof n.created_at === "string" ? n.created_at : new Date(0).toISOString();
    const base = {
      id: n.id,
      text,
      position: { x: n.position.x, y: n.position.y },
      created_at: createdAt,
      is_user_written: true as const,
    };
    const cardId = (n.card_id ?? null) as string | null;
    if (cardId === null) return { ...base, card_id: null };
    if (cardIds.has(cardId)) {
      return { ...base, card_id: cardId, ...(n.offset ? { offset: { ...(n.offset as { x: number; y: number }) } } : {}) };
    }
    noteConversions.push(
      `Note "${preview(text)}" referred to a card that is not in this file, so it was converted to a free note.`
    );
    return { ...base, card_id: null };
  });

  // Legacy `location_markers` (and any other unknown key) is silently ignored.
  return { payload: { cards, links, sources, notes }, noteConversions };
}
