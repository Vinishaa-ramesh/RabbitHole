/**
 * Property 18: Turning point switch transfers visual state
 *
 * **Validates: Requirements 6.5, 6.6**
 */

import { describe, it, expect, beforeEach } from "vitest";
import * as fc from "fast-check";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { useSessionStore } from "../src/store/sessionStore";
import { EventCard } from "../src/components/board/cards/EventCard";
import { COLORS } from "../src/components/board/cards/cardStyles";
import type { Card } from "../src/types";

function makeCard(id: string): Card {
  return {
    id,
    type: "event",
    title: `Event ${id}`,
    body: null,
    date: "2024-01-01",
    source_id: "src-1",
    is_turning_point: false,
    is_ghost: false,
  };
}

// Render a card exactly as the board does and report glow / stamp presence.
function visual(card: Card): { glow: boolean; stamp: boolean } {
  const html = renderToStaticMarkup(
    createElement(EventCard as any, { data: { card } })
  );
  return {
    glow: html.includes("box-shadow") && html.toLowerCase().includes(COLORS.amber.toLowerCase().replace("#", "")) ,
    stamp: html.includes("TURNING POINT"),
  };
}

function seed(n: number, initial: number) {
  const cards = new Map<string, Card>();
  for (let i = 0; i < n; i++) cards.set(`c${i}`, makeCard(`c${i}`));
  useSessionStore.getState().reset();
  useSessionStore.setState({ cards });
  useSessionStore.getState().setTurningPoint(`c${initial}`);
}

const scenarioArb = fc.integer({ min: 2, max: 10 }).chain((n) =>
  fc.record({
    n: fc.constant(n),
    first: fc.integer({ min: 0, max: n - 1 }),
    next: fc.integer({ min: 0, max: n - 1 }),
  })
);

describe("Property 18: Turning point switch transfers visual state", () => {
  beforeEach(() => {
    useSessionStore.getState().reset();
  });

  it("switching moves glow and stamp from the previous card to the new one", () => {
    fc.assert(
      fc.property(scenarioArb, ({ n, first, next }) => {
        seed(n, first);
        useSessionStore.getState().setTurningPoint(`c${next}`);
        const { cards, turningPoint } = useSessionStore.getState();

        expect(turningPoint?.card_id).toBe(`c${next}`);
        for (const [id, card] of cards) {
          const v = visual(card);
          const expected = id === `c${next}`;
          expect(card.is_turning_point).toBe(expected);
          expect(v.glow).toBe(expected);
          expect(v.stamp).toBe(expected);
        }
      }),
      { numRuns: 50 }
    );
  });

  it("removing the turning point leaves no card with glow or stamp", () => {
    fc.assert(
      fc.property(scenarioArb, ({ n, first }) => {
        seed(n, first);
        useSessionStore.getState().setTurningPoint(null);
        const { cards, turningPoint } = useSessionStore.getState();

        expect(turningPoint).toBeNull();
        for (const card of cards.values()) {
          const v = visual(card);
          expect(card.is_turning_point).toBe(false);
          expect(v.glow).toBe(false);
          expect(v.stamp).toBe(false);
        }
      }),
      { numRuns: 50 }
    );
  });
});
