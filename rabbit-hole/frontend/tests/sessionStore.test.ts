/**
 * Property tests for the Zustand session store.
 *
 * Property 7: Streamed events all appear on the board
 * Property 12: User string creation round-trip
 * Property 13: Undo restores previous board state
 */

import { describe, it, expect, beforeEach } from "vitest";
import * as fc from "fast-check";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card, StringLink, SSEEvent } from "../src/types";

function makeCard(overrides: Partial<Card> = {}): Card {
  return {
    id: `card-${Math.random().toString(36).slice(2)}`,
    type: "event",
    title: "Test Event",
    body: null,
    date: "2024-01-01",
    source_id: "src-1",
    is_turning_point: false,
    is_ghost: false,
    ...overrides,
  };
}

function makeLink(sourceCardId: string, targetCardId: string, overrides: Partial<StringLink> = {}): StringLink {
  return {
    id: `link-${Math.random().toString(36).slice(2)}`,
    source_card_id: sourceCardId,
    target_card_id: targetCardId,
    label: "related to",
    source_id: "src-1",
    is_user_guess: false,
    ...overrides,
  };
}

describe("Property 7: Streamed events all appear on the board", () => {
  beforeEach(() => { useSessionStore.getState().reset(); });

  it("every card.added event results in the card appearing in the store", () => {
    fc.assert(
      fc.property(
        fc.array(fc.string({ minLength: 5, maxLength: 20 }), { minLength: 1, maxLength: 10 }),
        (ids) => {
          useSessionStore.getState().reset();
          const cards = ids.map((id) => makeCard({ id }));
          cards.forEach((card) => {
            useSessionStore.getState().applySSEEvent({ type: "card.added", data: card });
          });
          const storeCards = useSessionStore.getState().cards;
          cards.forEach((card) => {
            expect(storeCards.has(card.id)).toBe(true);
          });
        }
      ),
      { numRuns: 100 }
    );
  });

  it("every link.added event results in the link appearing in the store", () => {
    fc.assert(
      fc.property(
        fc.array(fc.string({ minLength: 5, maxLength: 20 }), { minLength: 1, maxLength: 10 }),
        (ids) => {
          useSessionStore.getState().reset();
          const cardA = makeCard({ id: "card-a" });
          const cardB = makeCard({ id: "card-b" });
          useSessionStore.getState().applySSEEvent({ type: "card.added", data: cardA });
          useSessionStore.getState().applySSEEvent({ type: "card.added", data: cardB });

          const links = ids.map((id) => makeLink("card-a", "card-b", { id }));
          links.forEach((link) => {
            useSessionStore.getState().applySSEEvent({ type: "link.added", data: link });
          });

          const storeLinks = useSessionStore.getState().links;
          links.forEach((link) => {
            expect(storeLinks.has(link.id)).toBe(true);
          });
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe("Property 12: User string creation round-trip", () => {
  beforeEach(() => { useSessionStore.getState().reset(); });

  it("drawUserLink creates a StringLink with is_user_guess=true and correct endpoints", () => {
    fc.assert(
      fc.property(
        fc.tuple(
          fc.string({ minLength: 5, maxLength: 20 }),
          fc.string({ minLength: 5, maxLength: 20 }),
          fc.string({ minLength: 1, maxLength: 50 }),
        ).filter(([a, b]) => a !== b),
        ([srcId, tgtId, label]) => {
          useSessionStore.getState().reset();
          useSessionStore.getState().drawUserLink(srcId, tgtId, label);
          const links = Array.from(useSessionStore.getState().links.values());
          const userLink = links.find(
            (l) => l.source_card_id === srcId && l.target_card_id === tgtId
          );
          expect(userLink).toBeDefined();
          expect(userLink!.is_user_guess).toBe(true);
          expect(userLink!.label).toBe(label);
        }
      ),
      { numRuns: 200 }
    );
  });
});

describe("Property 13: Undo restores previous board state", () => {
  beforeEach(() => { useSessionStore.getState().reset(); });

  it("after dragCard + undo, the card position is restored", () => {
    const card = makeCard({ id: "card-drag", position: { x: 0, y: 0 } });
    useSessionStore.getState().applySSEEvent({ type: "card.added", data: card });

    const before = useSessionStore.getState().cards.get("card-drag")!.position;
    useSessionStore.getState().dragCard("card-drag", { x: 999, y: 999 });
    useSessionStore.getState().undo();

    const after = useSessionStore.getState().cards.get("card-drag")!.position;
    // Position before and after undo should match the pre-drag state.
    expect(after).toEqual(before);
  });

  it("after drawUserLink + undo, the link is removed", () => {
    useSessionStore.getState().reset();
    const linksBefore = useSessionStore.getState().links.size;
    useSessionStore.getState().drawUserLink("a", "b", "test");
    expect(useSessionStore.getState().links.size).toBe(linksBefore + 1);
    useSessionStore.getState().undo();
    expect(useSessionStore.getState().links.size).toBe(linksBefore);
  });
});
