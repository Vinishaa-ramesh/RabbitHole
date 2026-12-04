// @vitest-environment jsdom
/**
 * Round-trip properties for JSON export/import (category, notes,
 * Image_Credit) through the store's importSession.
 *
 * **Validates: Requirements 3.15, 6.17, 6.18, 9.5, 9.6, 9.8, 9.9, 9.10, 11.6**
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as fc from "fast-check";
import { exportJSON } from "../src/lib/exportJson";
import { useSessionStore } from "../src/store/sessionStore";
import type {
  Card,
  Note,
  RelationshipCategory,
  Source,
  StringLink,
} from "../src/types";

const NUM_RUNS = 100;
const CATEGORIES: RelationshipCategory[] = [
  "organisational", "financial", "communication", "location", "family", "other",
];

const xy = fc.record({ x: fc.integer({ min: -2000, max: 2000 }), y: fc.integer({ min: -2000, max: 2000 }) });
const imageArb = fc.record({
  image_id: fc.string({ minLength: 1, maxLength: 10 }),
  kind: fc.constantFrom("photo" as const, "logo" as const),
  entity_name: fc.string({ maxLength: 20 }),
  credit: fc.string({ minLength: 1, maxLength: 30 }),
  licence: fc.option(fc.string({ maxLength: 15 }), { nil: null }),
  source_page_url: fc.webUrl(),
  origin_url: fc.webUrl(),
  retrieved_at: fc.constant("2024-01-01T00:00:00Z"),
});

const boardArb = fc
  .record({
    n: fc.integer({ min: 1, max: 6 }),
    images: fc.array(fc.option(imageArb, { nil: undefined }), { minLength: 6, maxLength: 6 }),
    categories: fc.array(fc.option(fc.constantFrom(...CATEGORIES), { nil: undefined }), { minLength: 5, maxLength: 5 }),
    noteSpecs: fc.array(
      fc.record({
        text: fc.string({ minLength: 1, maxLength: 60 }).filter((s) => s.trim() !== ""),
        position: xy,
        offset: xy,
        attachTo: fc.option(fc.nat(5), { nil: null }),
      }),
      { maxLength: 6 }
    ),
  })
  .map(({ n, images, categories, noteSpecs }) => {
    const cards: Card[] = Array.from({ length: n }, (_, i) => ({
      id: `c${i}`, type: "person", title: `Card ${i}`, body: null, date: null,
      source_id: "s1", is_turning_point: false, is_ghost: false,
      ...(images[i] ? { image: images[i]! } : {}),
    }));
    const links: StringLink[] = categories.slice(0, Math.max(1, n - 1)).map((cat, i) => ({
      id: `l${i}`, source_card_id: "c0", target_card_id: `c${Math.min(i + 1, n - 1)}`,
      label: "x", source_id: "s1", is_user_guess: false,
      ...(cat ? { category: cat } : {}),
    }));
    const notes: Note[] = noteSpecs.map((s, i) => {
      const cardId = s.attachTo === null ? null : `c${s.attachTo % n}`;
      return {
        id: `n${i}`, text: s.text, position: s.position, created_at: "2024-01-01T00:00:00Z",
        card_id: cardId, is_user_written: true as const,
        ...(cardId ? { offset: s.offset } : {}),
      };
    });
    const sources: Source[] = [{ id: "s1", url: "https://e.com", excerpt: "e", publication_date: null }];
    return { cards, links, notes, sources };
  });

function toExport(b: { cards: Card[]; links: StringLink[]; notes: Note[]; sources: Source[] }) {
  return exportJSON({
    cards: new Map(b.cards.map((c) => [c.id, c])),
    links: new Map(b.links.map((l) => [l.id, l])),
    sources: new Map(b.sources.map((s) => [s.id, s])),
    notes: new Map(b.notes.map((n) => [n.id, n])),
  });
}

describe("exportJson round-trip properties", () => {
  beforeEach(() => {
    (URL as any).createObjectURL = vi.fn(() => "blob:mock");
    (URL as any).revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    useSessionStore.getState().reset();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    useSessionStore.getState().reset();
  });

  it("Property 9: export then import round-trips category, notes and Image_Credit", () => {
    fc.assert(
      fc.property(boardArb, (b) => {
        const json = toExport(b);
        const { noteConversions } = useSessionStore.getState().importSession(json);
        const st = useSessionStore.getState();
        expect(noteConversions).toEqual([]);
        for (const c of b.cards) expect(st.cards.get(c.id)?.image).toEqual(c.image);
        for (const l of b.links) expect(st.links.get(l.id)?.category).toEqual(l.category);
        expect(Array.from(st.notes.values())).toEqual(b.notes);
        expect(st).not.toHaveProperty("locationMarkers");
      }),
      { numRuns: NUM_RUNS }
    );
  });

  it("Property 10: a note referencing a missing card is demoted to a Free_Note", () => {
    fc.assert(
      fc.property(boardArb, fc.string({ minLength: 1, maxLength: 20 }), (b, suffix) => {
        const dangling: Note = {
          id: "dangling", text: "dangling note", position: { x: 1, y: 2 },
          created_at: "2024-01-01T00:00:00Z", card_id: `missing-${suffix}`,
          offset: { x: 5, y: 5 }, is_user_written: true,
        };
        const json = toExport({ ...b, notes: [...b.notes, dangling] });
        const { noteConversions } = useSessionStore.getState().importSession(json);
        const imported = useSessionStore.getState().notes.get("dangling")!;
        expect(imported.card_id).toBeNull();
        expect(imported.offset).toBeUndefined();
        expect(imported.position).toEqual({ x: 1, y: 2 });
        expect(imported.text).toBe("dangling note");
        expect(noteConversions).toHaveLength(1);
        // Notes with valid references are untouched.
        for (const n of b.notes) expect(useSessionStore.getState().notes.get(n.id)).toEqual(n);
      }),
      { numRuns: NUM_RUNS }
    );
  });

  it("Property 11: JSON without a notes collection yields zero notes", () => {
    fc.assert(
      fc.property(boardArb, (b) => {
        const parsed = JSON.parse(toExport(b));
        delete parsed.notes;
        // Pre-populate so we prove import replaces rather than keeps old notes.
        useSessionStore.setState({
          notes: new Map([["old", { id: "old", text: "x", position: { x: 0, y: 0 }, created_at: "", card_id: null, is_user_written: true }]]),
        });
        useSessionStore.getState().importSession(JSON.stringify(parsed));
        expect(useSessionStore.getState().notes.size).toBe(0);
      }),
      { numRuns: NUM_RUNS }
    );
  });

  it("round-trips additional_source_ids, classification and competing accounts (Req 14.4, 14.8)", () => {
    fc.assert(
      fc.property(
        boardArb,
        fc.array(fc.constantFrom("s1", "s2", "unknown-id"), { maxLength: 4 }),
        fc.boolean(),
        (b, extra, disputed) => {
          const accounts = disputed
            ? [{ source_id: "s1", quote: "e" }, { source_id: "s2", quote: "other" }]
            : [];
          const cards = b.cards.map((c, i) =>
            i === 0
              ? { ...c, additional_source_ids: extra, ...(disputed ? { claim_classification: "disputed" as const, competing_accounts: accounts } : {}) }
              : c,
          );
          const sources = [...b.sources, { id: "s2", url: "https://e2.com", excerpt: "other", publication_date: null }];
          useSessionStore.getState().importSession(toExport({ ...b, cards, sources }));
          const c0 = useSessionStore.getState().cards.get("c0")!;
          expect(c0.additional_source_ids).toEqual(extra); // unknown ids kept verbatim, ignored at display time
          expect(c0.claim_classification).toBe(disputed ? "disputed" : undefined);
          expect(c0.competing_accounts ?? []).toEqual(accounts);
          for (const c of cards.slice(1)) expect(useSessionStore.getState().cards.get(c.id)?.additional_source_ids).toBeUndefined();
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
  it("malformed JSON leaves the store untouched", () => {
    const b = fc.sample(boardArb, 1)[0];
    useSessionStore.getState().importSession(toExport(b));
    const before = useSessionStore.getState();
    const snap = {
      cards: before.cards, links: before.links, sources: before.sources,
      notes: before.notes,
    };
    for (const bad of ["not json", "[]", "{", JSON.stringify({ cards: [{ id: 1 }], links: [], sources: [] })]) {
      expect(() => useSessionStore.getState().importSession(bad)).toThrow();
      const after = useSessionStore.getState();
      expect(after.cards).toBe(snap.cards);
      expect(after.links).toBe(snap.links);
      expect(after.sources).toBe(snap.sources);
      expect(after.notes).toBe(snap.notes);
    }
  });

  it("old export files (no category, image or notes) still import", () => {
    const old = JSON.stringify({
      cards: [{ id: "a", type: "person", title: "A", body: null, date: null, source_id: "s1", is_turning_point: false, is_ghost: false }],
      links: [{ id: "l1", source_card_id: "a", target_card_id: "a", label: "x", source_id: "s1", is_user_guess: false }],
      sources: [{ id: "s1", url: "https://e.com", excerpt: "e", publication_date: null }],
    });
    const { noteConversions } = useSessionStore.getState().importSession(old);
    const st = useSessionStore.getState();
    expect(noteConversions).toEqual([]);
    expect(st.cards.get("a")?.image).toBeUndefined();
    expect(st.links.get("l1")?.category).toBeUndefined();
    expect(st.notes.size).toBe(0);
  });
});
