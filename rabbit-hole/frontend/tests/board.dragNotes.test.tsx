/**
 * Board interaction tests: notes, drag commit/cancel, keyboard.
 * The React Flow canvas is replaced by a stand-in (see flowHarness.tsx); the
 * Board component itself and the real Zustand store run unmodified.
 * Validates: Requirements 5.1-5.4, 5.6, 8.1-8.4, 8.11, 8.19, 11.3, 11.5
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { FlowHarness } from "./flowHarness";

const h = vi.hoisted(() => ({ props: null, mounts: 0 }) as FlowHarness);
vi.mock("@xyflow/react", async (orig) => {
  const { makeFlowMock } = await import("./flowHarness");
  return makeFlowMock(await orig(), h);
});

import { Board } from "../src/components/board/Board";
import { BoardScreen } from "../src/screens/BoardScreen";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card } from "../src/types";

const st = () => useSessionStore.getState();

function mkCard(id: string, x: number, y: number): Card {
  return {
    id, type: "person", title: `Card ${id}`, body: null, date: null,
    source_id: "s", is_turning_point: false, is_ghost: false,
    position: { x, y },
  };
}

function seed() {
  st().reset();
  useSessionStore.setState({
    cards: new Map([["c1", mkCard("c1", 100, 100)], ["c2", mkCard("c2", 700, 100)]]),
  });
}

let storeUpdates = 0;
let unsubscribe: () => void;

beforeEach(() => {
  localStorage.clear();
  h.props = null;
  h.mounts = 0;
  seed();
  storeUpdates = 0;
  unsubscribe = useSessionStore.subscribe(() => { storeUpdates += 1; });
});
afterEach(() => {
  unsubscribe();
  cleanup();
});

const noteNodes = () => Array.from(st().notes.values());
const posOf = (nodeId: string) => JSON.parse(screen.getByTestId(`node-${nodeId}`).getAttribute("data-pos")!);

/** Type into the open draft note and blur to commit it. */
function typeIntoDraft(text: string) {
  const box = screen.getByRole("textbox", { name: /sticky note text/i });
  fireEvent.change(box, { target: { value: text } });
  fireEvent.blur(box);
}

describe("note creation", () => {
  it("double-click on empty canvas creates a free note at the clicked position", () => {
    // Validates: 8.2
    render(<Board />);
    fireEvent.doubleClick(screen.getByTestId("flow-pane"), { clientX: 320, clientY: 240 });
    expect(noteNodes()).toHaveLength(0); // still a draft
    typeIntoDraft("check the invoice");
    expect(noteNodes()).toHaveLength(1);
    const n = noteNodes()[0];
    expect(n.card_id ?? null).toBeNull();
    expect(n.text).toBe("check the invoice");
    expect(n.position).toEqual({ x: 320, y: 240 });
    expect(st().history).toHaveLength(1);
  });

  it("an empty draft is discarded without touching the store", () => {
    // Validates: 8.2, 8.4
    render(<Board />);
    fireEvent.doubleClick(screen.getByTestId("flow-pane"), { clientX: 10, clientY: 10 });
    typeIntoDraft("   ");
    expect(noteNodes()).toHaveLength(0);
    expect(st().history).toHaveLength(0);
  });

  it("double-click on a card creates no note and toggles the spotlight", () => {
    // Validates: 8.3
    render(<Board />);
    expect(st().spotlightCardId ?? null).toBeNull();
    fireEvent.doubleClick(screen.getByTestId("node-c1"));
    expect(noteNodes()).toHaveLength(0);
    expect(screen.queryByRole("textbox", { name: /sticky note text/i })).toBeNull();
    expect(st().spotlightCardId).toBe("c1");
  });

  it("the card's Add note control attaches a note to that card", () => {
    // Validates: 8.3
    render(<Board />);
    const node = screen.getByTestId("node-c2");
    fireEvent.click(node.querySelector('button[aria-label="Add note"]')!);
    typeIntoDraft("who is this?");
    const n = noteNodes()[0];
    expect(n.card_id).toBe("c2");
    expect(n.text).toBe("who is this?");
    // Rendered at card position plus offset.
    const nodeId = `note:${n.id}`;
    expect(posOf(nodeId).x).toBe(700 + (n.offset?.x ?? 0));
  });

  it("toolbar request (addNoteRequest) opens a draft that commits as a free note", () => {
    // Validates: 8.1
    const { rerender } = render(<Board addNoteRequest={0} />);
    expect(screen.queryByRole("textbox", { name: /sticky note text/i })).toBeNull();
    rerender(<Board addNoteRequest={1} />);
    typeIntoDraft("from toolbar");
    expect(noteNodes()).toHaveLength(1);
    expect(noteNodes()[0].card_id ?? null).toBeNull();
  });

  it("BoardScreen toolbar 'Add note' button opens a draft note", () => {
    // Validates: 8.1
    render(<BoardScreen />);
    fireEvent.click(screen.getByTitle("Add a sticky note to the board"));
    typeIntoDraft("toolbar note");
    expect(noteNodes().map((n) => n.text)).toEqual(["toolbar note"]);
  });
});

