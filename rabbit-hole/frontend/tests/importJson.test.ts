// @vitest-environment jsdom
/**
 * Export/import of category, Image_Credit and notes (legacy location markers ignored).
 * **Validates: Requirements 3.15, 6.17, 6.18, 9.5, 9.6, 9.8, 9.9, 9.10**
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { exportJSON, importJSON } from "../src/lib/exportJson";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card, Note, StringLink } from "../src/types";

const image = {
  image_id: "img1",
  kind: "photo" as const,
  entity_name: "Ada",
  credit: "Jane Doe / Wikimedia Commons",
  licence: "CC BY-SA 4.0",
  source_page_url: "https://commons.wikimedia.org/wiki/File:Ada.jpg",
  origin_url: "https://upload.wikimedia.org/Ada.jpg",
  retrieved_at: "2024-01-01T00:00:00Z",
};
const card = (id: string, extra: Partial<Card> = {}): Card => ({
  id, type: "person", title: id, body: null, date: null, source_id: "s1",
  is_turning_point: false, is_ghost: false, ...extra,
});
const link: StringLink = {
  id: "l1", source_card_id: "a", target_card_id: "b", label: "x",
  source_id: "s1", is_user_guess: false, category: "financial",
};
const note = (id: string, card_id: string | null): Note => ({
  id, text: `text ${id}`, position: { x: 1, y: 2 }, created_at: "2024-01-01T00:00:00Z",
  card_id, is_user_written: true, ...(card_id ? { offset: { x: 3, y: 4 } } : {}),
});

function build() {
  return exportJSON({
    cards: new Map([["a", card("a", { image })], ["b", card("b")]]),
    links: new Map([["l1", link]]),
    sources: new Map([["s1", { id: "s1", url: "https://e.com", excerpt: "e", publication_date: null }]]),
    notes: new Map([["n1", note("n1", "a")], ["n2", note("n2", null)]]),
  });
}

describe("export/import", () => {
  beforeEach(() => {
    (URL as any).createObjectURL = vi.fn(() => "blob:mock");
    (URL as any).revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    useSessionStore.getState().reset();
  });

  it("exports category, image credit and notes, with no location_markers field; notes stay out of other collections", () => {
    const p = JSON.parse(build());
    expect(p.links[0].category).toBe("financial");
    expect(p.cards[0].image).toEqual(image);
    expect(p.notes).toHaveLength(2);
    expect(p.notes.every((n: Note) => n.is_user_written === true)).toBe(true);
    expect(p).not.toHaveProperty("location_markers");
    expect(p.cards.map((c: Card) => c.id)).toEqual(["a", "b"]);
    expect(JSON.stringify(p.links)).not.toContain("text n1");
    expect(JSON.stringify(p.sources)).not.toContain("text n1");
  });

  it("round-trips and restores Image_Credit unchanged", () => {
    const { payload, noteConversions } = importJSON(build());
    expect(noteConversions).toEqual([]);
    expect(payload.cards[0].image).toEqual(image);
    expect(payload.links[0].category).toBe("financial");
    expect(payload.notes).toHaveLength(2);
    expect(payload).not.toHaveProperty("location_markers");
  });

  it("accepts a file with no notes key", () => {
    const { payload } = importJSON(JSON.stringify({ cards: [], links: [], sources: [] }));
    expect(payload.notes).toEqual([]);
    expect(payload).not.toHaveProperty("location_markers");
  });

  it("demotes notes with unknown card_id to free notes with a message", () => {
    const json = JSON.stringify({
      cards: [card("a")], links: [], sources: [],
      notes: [note("n1", "ghost")],
    });
    const { payload, noteConversions } = importJSON(json);
    expect(payload.notes[0].card_id).toBeNull();
    expect(payload.notes[0].offset).toBeUndefined();
    expect(noteConversions).toHaveLength(1);
    expect(noteConversions[0]).toContain("text n1");
  });

  it("rejects malformed input", () => {
    expect(() => importJSON("not json")).toThrow();
    expect(() => importJSON("[]")).toThrow();
    expect(() => importJSON(JSON.stringify({ cards: [{ id: 1 }], links: [], sources: [] }))).toThrow();
    expect(() => importJSON(JSON.stringify({ cards: [], links: [], sources: [], notes: [{ id: "x" }] }))).toThrow();
  });

  it("importSession replaces state, resets history/future, and leaves state untouched on bad input", () => {
    const s = useSessionStore.getState();
    s.importSession(build());
    s.dragCard("a", { x: 9, y: 9 });
    expect(useSessionStore.getState().history.length).toBe(1);

    const json = JSON.stringify({ cards: [card("z")], links: [], sources: [], notes: [note("n9", "nope")] });
    const res = useSessionStore.getState().importSession(json);
    const st = useSessionStore.getState();
    expect(res.noteConversions).toHaveLength(1);
    expect(Array.from(st.cards.keys())).toEqual(["z"]);
    expect(st.notes.get("n9")?.card_id).toBeNull();
    expect(st.history).toEqual([]);
    expect(st.future).toEqual([]);

    expect(() => st.importSession("garbage")).toThrow();
    expect(Array.from(useSessionStore.getState().cards.keys())).toEqual(["z"]);
  });
});
