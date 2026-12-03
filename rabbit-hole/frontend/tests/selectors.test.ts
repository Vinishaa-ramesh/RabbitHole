/**
 * Property tests for board selectors.
 *
 * Property 14: Spotlight mode dims exactly non-adjacent cards
 * Property 15: Timeline strip is in non-decreasing chronological order
 * Property 16: Search filter highlights exactly the matching cards
 */

import { describe, it, expect, beforeEach } from "vitest";
import * as fc from "fast-check";
import {
  useSessionStore,
  selectDimmedCardIds,
  selectTimelineCards,
  selectFilteredCardIds,
} from "../src/store/sessionStore";
import type { Card } from "../src/types";

function makeCard(id: string, overrides: Partial<Card> = {}): Card {
  return {
    id,
    type: "event",
    title: `Event ${id}`,
    body: null,
    date: "2024-01-01",
    source_id: "src-1",
    is_turning_point: false,
    is_ghost: false,
    ...overrides,
  };
}

describe("Property 14: Spotlight mode dims exactly non-adjacent cards", () => {
  beforeEach(() => { useSessionStore.getState().reset(); });

  it("dimmedCardIds equals exactly the set of cards with no link to spotlight card", () => {
    fc.assert(
      fc.property(
        fc.array(fc.string({ minLength: 3, maxLength: 8 }), { minLength: 2, maxLength: 8 }),
        (ids) => {
          useSessionStore.getState().reset();
          const uniqueIds = [...new Set(ids)];
          if (uniqueIds.length < 2) return;

          uniqueIds.forEach((id) => {
            useSessionStore.getState().applySSEEvent({ type: "card.added", data: makeCard(id) });
          });

          const spotlightId = uniqueIds[0];
          const connectedId = uniqueIds[1];

          useSessionStore.getState().drawUserLink(spotlightId, connectedId, "connected");
          useSessionStore.getState().toggleSpotlight(spotlightId);

          const state = useSessionStore.getState();
          const dimmed = selectDimmedCardIds(state);

          // The spotlight card itself is not dimmed.
          expect(dimmed.has(spotlightId)).toBe(false);
          // A directly connected card is not dimmed.
          expect(dimmed.has(connectedId)).toBe(false);
          // All other cards are dimmed.
          uniqueIds.slice(2).forEach((id) => {
            expect(dimmed.has(id)).toBe(true);
          });
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe("Property 15: Timeline strip is in non-decreasing chronological order", () => {
  beforeEach(() => { useSessionStore.getState().reset(); });

  it("event cards are sorted by date in the timeline selector", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            id: fc.string({ minLength: 3, maxLength: 8 }),
            year: fc.integer({ min: 2000, max: 2024 }),
            month: fc.integer({ min: 1, max: 12 }),
          }),
          { minLength: 2, maxLength: 8 }
        ),
        (entries) => {
          useSessionStore.getState().reset();
          const seen = new Set<string>();
          entries.forEach(({ id, year, month }) => {
            if (seen.has(id)) return;
            seen.add(id);
            const date = `${year}-${String(month).padStart(2, "0")}-01`;
            useSessionStore.getState().applySSEEvent({
              type: "card.added",
              data: makeCard(id, { type: "event", date }),
            });
          });

          const state = useSessionStore.getState();
          const timeline = selectTimelineCards(state);

          for (let i = 1; i < timeline.length; i++) {
            const prev = timeline[i - 1].date ?? "";
            const curr = timeline[i].date ?? "";
            expect(prev <= curr).toBe(true);
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe("Property 16: Search filter highlights exactly the matching cards", () => {
  beforeEach(() => { useSessionStore.getState().reset(); });

  it("highlights exactly cards whose title or body contains the query (case-insensitive)", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            id: fc.string({ minLength: 3, maxLength: 8 }),
            title: fc.string({ minLength: 3, maxLength: 30 }),
          }),
          { minLength: 1, maxLength: 8 }
        ),
        fc.string({ minLength: 2, maxLength: 8 }),
        (entries, query) => {
          useSessionStore.getState().reset();
          const seen = new Set<string>();
          entries.forEach(({ id, title }) => {
            if (seen.has(id)) return;
            seen.add(id);
            useSessionStore.getState().applySSEEvent({
              type: "card.added",
              data: makeCard(id, { title }),
            });
          });

          const state = useSessionStore.getState();
          const highlighted = selectFilteredCardIds(state, query, null);

          state.cards.forEach((card) => {
            const matches =
              card.title.toLowerCase().includes(query.toLowerCase()) ||
              (card.body ?? "").toLowerCase().includes(query.toLowerCase());
            if (matches) {
              expect(highlighted.has(card.id)).toBe(true);
            } else {
              expect(highlighted.has(card.id)).toBe(false);
            }
          });
        }
      ),
      { numRuns: 150 }
    );
  });
});
