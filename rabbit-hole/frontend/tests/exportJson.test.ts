/**
 * Property test for exportJSON (Property 21).
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import * as fc from "fast-check";
import { exportJSON } from "../src/lib/exportJson";
import type { Card, Source, StringLink } from "../src/types";

function makeCard(id: string): Card {
  return {
    id,
    type: "event",
    title: `Event ${id}`,
    body: null,
    date: "2024-01-01",
    source_id: `src-${id}`,
    is_turning_point: false,
    is_ghost: false,
  };
}

function makeSource(id: string, url: string): Source {
  return { id, url, excerpt: "excerpt text", publication_date: null };
}

function makeLink(id: string, src: string, tgt: string): StringLink {
  return {
    id,
    source_card_id: src,
    target_card_id: tgt,
    label: "related to",
    source_id: `src-${id}`,
    is_user_guess: false,
  };
}

describe("Property 21: JSON export is complete and requires no network request", () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it("exported JSON contains all card ids, link ids, and source URLs", () => {
    fc.assert(
      fc.property(
        fc.array(fc.string({ minLength: 3, maxLength: 10 }), { minLength: 1, maxLength: 10 }),
        fc.array(fc.string({ minLength: 3, maxLength: 10 }), { minLength: 1, maxLength: 5 }),
        (cardIds, linkIds) => {
          const cards = new Map(cardIds.map((id) => [id, makeCard(id)]));
          const sources = new Map(cardIds.map((id) => [`src-${id}`, makeSource(`src-${id}`, `https://example.com/${id}`)]));
          const links = new Map(linkIds.map((id) => [
            id,
            makeLink(id, cardIds[0], cardIds[Math.min(1, cardIds.length - 1)]),
          ]));

          const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Should not call fetch"));

          const json = exportJSON({ cards, sources, links });
          const parsed = JSON.parse(json);

          // All card ids present
          cardIds.forEach((id) => {
            expect(parsed.cards.map((c: Card) => c.id)).toContain(id);
          });

          // All link ids present
          linkIds.forEach((id) => {
            expect(parsed.links.map((l: StringLink) => l.id)).toContain(id);
          });

          // All source URLs present
          cardIds.forEach((id) => {
            expect(parsed.sources.map((s: Source) => s.url)).toContain(`https://example.com/${id}`);
          });

          // fetch was not called
          expect(fetchSpy).not.toHaveBeenCalled();
        }
      ),
      { numRuns: 100 }
    );
  });
});
