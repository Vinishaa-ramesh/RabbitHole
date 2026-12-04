/**
 * Zustand session store — all board state lives here.
 */

import { create } from "zustand";
import type {
  BoardSnapshot,
  Card,
  Note,
  PipelineResult,
  RelationshipCategory,
  RunnerUp,
  Source,
  SSEEvent,
  StringLink,
  TurningPoint,
} from "../types";
import { exportJSON, importJSON } from "../lib/exportJson";
import { autoLayout } from "../lib/boardDerivation";
import { loadNotes, saveNotes } from "../lib/notesPersistence";

export type Screen = "home" | "building" | "board" | "file";

export interface XYPosition {
  x: number;
  y: number;
}

export type { BoardSnapshot };

const HISTORY_MAX = 50;

function cloneSnapshot(state: SessionState): BoardSnapshot {
  return {
    cards: new Map(
      Array.from(state.cards.entries()).map(([k, v]) => [k, { ...v }])
    ),
    links: new Map(
      Array.from(state.links.entries()).map(([k, v]) => [k, { ...v }])
    ),
    trail: [...state.trail],
    turningPoint: state.turningPoint ? { ...state.turningPoint } : null,
    notes: new Map(
      Array.from(state.notes.entries()).map(([k, v]) => [k, { ...v }])
    ),
  };
}

export interface SessionState {
  sessionId: string | null;
  cards: Map<string, Card>;
  links: Map<string, StringLink>;
  sources: Map<string, Source>;
  trail: string[];
  turningPoint: TurningPoint | null;
  notes: Map<string, Note>;
  runnerUps: RunnerUp[];
  history: BoardSnapshot[];
  future: BoardSnapshot[];
  screen: Screen;
  pipelineStep: string | null;
  /** Non-blocking informational message from the pipeline (not an error). */
  pipelineMessage: { message: string; failedOrEmptyCount: number } | null;
  error: string | null;
  spotlightCardId: string | null;
  /** UI-only single-card outline; never exported or part of history. */
  soloHighlightCardId: string | null;

  // Actions
  setSessionId(id: string): void;
  applySSEEvent(event: SSEEvent): void;
  dragCard(cardId: string, position: XYPosition): void;
  drawUserLink(sourceCardId: string, targetCardId: string, label: string, category?: RelationshipCategory | null): void;
  pinGhostCard(cardId: string): void;
  dismissGhostCard(cardId: string): void;
  setTurningPoint(cardId: string | null): void;
  addFreeNote(text: string, position: XYPosition): void;
  addAttachedNote(text: string, cardId: string): void;
  updateNoteText(noteId: string, text: string): void;
  moveNote(noteId: string, position: XYPosition): void;
  deleteNote(noteId: string): void;
  undo(): void;
  redo(): void;
  exportJSON(): string;
  importSession(json: string): { noteConversions: string[] };
  setScreen(screen: Screen): void;
  toggleSpotlight(cardId: string): void;
  setSpotlight(cardId: string | null): void;
  toggleSoloHighlight(cardId: string): void;
  reset(): void;
}

function pushHistory(history: BoardSnapshot[], snapshot: BoardSnapshot): BoardSnapshot[] {
  const next = [...history, snapshot];
  if (next.length > HISTORY_MAX) next.shift();
  return next;
}

export const NOTE_MAX_LENGTH = 2000;
export const ATTACHED_NOTE_DEFAULT_OFFSET: XYPosition = { x: 24, y: -24 };

/** Trim-check and truncate note text. Returns null when empty/whitespace-only. */
function normalizeNoteText(text: string): string | null {
  if (typeof text !== "string" || text.trim() === "") return null;
  return text.slice(0, NOTE_MAX_LENGTH);
}

/**
 * Convert every note attached to `cardId` into a free note at card position
 * plus offset. Pure: returns a new notes map; caller applies it in its own set().
 */
function detachNotesForRemovedCard(
  notes: Map<string, Note>,
  card: Card | undefined,
  cardId: string
): Map<string, Note> {
  const next = new Map(notes);
  notes.forEach((note, id) => {
    if (note.card_id !== cardId) return;
    const base = card?.position ?? { x: 0, y: 0 };
    const off = note.offset ?? { x: 0, y: 0 };
    const { offset: _offset, ...rest } = note;
    void _offset;
    next.set(id, {
      ...rest,
      position: { x: base.x + off.x, y: base.y + off.y },
      card_id: null,
    });
  });
  return next;
}

