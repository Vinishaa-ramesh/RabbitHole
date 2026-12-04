/** Redo stack behaviour of the session store. Validates: Requirements 8.8 */
import { describe, it, expect, beforeEach } from "vitest";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card } from "../src/types";

const card: Card = {
  id: "c1", type: "event", title: "T", body: null, date: null,
  source_id: "s", is_turning_point: false, is_ghost: false,
  position: { x: 0, y: 0 },
};

describe("redo", () => {
  beforeEach(() => {
    useSessionStore.getState().reset();
    useSessionStore.setState({ cards: new Map([["c1", card]]) });
  });

  it("starts with empty notes and future", () => {
    const s = useSessionStore.getState();
    expect(s.notes.size).toBe(0);
    expect(s.future).toEqual([]);
  });

  it("undo then redo restores the later state", () => {
    const s = useSessionStore.getState();
    s.dragCard("c1", { x: 50, y: 60 });
    s.undo();
    expect(useSessionStore.getState().cards.get("c1")!.position).toEqual({ x: 0, y: 0 });
    expect(useSessionStore.getState().future.length).toBe(1);
    useSessionStore.getState().redo();
    expect(useSessionStore.getState().cards.get("c1")!.position).toEqual({ x: 50, y: 60 });
    expect(useSessionStore.getState().history.length).toBe(1);
  });

  it("a new mutation clears the redo stack", () => {
    const s = useSessionStore.getState();
    s.dragCard("c1", { x: 1, y: 1 });
    s.undo();
    useSessionStore.getState().dragCard("c1", { x: 2, y: 2 });
    expect(useSessionStore.getState().future).toEqual([]);
  });

  it("redo with empty future is a no-op", () => {
    useSessionStore.getState().redo();
    expect(useSessionStore.getState().cards.get("c1")!.position).toEqual({ x: 0, y: 0 });
  });
});