describe("keyboard operation of notes", () => {
  it("create, edit, move and delete a note using only the keyboard", () => {
    // Validates: 8.19
    // create: toolbar request opens a focused draft; type and blur
    const view = render(<Board addNoteRequest={0} />);
    view.rerender(<Board addNoteRequest={1} />);
    typeIntoDraft("first");
    const id = noteNodes()[0].id;
    const nodeId = `note:${id}`;

    // edit: textarea change + blur commits via the store
    const box = screen.getByRole("textbox", { name: /sticky note text/i });
    fireEvent.change(box, { target: { value: "edited" } });
    fireEvent.blur(box);
    expect(st().notes.get(id)?.text).toBe("edited");

    // move: arrow keys on the focused node commit one move each
    const before = posOf(nodeId);
    fireEvent.keyDown(screen.getByTestId(`node-${nodeId}`), { key: "ArrowRight" });
    expect(st().notes.get(id)?.position).toEqual({ x: before.x + 5, y: before.y });
    fireEvent.keyDown(screen.getByTestId(`node-${nodeId}`), { key: "ArrowDown", shiftKey: true });
    const moved = st().notes.get(id)!.position;
    expect(moved).toEqual({ x: before.x + 5, y: before.y + 20 });

    // arrow keys typed inside the textarea must not move the note
    const historyLen = st().history.length;
    fireEvent.keyDown(screen.getByRole("textbox", { name: /sticky note text/i }), { key: "ArrowLeft" });
    expect(st().history).toHaveLength(historyLen);

    // delete: focusable Delete button
    const del = screen.getByRole("button", { name: "Delete note" });
    del.focus();
    expect(document.activeElement).toBe(del);
    fireEvent.click(del);
    expect(st().notes.size).toBe(0);
  });

  it("arrow keys move a card by committing once per key press", () => {
    // Validates: 8.19
    render(<Board />);
    fireEvent.keyDown(screen.getByTestId("node-c1"), { key: "ArrowUp" });
    expect(st().cards.get("c1")!.position).toEqual({ x: 100, y: 95 });
    expect(st().history).toHaveLength(1);
  });
});

describe("drag commit and cancel (examples)", () => {
  const node = (id: string, x: number, y: number) => ({ id, position: { x, y }, data: {} });

  it("card drag: store untouched until drop, one history entry after", () => {
    // Validates: 5.1, 5.2, 5.3
    render(<Board />);
    act(() => h.props.onNodeDragStart({}, node("c1", 100, 100)));
    act(() => h.props.onNodeDrag?.({}, node("c1", 150, 160)));
    expect(storeUpdates).toBe(0);
    act(() => h.props.onNodeDragStop({}, node("c1", 180, 190)));
    expect(storeUpdates).toBe(1);
    expect(st().cards.get("c1")!.position).toEqual({ x: 180, y: 190 });
    expect(st().history).toHaveLength(1);
  });

  it("Escape cancels a card drag: remount at the committed position, no store call", () => {
    // Validates: 5.4, 5.6
    render(<Board />);
    const mountsBefore = h.mounts;
    act(() => h.props.onNodeDragStart({}, node("c1", 100, 100)));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(h.mounts).toBe(mountsBefore + 1);
    act(() => h.props.onNodeDragStop({}, node("c1", 400, 400))); // late stop after cancel
    expect(storeUpdates).toBe(0);
    expect(st().history).toHaveLength(0);
    expect(st().cards.get("c1")!.position).toEqual({ x: 100, y: 100 });
    expect(posOf("c1")).toEqual({ x: 100, y: 100 });
  });

  it("Escape without a drag in progress does nothing", () => {
    render(<Board />);
    const mountsBefore = h.mounts;
    fireEvent.keyDown(window, { key: "Escape" });
    expect(h.mounts).toBe(mountsBefore);
  });

  it("note drag commits on drop; moving an attached note stores an offset from its card", () => {
    // Validates: 8.4, 8.11
    st().addAttachedNote("hi", "c1");
    const id = noteNodes()[0].id;
    render(<Board />);
    const nid = `note:${id}`;
    storeUpdates = 0;
    act(() => h.props.onNodeDragStart({}, node(nid, 124, 76)));
    expect(storeUpdates).toBe(0);
    act(() => h.props.onNodeDragStop({}, node(nid, 150, 90)));
    expect(storeUpdates).toBe(1);
    expect(st().notes.get(id)!.offset).toEqual({ x: 50, y: -10 });
  });

  it("moving a note does not change any card or link", () => {
    // Validates: 11.3, 11.5
    st().addFreeNote("n", { x: 0, y: 0 });
    const id = noteNodes()[0].id;
    const cards = new Map(st().cards);
    const links = new Map(st().links);
    render(<Board />);
    act(() => h.props.onNodeDragStart({}, node(`note:${id}`, 0, 0)));
    act(() => h.props.onNodeDragStop({}, node(`note:${id}`, 40, 40)));
    expect(st().cards).toEqual(cards);
    expect(st().links).toEqual(links);
  });
});