/** Collision-free position for a new card, computed against the cards already on the board. */
function nextPosition(existing: Map<string, Card>, card: Card): XYPosition {
  const others = Array.from(existing.values()).filter((c) => c.id !== card.id);
  const fresh = { ...card, position: undefined } as Card;
  return autoLayout([...others, fresh]).get(card.id) as XYPosition;
}

export const useSessionStore = create<SessionState>((rawSet, get) => {
  // Wrapped setter: persists notes whenever a mutation (including undo/redo)
  // replaces the notes map. reset() and restore use rawSet directly so
  // they never overwrite saved data.
  const set: typeof rawSet = (partial, replace) => {
    const before = get();
    (rawSet as (p: unknown, r?: boolean) => void)(partial, replace);
    const after = get();
    if (after.notes !== before.notes) {
      saveNotes(Array.from(after.notes.values()));
    }
  };

  const restored = loadNotes();

  return {
  sessionId: null,
  cards: new Map(),
  links: new Map(),
  sources: new Map(),
  trail: [],
  turningPoint: null,
  notes: new Map((restored?.notes ?? []).map((n) => [n.id, n] as const)),
  runnerUps: [],
  history: [],
  future: [],
  screen: "home",
  pipelineStep: null,
  pipelineMessage: null,
  error: null,
  spotlightCardId: null,
  soloHighlightCardId: null,

  setSessionId(id) {
    const loaded = loadNotes();
    if (!loaded) {
      rawSet({ sessionId: id });
      return;
    }
    // Merge restored items under any already-present ones (current wins).
    const state = get();
    const notes = new Map<string, Note>();
    loaded.notes.forEach((n) => notes.set(n.id, n));
    state.notes.forEach((n, k) => notes.set(k, n));
    rawSet({ sessionId: id, notes });
  },

  applySSEEvent(event) {
    set((state) => {
      switch (event.type) {
        case "pipeline.step":
          return { pipelineStep: event.data.step };

        case "card.added": {
          const card = { ...event.data, position: event.data.position ?? nextPosition(state.cards, event.data) };
          const cards = new Map(state.cards);
          cards.set(card.id, card);
          return { cards };
        }

        case "card.ghost": {
          const card = {
            ...event.data,
            is_ghost: true,
            position: event.data.position ?? nextPosition(state.cards, event.data),
          };
          const cards = new Map(state.cards);
          cards.set(card.id, card);
          return { cards };
        }

        case "card.image": {
          const existing = state.cards.get(event.data.card_id);
          if (!existing) return {};
          if (JSON.stringify(existing.image) === JSON.stringify(event.data.image)) {
            return {};
          }
          const cards = new Map(state.cards);
          cards.set(existing.id, { ...existing, image: event.data.image });
          return { cards };
        }

        case "link.added": {
          const links = new Map(state.links);
          links.set(event.data.id, event.data);
          return { links };
        }

        case "turning_point.identified":
          return {
            turningPoint: event.data.turning_point,
            runnerUps: event.data.runner_ups,
          };

        case "pipeline.complete": {
          const result: PipelineResult = event.data;
          const cards = new Map<string, Card>();
          const layout = autoLayout(result.cards);
          result.cards.forEach((c) => cards.set(c.id, { ...c, position: layout.get(c.id) }));
          const links = new Map<string, StringLink>();
          result.links.forEach((l) => links.set(l.id, l));
          const sources = new Map<string, Source>();
          result.sources.forEach((s) => sources.set(s.id, s));
          return {
            cards,
            links,
            sources,
            trail: result.trail,
            turningPoint: result.turning_point,
            runnerUps: result.runner_ups,
            screen: "board",
            pipelineStep: null,
          };
        }

        case "pipeline.message": {
          const n = event.data.failed_or_empty_count;
          return {
            pipelineMessage: {
              message: String(event.data.message ?? ""),
              failedOrEmptyCount: typeof n === "number" && Number.isFinite(n) ? n : 0,
            },
          };
        }
        case "pipeline.error":
          return { error: event.data.message, pipelineStep: null };

        default:
          return {};
      }
    });
  },

  dragCard(cardId, position) {
    set((state) => {
      const history = pushHistory(state.history, cloneSnapshot(state));
      const cards = new Map(state.cards);
      const card = cards.get(cardId);
      if (!card) return { history, future: [] };
      cards.set(cardId, { ...card, position });
      return { cards, history, future: [] };
    });
  },

  drawUserLink(sourceCardId, targetCardId, label, category = null) {
    set((state) => {
      const history = pushHistory(state.history, cloneSnapshot(state));
      const id = `user-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const link: StringLink = {
        id,
        source_card_id: sourceCardId,
        target_card_id: targetCardId,
        label,
        source_id: "",
        is_user_guess: true,
        category,
      };
      const links = new Map(state.links);
      links.set(id, link);
      return { links, history, future: [] };
    });
  },

  pinGhostCard(cardId) {
    set((state) => {
      const history = pushHistory(state.history, cloneSnapshot(state));
      const cards = new Map(state.cards);
      const card = cards.get(cardId);
      if (!card) return { history, future: [] };
      cards.set(cardId, { ...card, is_ghost: false });
      return { cards, history, future: [] };
    });
  },

  dismissGhostCard(cardId) {
    set((state) => {
      const history = pushHistory(state.history, cloneSnapshot(state));
      const cards = new Map(state.cards);
      const removed = cards.get(cardId);
      cards.delete(cardId);
      const notes = detachNotesForRemovedCard(state.notes, removed, cardId);
      return { cards, notes, history, future: [] };
    });
  },

  addFreeNote(text, position) {
    set((state) => {
      const clean = normalizeNoteText(text);
      if (clean === null) return {};
      const history = pushHistory(state.history, cloneSnapshot(state));
      const id = `note-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const note: Note = {
        id,
        text: clean,
        position: { ...position },
        created_at: new Date().toISOString(),
        card_id: null,
        is_user_written: true,
      };
      const notes = new Map(state.notes);
      notes.set(id, note);
      return { notes, history, future: [] };
    });
  },

  addAttachedNote(text, cardId) {
    set((state) => {
      const clean = normalizeNoteText(text);
      const card = state.cards.get(cardId);
      if (clean === null || !card) return {};
      const history = pushHistory(state.history, cloneSnapshot(state));
      const id = `note-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const offset = { ...ATTACHED_NOTE_DEFAULT_OFFSET };
      const note: Note = {
        id,
        text: clean,
        position: { x: (card.position?.x ?? 0) + offset.x, y: (card.position?.y ?? 0) + offset.y },
        offset,
        created_at: new Date().toISOString(),
        card_id: cardId,
        is_user_written: true,
      };
      const notes = new Map(state.notes);
      notes.set(id, note);
      return { notes, history, future: [] };
    });
  },

  updateNoteText(noteId, text) {
    set((state) => {
      const note = state.notes.get(noteId);
      const clean = normalizeNoteText(text);
      if (!note || clean === null) return {};
      const history = pushHistory(state.history, cloneSnapshot(state));
      const notes = new Map(state.notes);
      notes.set(noteId, { ...note, text: clean });
      return { notes, history, future: [] };
    });
  },

  moveNote(noteId, position) {
    set((state) => {
      const note = state.notes.get(noteId);
      if (!note) return {};
      const history = pushHistory(state.history, cloneSnapshot(state));
      const notes = new Map(state.notes);
      const card = note.card_id ? state.cards.get(note.card_id) : undefined;
      if (card) {
        // Attached note: position is absolute; store the offset from the card.
        notes.set(noteId, {
          ...note,
          position: { ...position },
          offset: { x: position.x - (card.position?.x ?? 0), y: position.y - (card.position?.y ?? 0) },
        });
      } else {
        notes.set(noteId, { ...note, position: { ...position } });
      }
      return { notes, history, future: [] };
    });
  },

  deleteNote(noteId) {
    set((state) => {
      if (!state.notes.has(noteId)) return {};
      const history = pushHistory(state.history, cloneSnapshot(state));
      const notes = new Map(state.notes);
      notes.delete(noteId);
      return { notes, history, future: [] };
    });
  },

  setTurningPoint(cardId) {
    set((state) => {
      const history = pushHistory(state.history, cloneSnapshot(state));
      const cards = new Map(state.cards);

      // Clear existing turning point visual state.
      cards.forEach((card, id) => {
        if (card.is_turning_point) {
          cards.set(id, { ...card, is_turning_point: false });
        }
      });

      if (cardId) {
        const card = cards.get(cardId);
        if (card) {
          cards.set(cardId, { ...card, is_turning_point: true });
        }
      }

      const turningPoint = cardId
        ? { card_id: cardId, explanation: state.turningPoint?.explanation ?? "", source_id: state.turningPoint?.source_id ?? "" }
        : null;

      return { cards, turningPoint, history, future: [] };
    });
  },

  undo() {
    set((state) => {
      if (state.history.length === 0) return {};
      const history = [...state.history];
      const snapshot = history.pop()!;
      const future = [...state.future, cloneSnapshot(state)];
      if (future.length > HISTORY_MAX) future.shift();
      return {
        cards: snapshot.cards,
        links: snapshot.links,
        trail: snapshot.trail,
        turningPoint: snapshot.turningPoint,
        notes: snapshot.notes,
        history,
        future,
      };
    });
  },

  redo() {
    set((state) => {
      if (state.future.length === 0) return {};
      const future = [...state.future];
      const snapshot = future.pop()!;
      const history = pushHistory(state.history, cloneSnapshot(state));
      return {
        cards: snapshot.cards,
        links: snapshot.links,
        trail: snapshot.trail,
        turningPoint: snapshot.turningPoint,
        notes: snapshot.notes,
        history,
        future,
      };
    });
  },

  exportJSON() {
    const state = get();
    return exportJSON({
      cards: state.cards,
      links: state.links,
      sources: state.sources,
      notes: state.notes,
    });
  },

  importSession(json) {
    // Parse and validate fully before touching state; throws on bad input.
    const { payload, noteConversions } = importJSON(json);
    const cards = new Map(payload.cards.map((c) => [c.id, c] as const));
    const tp = payload.cards.find((c) => c.is_turning_point);
    set({
      cards,
      links: new Map(payload.links.map((l) => [l.id, l] as const)),
      sources: new Map(payload.sources.map((s) => [s.id, s] as const)),
      notes: new Map(payload.notes.map((n) => [n.id, n] as const)),
      trail: [],
      turningPoint: tp ? { card_id: tp.id, explanation: "", source_id: tp.source_id } : null,
      runnerUps: [],
      history: [],
      future: [],
      spotlightCardId: null,
      soloHighlightCardId: null,
    });
    return { noteConversions };
  },

  setScreen(screen) {
    set({ screen });
  },

  toggleSpotlight(cardId) {
    set((state) => ({
      spotlightCardId: state.spotlightCardId === cardId ? null : cardId,
      soloHighlightCardId: null,
    }));
  },

  setSpotlight(cardId) {
    set({ spotlightCardId: cardId, soloHighlightCardId: null });
  },

  toggleSoloHighlight(cardId) {
    set((state) => ({
      soloHighlightCardId: state.soloHighlightCardId === cardId ? null : cardId,
      spotlightCardId: null,
    }));
  },

  reset() {
    rawSet({
      sessionId: null,
      cards: new Map(),
      links: new Map(),
      sources: new Map(),
      trail: [],
      turningPoint: null,
      notes: new Map(),
      runnerUps: [],
      history: [],
      future: [],
      screen: "home",
      pipelineStep: null,
      pipelineMessage: null,
      error: null,
      spotlightCardId: null,
      soloHighlightCardId: null,
    });
  },
  };
});

// ---------------------------------------------------------------------------
// Selectors
// ---------------------------------------------------------------------------

export function selectDimmedCardIds(state: SessionState): Set<string> {
  if (!state.spotlightCardId) return new Set();
  const spotlightId = state.spotlightCardId;
  const connectedIds = new Set<string>([spotlightId]);

  state.links.forEach((link) => {
    if (link.source_card_id === spotlightId || link.target_card_id === spotlightId) {
      connectedIds.add(link.source_card_id);
      connectedIds.add(link.target_card_id);
    }
  });

  const dimmed = new Set<string>();
  state.cards.forEach((_, id) => {
    if (!connectedIds.has(id)) dimmed.add(id);
  });
  return dimmed;
}

export function selectTimelineCards(state: SessionState): Card[] {
  return Array.from(state.cards.values())
    .filter((c) => c.type === "event" && c.date)
    .sort((a, b) => {
      const da = a.date ?? "";
      const db = b.date ?? "";
      return da < db ? -1 : da > db ? 1 : 0;
    });
}

export function selectFilteredCardIds(
  state: SessionState,
  query: string,
  typeFilter: string | null
): Set<string> {
  const q = query.toLowerCase();
  const result = new Set<string>();
  state.cards.forEach((card) => {
    const matchesType = !typeFilter || card.type === typeFilter;
    const matchesQuery =
      !q ||
      card.title.toLowerCase().includes(q) ||
      (card.body ?? "").toLowerCase().includes(q);
    if (matchesType && matchesQuery) result.add(card.id);
  });
  return result;
}

/** Cards matching a non-empty query (title/body, case-insensitive) and the type filter, in store order. */
export function selectSearchResults(
  state: Pick<SessionState, "cards">,
  query: string,
  typeFilter: string | null
): Card[] {
  if (query.length === 0) return [];
  const q = query.toLowerCase();
  const result: Card[] = [];
  state.cards.forEach((card) => {
    if (typeFilter && card.type !== typeFilter) return;
    if (card.title.toLowerCase().includes(q) || (card.body ?? "").toLowerCase().includes(q)) {
      result.push(card);
    }
  });
  return result;
}
