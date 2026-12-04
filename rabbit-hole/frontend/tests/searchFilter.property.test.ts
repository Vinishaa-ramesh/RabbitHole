/**
 * Property 16: Search filter highlights exactly the matching cards
 * **Validates: Requirements 5.10**
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { selectFilteredCardIds, selectSearchResults, type SessionState } from "../src/store/sessionStore";
import type { Card } from "../src/types";

const TYPES = ["story", "person", "organization", "event", "quote", "document", "question"] as const;

// Small alphabet with mixed case so matches and case differences occur often.
const text = fc.stringOf(fc.constantFrom("a", "b", "A", "B", " ", "c"), { maxLength: 8 });

const cardsArb = fc
  .array(
    fc.record({
      type: fc.constantFrom(...TYPES),
      title: text,
      body: fc.option(text, { nil: null }),
    }),
    { maxLength: 15 }
  )
  .map((rows) =>
    rows.map((r, i): Card => ({
      id: `c${i}`,
      type: r.type,
      title: r.title,
      body: r.body,
      date: null,
      source_id: "s1",
      is_turning_point: false,
      is_ghost: false,
    }))
  );

const stateOf = (cards: Card[]) =>
  ({ cards: new Map(cards.map((c) => [c.id, c])) }) as unknown as SessionState;

describe("Property 16: search filter highlights exactly matching cards", () => {
  it("highlighted set equals cards whose title or body contains the query (case-insensitive)", () => {
    fc.assert(
      fc.property(cardsArb, text.filter((q) => q.length > 0), (cards, query) => {
        const result = selectFilteredCardIds(stateOf(cards), query, null);
        const q = query.toLowerCase();
        const expected = new Set(
          cards
            .filter((c) => c.title.toLowerCase().includes(q) || (c.body ?? "").toLowerCase().includes(q))
            .map((c) => c.id)
        );
        expect(result).toEqual(expected);
      }),
      { numRuns: 200 }
    );
  });

  it("matches regardless of the case of the query", () => {
    const cards = [{ ...base("a"), title: "Alpha Corp" }, { ...base("b"), title: "Beta", body: "about ALPHA" }, { ...base("c"), title: "Gamma" }];
    expect(selectFilteredCardIds(stateOf(cards), "aLpHa", null)).toEqual(new Set(["a", "b"]));
  });
});

function base(id: string): Card {
  return { id, type: "event", title: "", body: null, date: null, source_id: "s1", is_turning_point: false, is_ghost: false };
}

describe("selectSearchResults (refinement 2.1)", () => {
  it("equals the cards matching query and type, in store order; empty query returns none", () => {
    fc.assert(
      fc.property(cardsArb, text, fc.option(fc.constantFrom(...TYPES), { nil: null }), (cards, query, type) => {
        const results = selectSearchResults(stateOf(cards), query, type);
        if (query.length === 0) {
          expect(results).toEqual([]);
          return;
        }
        const q = query.toLowerCase();
        const expected = cards.filter(
          (c) =>
            (type === null || c.type === type) &&
            (c.title.toLowerCase().includes(q) || (c.body ?? "").toLowerCase().includes(q))
        );
        expect(results.map((c) => c.id)).toEqual(expected.map((c) => c.id));
      }),
      { numRuns: 100 }
    );
  });
});
