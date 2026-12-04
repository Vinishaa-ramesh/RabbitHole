/**
 * Property 20: Investigation file contains all pipeline sources.
 * Property 22: Every rendered card has a source with URL and excerpt.
 *
 * **Validates: Requirements 7.1, 8.1**
 */
import { describe, it, expect, afterEach } from "vitest";
import * as fc from "fast-check";
import { createElement } from "react";
import { render, cleanup } from "@testing-library/react";
import { FileScreen } from "../src/screens/FileScreen";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card, Source, StringLink, CardType } from "../src/types";
import { collectAllPages } from "./fileScreenPages";

const cardTypes: CardType[] = ["story", "person", "organization", "event", "quote", "document", "question"];
const text = fc.stringMatching(/^[a-z][a-z0-9 ]{0,30}$/);

// A session: non-empty sources; cards/links reference existing source ids.
const sessionArb = fc
  .integer({ min: 1, max: 6 })
  .chain((n) => {
    const sourcesArb = fc.tuple(...Array.from({ length: n }, (_, i) =>
      fc.record({ excerpt: text }).map((r): Source => ({
        id: `src-${i}`,
        url: `https://example.com/article-${i}`,
        excerpt: r.excerpt,
        publication_date: null,
      })),
    ));
    const sid = fc.integer({ min: 0, max: n - 1 }).map((i) => `src-${i}`);
    const cardsArb = fc.array(
      fc.record({
        type: fc.constantFrom(...cardTypes),
        title: text,
        source_id: sid,
        is_ghost: fc.boolean(),
      }),
      { maxLength: 10 },
    ).map((cs): Card[] =>
      cs.map((c, i) => ({
        id: `card-${i}`, type: c.type, title: c.title, body: null, date: null,
        source_id: c.source_id, is_turning_point: false, is_ghost: c.is_ghost,
      })),
    );
    const linksArb = fc.array(fc.record({ label: text, source_id: sid }), { maxLength: 10 }).map((ls): StringLink[] =>
      ls.map((l, i) => ({
        id: `link-${i}`, source_card_id: "card-0", target_card_id: "card-1",
        label: l.label, source_id: l.source_id, is_user_guess: false,
      })),
    );
    return fc.record({ sources: sourcesArb, cards: cardsArb, links: linksArb });
  });

function load(s: { sources: Source[]; cards: Card[]; links: StringLink[] }) {
  useSessionStore.setState({
    cards: new Map(s.cards.map((c) => [c.id, c])),
    links: new Map(s.links.map((l) => [l.id, l])),
    sources: new Map(s.sources.map((x) => [x.id, x])),
    turningPoint: null,
    screen: "file",
  });
}

afterEach(() => cleanup());

describe("Investigation file properties", () => {
  it("Property 20: every source_id referenced by a card or link appears in the file source list", () => {
    fc.assert(
      fc.property(sessionArb, (s) => {
        cleanup();
        load(s);
        render(createElement(FileScreen));
        const container = collectAllPages();
        const listed = new Set(
          Array.from(container.querySelectorAll('[data-testid="file-source"]')).map((e) => e.getAttribute("data-source-id")),
        );
        for (const id of [...s.cards.map((c) => c.source_id), ...s.links.map((l) => l.source_id)]) {
          expect(listed.has(id)).toBe(true);
        }
      }),
      { numRuns: 50 },
    );
  });

  it("Property 22: every rendered card shows a source with non-empty url and excerpt", () => {
    fc.assert(
      fc.property(sessionArb, (s) => {
        cleanup();
        load(s);
        render(createElement(FileScreen));
        const container = collectAllPages();
        const rendered = container.querySelectorAll('[data-testid="file-card"]');
        expect(rendered.length).toBe(s.cards.length);
        rendered.forEach((el) => {
          const href = el.querySelector("a")?.getAttribute("href") ?? "";
          const excerpt = el.querySelector("blockquote")?.textContent ?? "";
          expect(href.length).toBeGreaterThan(0);
          expect(excerpt.trim().length).toBeGreaterThan(0);
        });
      }),
      { numRuns: 50 },
    );
  });
});
