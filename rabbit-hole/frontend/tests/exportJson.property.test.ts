/**
 * Property 21: JSON export is complete and requires no network request
 * (frontend utility, tested directly).
 *
 * **Validates: Requirements 7.6**
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as fc from "fast-check";
import { exportJSON } from "../src/lib/exportJson";
import type { Card, Source, StringLink, CardType } from "../src/types";

const cardTypes: CardType[] = ["story", "person", "organization", "event", "quote", "document", "question"];

const cardArb: fc.Arbitrary<Card> = fc.record({
  id: fc.uuid(),
  type: fc.constantFrom(...cardTypes),
  title: fc.string({ maxLength: 40 }),
  body: fc.option(fc.string({ maxLength: 80 }), { nil: null }),
  date: fc.option(fc.constantFrom("2024-01-01", "2020-05-17", "1999"), { nil: null }),
  source_id: fc.uuid(),
  is_turning_point: fc.boolean(),
  is_ghost: fc.boolean(),
});

const sourceArb: fc.Arbitrary<Source> = fc.record({
  id: fc.uuid(),
  url: fc.webUrl(),
  excerpt: fc.string({ maxLength: 100 }),
  publication_date: fc.option(fc.constantFrom("2024-01-01", "2021-03-09"), { nil: null }),
});

const linkArb: fc.Arbitrary<StringLink> = fc.record({
  id: fc.uuid(),
  source_card_id: fc.uuid(),
  target_card_id: fc.uuid(),
  label: fc.string({ maxLength: 40 }),
  source_id: fc.uuid(),
  is_user_guess: fc.boolean(),
});

const stateArb = fc.record({
  cards: fc.array(cardArb, { maxLength: 15 }),
  links: fc.array(linkArb, { maxLength: 15 }),
  sources: fc.array(sourceArb, { maxLength: 15 }),
});

describe("Property 21: exportJSON completeness and no network (utility)", () => {
  let fetchSpy: { mock: { calls: unknown[][] } };
  let xhrOpenSpy: { mock: { calls: unknown[][] } };
  let xhrSendSpy: { mock: { calls: unknown[][] } };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    fetchSpy = vi.fn(() => Promise.reject(new Error("network call not allowed")));
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    xhrOpenSpy = vi.spyOn(XMLHttpRequest.prototype, "open");
    xhrSendSpy = vi.spyOn(XMLHttpRequest.prototype, "send");
    // Avoid jsdom "navigation not implemented" noise from the download anchor.
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("contains every card id, link id and source URL, and makes no fetch/XHR call", () => {
    fc.assert(
      fc.property(stateArb, (s) => {
        const state = {
          cards: new Map(s.cards.map((c) => [c.id, c])),
          links: new Map(s.links.map((l) => [l.id, l])),
          sources: new Map(s.sources.map((x) => [x.id, x])),
        };

        const json = exportJSON(state);
        const parsed = JSON.parse(json);

        const cardIds = parsed.cards.map((c: Card) => c.id);
        const linkIds = parsed.links.map((l: StringLink) => l.id);
        const urls = parsed.sources.map((x: Source) => x.url);

        for (const id of state.cards.keys()) expect(cardIds).toContain(id);
        for (const id of state.links.keys()) expect(linkIds).toContain(id);
        for (const x of state.sources.values()) expect(urls).toContain(x.url);

        expect(fetchSpy.mock.calls).toHaveLength(0);
        expect(xhrOpenSpy.mock.calls).toHaveLength(0);
        expect(xhrSendSpy.mock.calls).toHaveLength(0);
      }),
      { numRuns: 100 }
    );
  });

  it("exports empty state as valid JSON with empty collections", () => {
    const json = exportJSON({ cards: new Map(), links: new Map(), sources: new Map() });
    expect(JSON.parse(json)).toEqual({ cards: [], links: [], sources: [] });
    expect(fetchSpy.mock.calls).toHaveLength(0);
  });
});
