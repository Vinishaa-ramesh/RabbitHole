/**
 * Property tests for applySSEEvent (task 11.1).
 */
import { describe, it, expect, beforeEach } from "vitest";
import * as fc from "fast-check";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card, CardType, SSEEvent, StringLink } from "../src/types";

describe("applySSEEvent property tests (11.1)", () => {
  beforeEach(() => {
    useSessionStore.getState().reset();
  });

  const cardTypes: CardType[] = [
    "story", "person", "organization", "event", "quote", "document", "question",
  ];

  const cardEvent = fc
    .record({
      id: fc.uuid(),
      type: fc.constantFrom(...cardTypes),
      title: fc.string({ minLength: 1, maxLength: 40 }),
      source_id: fc.uuid(),
    })
    .map(
      (c): SSEEvent => ({
        type: "card.added",
        data: { ...c, body: null, date: null, is_turning_point: false, is_ghost: false } as Card,
      })
    );

  const linkEvent = fc
    .record({
      id: fc.uuid(),
      source_card_id: fc.uuid(),
      target_card_id: fc.uuid(),
      label: fc.string({ minLength: 1, maxLength: 40 }),
      source_id: fc.uuid(),
    })
    .map(
      (l): SSEEvent => ({
        type: "link.added",
        data: { ...l, is_user_guess: false } as StringLink,
      })
    );

  it("Property 7: every streamed card id and link id appears in the store", () => {
    /** **Validates: Requirements 3.2** */
    fc.assert(
      fc.property(
        fc.array(fc.oneof(cardEvent, linkEvent), { maxLength: 40 }),
        (events) => {
          useSessionStore.getState().reset();
          for (const e of events) useSessionStore.getState().applySSEEvent(e);
          const { cards, links } = useSessionStore.getState();
          for (const e of events) {
            if (e.type === "card.added") expect(cards.has(e.data.id)).toBe(true);
            if (e.type === "link.added") expect(links.has(e.data.id)).toBe(true);
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});
