/**
 * Property 9: Dragging a card updates all attached string endpoints.
 * **Validates: Requirements 5.1**
 */
import { describe, it, expect, beforeEach } from "vitest";
import * as fc from "fast-check";
import { useSessionStore } from "../src/store/sessionStore";
import { cardAnchor, deriveEdgeEndpoints } from "../src/lib/boardDerivation";
import type { Card, StringLink } from "../src/types";

const mkCard = (i: number, x: number, y: number): Card => ({
  id: `c${i}`,
  type: "person",
  title: `Card ${i}`,
  body: null,
  date: null,
  source_id: "s1",
  is_turning_point: false,
  is_ghost: false,
  position: { x, y },
});

const scenario = fc
  .integer({ min: 2, max: 8 })
  .chain((n) =>
    fc.record({
      positions: fc.array(
        fc.record({ x: fc.integer({ min: -2000, max: 2000 }), y: fc.integer({ min: -2000, max: 2000 }) }),
        { minLength: n, maxLength: n }
      ),
      pairs: fc.array(fc.tuple(fc.nat(n - 1), fc.nat(n - 1)), { minLength: 1, maxLength: 15 }),
      dragIdx: fc.nat(n - 1),
      delta: fc.record({ dx: fc.integer({ min: -1000, max: 1000 }), dy: fc.integer({ min: -1000, max: 1000 }) }),
    })
  );

describe("Property 9: drag updates attached string endpoints", () => {
  beforeEach(() => useSessionStore.getState().reset());

  it("every link touching the dragged card has endpoints at its new position; others unchanged", () => {
    fc.assert(
      fc.property(scenario, ({ positions, pairs, dragIdx, delta }) => {
        const cards = new Map<string, Card>();
        positions.forEach((p, i) => cards.set(`c${i}`, mkCard(i, p.x, p.y)));
        const links = new Map<string, StringLink>();
        pairs.forEach(([s, t], i) =>
          links.set(`l${i}`, {
            id: `l${i}`,
            source_card_id: `c${s}`,
            target_card_id: `c${t}`,
            label: "x",
            source_id: "s1",
            is_user_guess: false,
          })
        );
        useSessionStore.setState({ cards, links });

        const dragId = `c${dragIdx}`;
        const before = deriveEdgeEndpoints(useSessionStore.getState().cards, links);
        const start = positions[dragIdx];
        const newPos = { x: start.x + delta.dx, y: start.y + delta.dy };
        useSessionStore.getState().dragCard(dragId, newPos);

        const state = useSessionStore.getState();
        const after = deriveEdgeEndpoints(state.cards, state.links);
        const expected = cardAnchor(state.cards.get(dragId)!);

        for (const link of links.values()) {
          const b = before.get(link.id)!;
          const a = after.get(link.id)!;
          if (link.source_card_id === dragId) {
            expect(a.source).toEqual(expected);
            expect(a.source).toEqual({ x: b.source.x + delta.dx, y: b.source.y + delta.dy });
          } else {
            expect(a.source).toEqual(b.source);
          }
          if (link.target_card_id === dragId) {
            expect(a.target).toEqual(expected);
            expect(a.target).toEqual({ x: b.target.x + delta.dx, y: b.target.y + delta.dy });
          } else {
            expect(a.target).toEqual(b.target);
          }
        }
      }),
      { numRuns: 100 }
    );
  });
});
