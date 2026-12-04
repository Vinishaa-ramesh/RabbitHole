/** Notes slice. Validates: Requirements 8.5-8.7, 8.10, 8.11, 8.13-8.15 */
import { describe, it, expect, beforeEach } from "vitest";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card } from "../src/types";

const card: Card = {
  id: "c1", type: "event", title: "T", body: null, date: null,
  source_id: "s", is_turning_point: false, is_ghost: true,
  position: { x: 100, y: 200 },
};
const st = () => useSessionStore.getState();
const firstNote = () => Array.from(st().notes.values())[0];

describe("notes slice", () => {
  beforeEach(() => {
    st().reset();
    useSessionStore.setState({ cards: new Map([["c1", card]]) });
  });

  it("adds a free note with one undo entry and clears future", () => {
    useSessionStore.setState({ future: [{} as never] });
    st().addFreeNote("hello", { x: 5, y: 6 });
    expect(st().notes.size).toBe(1);
    expect(st().history.length).toBe(1);
    expect(st().future).toEqual([]);
    expect(firstNote()).toMatchObject({ card_id: null, is_user_written: true, position: { x: 5, y: 6 } });
    st().undo();
    expect(st().notes.size).toBe(0);
  });

  it("rejects empty and whitespace-only text without history", () => {
    st().addFreeNote("", { x: 0, y: 0 });
    st().addFreeNote("  \n\t ", { x: 0, y: 0 });
    st().addAttachedNote("   ", "c1");
    expect(st().notes.size).toBe(0);
    expect(st().history.length).toBe(0);
  });

  it("truncates to 2000 chars", () => {
    st().addFreeNote("a".repeat(2500), { x: 0, y: 0 });
    expect(firstNote().text.length).toBe(2000);
    st().updateNoteText(firstNote().id, "b".repeat(3000));
    expect(firstNote().text.length).toBe(2000);
  });

  it("attached note has offset and card id; unknown card is rejected", () => {
    st().addAttachedNote("x", "nope");
    expect(st().notes.size).toBe(0);
    st().addAttachedNote("x", "c1");
    expect(firstNote().card_id).toBe("c1");
    expect(firstNote().offset).toBeDefined();
  });

  it("update, move and delete each add one undo entry; empty update rejected", () => {
    st().addFreeNote("x", { x: 0, y: 0 });
    const id = firstNote().id;
    st().updateNoteText(id, "  ");
    expect(st().history.length).toBe(1);
    st().updateNoteText(id, "y");
    st().moveNote(id, { x: 9, y: 9 });
    expect(st().history.length).toBe(3);
    expect(firstNote()).toMatchObject({ text: "y", position: { x: 9, y: 9 } });
    st().deleteNote(id);
    expect(st().notes.size).toBe(0);
    expect(st().history.length).toBe(4);
  });

  it("dismissing a card detaches its notes in one history entry", () => {
    st().addAttachedNote("x", "c1");
    const { offset } = firstNote();
    const before = st().history.length;
    st().dismissGhostCard("c1");
    expect(st().history.length).toBe(before + 1);
    expect(firstNote().card_id).toBeNull();
    expect(firstNote().position).toEqual({ x: 100 + offset!.x, y: 200 + offset!.y });
    st().undo();
    expect(st().cards.has("c1")).toBe(true);
    expect(firstNote().card_id).toBe("c1");
  });
});
