/**
 * Property tests for the notes slice (task 4.4).
 * Feature: detective-board-redesign
 */
import { describe, it, expect, beforeEach } from "vitest";
import * as fc from "fast-check";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card } from "../src/types";

const st = () => useSessionStore.getState();
const RUNS = { numRuns: 100 };

function mkCard(id: string, x: number, y: number): Card {
  return {
    id, type: "event", title: id, body: null, date: null,
    source_id: "s", is_turning_point: false, is_ghost: true,
    position: { x, y },
  };
}

beforeEach(() => {
  st().reset();
  useSessionStore.setState({ cards: new Map([["c1", mkCard("c1", 100, 200)]]) });
});

const whitespaceArb = fc
  .array(fc.constantFrom(" ", "\t", "\n", "\r", "\u00a0", "\u2003"), { maxLength: 30 })
  .map((a) => a.join(""));

describe("notes properties", () => {
  // Feature: detective-board-redesign, Property 16: Sticky note creation is rejected for empty or whitespace-only text
  it("Property 16: empty/whitespace-only text never creates a note", () => {
    // **Validates: Requirements 8.14**
    fc.assert(
      fc.property(whitespaceArb, (text) => {
        st().reset();
        useSessionStore.setState({ cards: new Map([["c1", mkCard("c1", 0, 0)]]) });
        st().addFreeNote(text, { x: 1, y: 2 });
        st().addAttachedNote(text, "c1");
        expect(st().notes.size).toBe(0);
        expect(st().history.length).toBe(0);
      }),
      RUNS
    );
  });

  // Feature: detective-board-redesign, Property 17: Sticky note text is length-bounded
  it("Property 17: stored note text never exceeds 2000 characters", () => {
    // **Validates: Requirements 8.15**
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5000 }),
        fc.integer({ min: 1, max: 5000 }),
        (createLen, editLen) => {
          st().reset();
          useSessionStore.setState({ cards: new Map([["c1", mkCard("c1", 0, 0)]]) });
          st().addFreeNote("a".repeat(createLen), { x: 0, y: 0 });
          st().addAttachedNote("b".repeat(createLen), "c1");
          for (const n of st().notes.values()) {
            expect(n.text.length).toBeLessThanOrEqual(2000);
            expect(n.text.length).toBe(Math.min(createLen, 2000));
          }
          const id = Array.from(st().notes.keys())[0];
          st().updateNoteText(id, "c".repeat(editLen));
          expect(st().notes.get(id)!.text.length).toBe(Math.min(editLen, 2000));
        }
      ),
      RUNS
    );
  });

  // Feature: detective-board-redesign, Property 18: Removing a card converts its attached notes to free notes at their last position
  it("Property 18: removing a card detaches notes at card position + offset in one undo entry", () => {
    // **Validates: Requirements 8.13**
    fc.assert(
      fc.property(
        fc.integer({ min: -1000, max: 1000 }),
        fc.integer({ min: -1000, max: 1000 }),
        fc.array(
          fc.record({
            text: fc.string({ minLength: 1, maxLength: 20 }).filter((s) => s.trim() !== ""),
            ox: fc.integer({ min: -300, max: 300 }),
            oy: fc.integer({ min: -300, max: 300 }),
          }),
          { minLength: 1, maxLength: 5 }
        ),
        (cx, cy, specs) => {
          st().reset();
          useSessionStore.setState({ cards: new Map([["c1", mkCard("c1", cx, cy)]]) });
          const ids: string[] = [];
          for (const s of specs) {
            st().addAttachedNote(s.text, "c1");
            const id = Array.from(st().notes.keys()).find((k) => !ids.includes(k))!;
            ids.push(id);
            // Set a deterministic offset (store keeps offset relative to card).
            useSessionStore.setState({
              notes: new Map(st().notes).set(id, {
                ...st().notes.get(id)!,
                offset: { x: s.ox, y: s.oy },
              }),
            });
          }
          const before = new Map(st().notes);
          const histBefore = st().history.length;

          st().dismissGhostCard("c1");

          expect(st().history.length).toBe(histBefore + 1);
          expect(st().cards.has("c1")).toBe(false);
          specs.forEach((s, i) => {
            const n = st().notes.get(ids[i])!;
            expect(n.card_id).toBeNull();
            expect(n.position).toEqual({ x: cx + s.ox, y: cy + s.oy });
          });

          st().undo();
          expect(st().cards.has("c1")).toBe(true);
          expect(st().history.length).toBe(histBefore);
          ids.forEach((id) => {
            expect(st().notes.get(id)).toEqual(before.get(id));
            expect(st().notes.get(id)!.card_id).toBe("c1");
          });
        }
      ),
      RUNS
    );
  });
});

describe("notes undo examples", () => {
  it("create, edit and delete are each exactly one undo entry", () => {
    st().addFreeNote("one", { x: 0, y: 0 });
    expect(st().history.length).toBe(1);
    const id = Array.from(st().notes.keys())[0];
    st().updateNoteText(id, "two");
    expect(st().history.length).toBe(2);
    st().deleteNote(id);
    expect(st().history.length).toBe(3);
    expect(st().notes.size).toBe(0);
  });

  it("one undo after removing a card restores the card and its attached notes", () => {
    st().addAttachedNote("a", "c1");
    st().addAttachedNote("b", "c1");
    const h = st().history.length;
    st().dismissGhostCard("c1");
    expect(st().history.length).toBe(h + 1);
    expect(Array.from(st().notes.values()).every((n) => n.card_id === null)).toBe(true);
    st().undo();
    expect(st().cards.has("c1")).toBe(true);
    expect(st().notes.size).toBe(2);
    expect(Array.from(st().notes.values()).every((n) => n.card_id === "c1")).toBe(true);
  });

  it("undo/redo restores the note set", () => {
    st().addFreeNote("one", { x: 0, y: 0 });
    st().addFreeNote("two", { x: 5, y: 5 });
    const full = new Map(st().notes);
    st().undo();
    expect(st().notes.size).toBe(1);
    st().redo();
    expect(st().notes).toEqual(full);
    st().undo();
    st().undo();
    expect(st().notes.size).toBe(0);
  });
});
