/**
 * Export/import integrity: after a round trip no Card, Source or link reference
 * is broken.
 * **Validates: Requirements 3.10, 3.12**
 */
import { describe, it, expect, beforeEach } from "vitest";
import * as fc from "fast-check";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card, Source, StringLink } from "../src/types";

const st = () => useSessionStore.getState();

beforeEach(() => {
  localStorage.clear();
  st().reset();
});

describe("export/import reference integrity", () => {
  it("every Card source, link endpoint and link source resolves after a round trip", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 12 }), fc.integer({ min: 1, max: 5 }), (nc, ns) => {
        const sources = new Map<string, Source>(
          Array.from({ length: ns }, (_, i) => [`s${i}`, { id: `s${i}`, url: `https://e.com/${i}`, excerpt: "x", publication_date: null } as Source])
        );
        const cards = new Map<string, Card>(
          Array.from({ length: nc }, (_, i) => [`c${i}`, {
            id: `c${i}`, type: "person", title: `t${i}`, body: null, date: null, source_id: `s${i % ns}`,
            is_turning_point: false, is_ghost: false, position: { x: i, y: i },
          } as Card])
        );
        const links = new Map<string, StringLink>(
          Array.from({ length: nc - 1 }, (_, i) => [`l${i}`, {
            id: `l${i}`, source_card_id: `c${i}`, target_card_id: `c${i + 1}`, label: "x",
            source_id: `s${i % ns}`, is_user_guess: false, evidence_quote: "x",
          } as StringLink])
        );
        st().reset();
        useSessionStore.setState({ cards, links, sources });
        const json = st().exportJSON();
        st().reset();
        st().importSession(json);
        const s = st();
        for (const c of s.cards.values()) expect(s.sources.has(c.source_id)).toBe(true);
        for (const l of s.links.values()) {
          expect(s.cards.has(l.source_card_id)).toBe(true);
          expect(s.cards.has(l.target_card_id)).toBe(true);
          if (!l.is_user_guess) expect(s.sources.has(l.source_id as string)).toBe(true);
        }
        expect(s.cards.size).toBe(nc);
      }),
      { numRuns: 40 }
    );
  });
});
