/**
 * Property 21: JSON export is complete and requires no network request.
 * Exercises the store's exportJSON action.
 *
 * **Validates: Requirements 7.6, 9.1**
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as fc from "fast-check";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card, Source, StringLink } from "../src/types";

const cardArb = fc.record({
  id: fc.uuid(),
  type: fc.constantFrom("person", "org", "event", "document", "quote", "story", "question"),
  title: fc.string({ maxLength: 30 }),
  body: fc.option(fc.string({ maxLength: 50 }), { nil: null }),
  date: fc.option(fc.constantFrom("2020-01-01", "2024-06-30"), { nil: null }),
  source_id: fc.uuid(),
  is_turning_point: fc.boolean(),
  is_ghost: fc.boolean(),
}) as unknown as fc.Arbitrary<Card>;

const sourceArb = fc.record({
  id: fc.uuid(),
  url: fc.webUrl(),
  excerpt: fc.string({ maxLength: 50 }),
  publication_date: fc.option(fc.constantFrom("2020-01-01", "2024-06-30"), { nil: null }),
}) as unknown as fc.Arbitrary<Source>;

const boardArb = fc
  .record({
    cards: fc.array(cardArb, { maxLength: 10 }),
    sources: fc.array(sourceArb, { maxLength: 10 }),
    linkIds: fc.array(fc.uuid(), { maxLength: 10 }),
    guesses: fc.array(fc.boolean(), { maxLength: 10 }),
  })
  .map(({ cards, sources, linkIds, guesses }) => {
    const links: StringLink[] = linkIds.map((id, i) => ({
      id,
      source_card_id: cards[0]?.id ?? "a",
      target_card_id: cards[cards.length - 1]?.id ?? "b",
      label: "related to",
      source_id: sources[0]?.id ?? "",
      is_user_guess: guesses[i] ?? false,
    }));
    return { cards, sources, links };
  });

describe("Property 21: store exportJSON completeness, no network", () => {
  beforeEach(() => {
    // jsdom lacks object URLs; stub the download side effect.
    (URL as any).createObjectURL = vi.fn(() => "blob:mock");
    (URL as any).revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    useSessionStore.getState().reset();
  });

  it("contains all card ids, link ids and source URLs and makes no HTTP call", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("no network"));
    const xhrSpy = vi.spyOn(XMLHttpRequest.prototype, "open");

    fc.assert(
      fc.property(boardArb, ({ cards, sources, links }) => {
        useSessionStore.setState({
          cards: new Map(cards.map((c) => [c.id, c])),
          sources: new Map(sources.map((s) => [s.id, s])),
          links: new Map(links.map((l) => [l.id, l])),
        });

        const json = useSessionStore.getState().exportJSON();
        const parsed = JSON.parse(json);

        const cardIds = parsed.cards.map((c: Card) => c.id);
        const linkIds = parsed.links.map((l: StringLink) => l.id);
        const urls = parsed.sources.map((s: Source) => s.url);

        cards.forEach((c) => expect(cardIds).toContain(c.id));
        links.forEach((l) => expect(linkIds).toContain(l.id));
        sources.forEach((s) => expect(urls).toContain(s.url));
      }),
      { numRuns: 100 }
    );

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
  });
});
