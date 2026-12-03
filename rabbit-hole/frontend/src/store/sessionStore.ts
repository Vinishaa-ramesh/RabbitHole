/**
 * Zustand session store — all board state lives here.
 */

import { create } from "zustand";
import type {
  Card,
  PipelineResult,
  RunnerUp,
  Source,
  SSEEvent,
  StringLink,
  TurningPoint,
} from "../types";
import { exportJSON } from "../lib/exportJson";

export type Screen = "home" | "building" | "board" | "file";

export interface XYPosition {
  x: number;
  y: number;
}

export interface BoardSnapshot {
  cards: Map<string, Card>;
  links: Map<string, StringLink>;
  trail: string[];
  turningPoint: TurningPoint | null;
}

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
  };
}

export interface SessionState {
  sessionId: string | null;
  cards: Map<string, Card>;
  links: Map<string, StringLink>;
  sources: Map<string, Source>;
  trail: string[];
  turningPoint: TurningPoint | null;
  runnerUps: RunnerUp[];
  history: BoardSnapshot[];
  screen: Screen;
  pipelineStep: string | null;
  error: string | null;
  spotlightCardId: string | null;

  // Actions
  setSessionId(id: string): void;
  applySSEEvent(event: SSEEvent): void;
  dragCard(cardId: string, position: XYPosition): void;
  drawUserLink(sourceCardId: string, targetCardId: string, label: string): void;
  pinGhostCard(cardId: string): void;
  dismissGhostCard(cardId: string): void;
  setTurningPoint(cardId: string | null): void;
  undo(): void;
  exportJSON(): string;
  setScreen(screen: Screen): void;
  toggleSpotlight(cardId: string): void;
  reset(): void;
}

function pushHistory(history: BoardSnapshot[], snapshot: BoardSnapshot): BoardSnapshot[] {
  const next = [...history, snapshot];
  if (next.length > HISTORY_MAX) next.shift();
  return next;
}

/** Auto-assign a grid position for newly added cards. */
let _cardIndex = 0;
function nextPosition(): XYPosition {
  _cardIndex += 1;
  const col = (_cardIndex - 1) % 5;
  const row = Math.floor((_cardIndex - 1) / 5);
  return { x: 80 + col * 260, y: 80 + row * 220 };
}

export const useSessionStore = create<SessionState>((set, get) => ({
  sessionId: null,
  cards: new Map(),
  links: new Map(),
  sources: new Map(),
  trail: [],
  turningPoint: null,
  runnerUps: [],
  history: [],
  screen: "home",
  pipelineStep: null,
  error: null,
  spotlightCardId: null,

  setSessionId(id) {
    set({ sessionId: id });
  },

  applySSEEvent(event) {
    set((state) => {
      switch (event.type) {
        case "pipeline.step":
          return { pipelineStep: event.data.step };

        case "card.added": {
          const card = { ...event.data, position: nextPosition() };
          const cards = new Map(state.cards);
          cards.set(card.id, card);
          return { cards };
        }

        case "card.ghost": {
          const card = { ...event.data, is_ghost: true, position: nextPosition() };
          const cards = new Map(state.cards);
          cards.set(card.id, card);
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
          result.cards.forEach((c) =>
            cards.set(c.id, { ...c, position: nextPosition() })
          );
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
      if (!card) return { history };
      cards.set(cardId, { ...card, position });
      return { cards, history };
    });
  },

  drawUserLink(sourceCardId, targetCardId, label) {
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
      };
      const links = new Map(state.links);
      links.set(id, link);
      return { links, history };
    });
  },

  pinGhostCard(cardId) {
    set((state) => {
      const history = pushHistory(state.history, cloneSnapshot(state));
      const cards = new Map(state.cards);
      const card = cards.get(cardId);
      if (!card) return { history };
      cards.set(cardId, { ...card, is_ghost: false });
      return { cards, history };
    });
  },

  dismissGhostCard(cardId) {
    set((state) => {
      const history = pushHistory(state.history, cloneSnapshot(state));
      const cards = new Map(state.cards);
      cards.delete(cardId);
      return { cards, history };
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

      return { cards, turningPoint, history };
    });
  },

  undo() {
    set((state) => {
      if (state.history.length === 0) return {};
      const history = [...state.history];
      const snapshot = history.pop()!;
      return {
        cards: snapshot.cards,
        links: snapshot.links,
        trail: snapshot.trail,
        turningPoint: snapshot.turningPoint,
        history,
      };
    });
  },

  exportJSON() {
    const state = get();
    return exportJSON({
      cards: state.cards,
      links: state.links,
      sources: state.sources,
    });
  },

  setScreen(screen) {
    set({ screen });
  },

  toggleSpotlight(cardId) {
    set((state) => ({
      spotlightCardId: state.spotlightCardId === cardId ? null : cardId,
    }));
  },

  reset() {
    _cardIndex = 0;
    set({
      sessionId: null,
      cards: new Map(),
      links: new Map(),
      sources: new Map(),
      trail: [],
      turningPoint: null,
      runnerUps: [],
      history: [],
      screen: "home",
      pipelineStep: null,
      error: null,
      spotlightCardId: null,
    });
  },
}));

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
