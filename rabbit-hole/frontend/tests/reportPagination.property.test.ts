/**
 * Report pages partition the input (refinement 2.8).
 * **Validates: Requirements 2.8, 3.10**
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import {
  buildReportPages, CARDS_PER_PAGE, NOTES_PER_PAGE, SOURCES_PER_PAGE, type ReportPage,
} from "../src/lib/reportPagination";
import type { Card, Note, Source, TurningPoint } from "../src/types";

const cards = (n: number): Card[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `c${i}`, type: "person", title: `t${i}`, body: null, date: null, source_id: "s0",
    is_turning_point: false, is_ghost: false,
  }));
const sources = (n: number): Source[] =>
  Array.from({ length: n }, (_, i) => ({ id: `s${i}`, url: `https://e.com/${i}`, excerpt: "x", publication_date: null }) as Source);
const notes = (n: number): Note[] =>
  Array.from({ length: n }, (_, i) => ({ id: `n${i}`, text: `note${i}`, is_user_written: true, card_id: null, position: { x: 0, y: 0 } }) as unknown as Note);
const tp: TurningPoint = { card_id: "c0", explanation: "possible", source_id: "s0" };

const n = fc.integer({ min: 0, max: 40 });

describe("buildReportPages", () => {
  it("concatenated section pages equal the input arrays in order, with no duplicates", () => {
    fc.assert(
      fc.property(n, n, n, fc.boolean(), (nc, ns, nn, hasTp) => {
        const c = cards(nc), s = sources(ns), no = notes(nn);
        const pages = buildReportPages({ turningPoint: hasTp ? tp : null, cards: c, sources: s, notes: no });
        const of = <K extends ReportPage["kind"]>(k: K) => pages.filter((p) => p.kind === k) as Extract<ReportPage, { kind: K }>[];
        expect(of("cards").flatMap((p) => p.cards)).toEqual(c);
        expect(of("sources").flatMap((p) => p.sources)).toEqual(s);
        expect(of("notes").flatMap((p) => p.notes)).toEqual(no);
        expect(of("turning_point")).toHaveLength(hasTp ? 1 : 0);
        for (const p of of("cards")) expect(p.cards.length).toBeLessThanOrEqual(CARDS_PER_PAGE);
        for (const p of of("sources")) expect(p.sources.length).toBeLessThanOrEqual(SOURCES_PER_PAGE);
        for (const p of of("notes")) expect(p.notes.length).toBeLessThanOrEqual(NOTES_PER_PAGE);
      }),
      { numRuns: 100 }
    );
  });

  it("orders sections Turning Point, Cards, Sources, Notes; each of the last three has a page even when empty", () => {
    const pages = buildReportPages({ turningPoint: tp, cards: [], sources: [], notes: [] });
    expect(pages.map((p) => p.kind)).toEqual(["turning_point", "cards", "sources", "notes"]);
    const noTp = buildReportPages({ turningPoint: null, cards: cards(5), sources: [], notes: [] });
    expect(noTp.map((p) => p.kind)).toEqual(["cards", "cards", "sources", "notes"]);
  });

  it("section page counters are consistent", () => {
    const pages = buildReportPages({ turningPoint: null, cards: cards(9), sources: [], notes: [] });
    const cp = pages.filter((p) => p.kind === "cards") as Extract<ReportPage, { kind: "cards" }>[];
    expect(cp.map((p) => [p.sectionPage, p.sectionPageCount])).toEqual([[1, 3], [2, 3], [3, 3]]);
  });
});
