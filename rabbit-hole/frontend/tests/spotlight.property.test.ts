/**
 * Property 14: Spotlight mode dims exactly non-adjacent cards
 *
 * **Validates: Requirements 5.8**
 */

import { describe, it, expect, beforeEach } from "vitest";
import * as fc from "fast-check";
import { useSessionStore, selectDimmedCardIds } from "../src/store/sessionStore";
import type { Card, StringLink } from "../src/types";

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

// A graph of n cards (ids c0..cn-1), arbitrary links (including self-links,
// duplicates, and both directions), and a selected card index.
const graphArb = fc
  .integer({ min: 1, max: 12 })
  .chain((n) =>
    fc.record({
      n: fc.constant(n),
      edges: fc.array(
        fc.tuple(fc.integer({ min: 0, max: n - 1 }), fc.integer({ min: 0, max: n - 1 })),
        { maxLength: 30 }
      ),
      selected: fc.integer({ min: 0, max: n - 1 }),
    })
  );

describe("Property 14: Spotlight mode dims exactly non-adjacent cards", () => {
  beforeEach(() => {
    useSessionStore.getState().reset();
  });

  it("dimmed set equals all cards sharing no link with the selected card; selected and neighbours are not dimmed", () => {
    fc.assert(
      fc.property(graphArb, ({ n, edges, selected }) => {
        const cards = new Map<string, Card>();
        for (let i = 0; i < n; i++) cards.set(`c${i}`, makeCard(`c${i}`));

        const links = new Map<string, StringLink>();
        edges.forEach(([a, b], i) => {
          links.set(`l${i}`, {
            id: `l${i}`,
            source_card_id: `c${a}`,
            target_card_id: `c${b}`,
            label: "rel",
            source_id: "src-1",
            is_user_guess: false,
          });
        });

        const selId = `c${selected}`;
        useSessionStore.setState({ cards, links, spotlightCardId: selId });
        const dimmed = selectDimmedCardIds(useSessionStore.getState());

        // Independent oracle.
        const neighbours = new Set<string>();
        for (const l of links.values()) {
          if (l.source_card_id === selId) neighbours.add(l.target_card_id);
          if (l.target_card_id === selId) neighbours.add(l.source_card_id);
        }
        const expected = new Set<string>();
        for (const id of cards.keys()) {
          if (id !== selId && !neighbours.has(id)) expected.add(id);
        }

        expect(dimmed).toEqual(expected);
        expect(dimmed.has(selId)).toBe(false);
        for (const nb of neighbours) expect(dimmed.has(nb)).toBe(false);
      }),
      { numRuns: 100 }
    );
  });

  it("dims nothing when no card is selected", () => {
    const cards = new Map([["a", makeCard("a")], ["b", makeCard("b")]]);
    useSessionStore.setState({ cards, links: new Map(), spotlightCardId: null });
    expect(selectDimmedCardIds(useSessionStore.getState()).size).toBe(0);
  });
});
