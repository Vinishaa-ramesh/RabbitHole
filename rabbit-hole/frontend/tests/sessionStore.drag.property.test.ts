/**
 * Property tests for commit-on-drop dragging through the real Board wiring.
 * Feature: detective-board-redesign
 * (The canvas is a stand-in, see flowHarness.tsx; Board and the store are real.)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as fc from "fast-check";
import { createElement } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { FlowHarness } from "./flowHarness";

const h = vi.hoisted(() => ({ props: null, mounts: 0 }) as FlowHarness);
vi.mock("@xyflow/react", async (orig) => {
  const { makeFlowMock } = await import("./flowHarness");
  return makeFlowMock(await orig(), h);
});

import { Board } from "../src/components/board/Board";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card } from "../src/types";

const st = () => useSessionStore.getState();
const RUNS = { numRuns: 40 };

type Kind = "card" | "freeNote" | "attachedNote";

function mkCard(id: string, x: number, y: number): Card {
  return {
    id, type: "person", title: id, body: null, date: null,
    source_id: "s", is_turning_point: false, is_ghost: false,
    position: { x, y },
  };
}

/** Seeds one item of the given kind at a committed position; returns its node id. */
function seed(kind: Kind, start: { x: number; y: number }) {
  localStorage.clear();
  st().reset();
  useSessionStore.setState({ cards: new Map([["c1", mkCard("c1", 100, 100)]]) });
  if (kind === "card") {
    useSessionStore.setState({ cards: new Map([["c1", mkCard("c1", start.x, start.y)]]) });
    return "c1";
  }
  if (kind === "freeNote") {
    st().addFreeNote("n", start);
    return `note:${Array.from(st().notes.keys())[0]}`;
  }
  st().addAttachedNote("n", "c1");
  return `note:${Array.from(st().notes.keys())[0]}`;
}

function committed(kind: Kind, nodeId: string) {
  if (kind === "card") return st().cards.get("c1")!.position!;
  return st().notes.get(nodeId.slice(5))!.position;
}

const posArb = fc.record({
  x: fc.integer({ min: -3000, max: 3000 }),
  y: fc.integer({ min: -3000, max: 3000 }),
});
const pathArb = fc.array(posArb, { maxLength: 12 });

let updates = 0;
let unsub: () => void;

function mountBoard(kind: Kind, start: { x: number; y: number }) {
  cleanup();
  const nodeId = seed(kind, start);
  render(createElement(Board));
  updates = 0;
  unsub?.();
  unsub = useSessionStore.subscribe(() => { updates += 1; });
  return nodeId;
}

beforeEach(() => { h.mounts = 0; });
afterEach(() => { unsub?.(); cleanup(); });

const dragNode = (id: string, p: { x: number; y: number }) => ({ id, position: p, data: {} });

describe("drag properties", () => {
  // Feature: detective-board-redesign, Property 12: No Session_Store update occurs during a drag; exactly one occurs on drop
  it("Property 12: card drag updates the store zero times mid-drag and once on drop", () => {
    // **Validates: Requirements 5.1, 5.2, 5.3, 5.4**
    fc.assert(
      fc.property(posArb, pathArb, posArb, (start, path, final) => {
        const id = mountBoard("card", start);
        const historyBefore = st().history.length;
        act(() => h.props.onNodeDragStart({}, dragNode(id, start)));
        for (const p of path) act(() => h.props.onNodeDrag?.({}, dragNode(id, p)));
        expect(updates).toBe(0);
        expect(st().history.length).toBe(historyBefore);
        act(() => h.props.onNodeDragStop({}, dragNode(id, final)));
        expect(updates).toBe(1);
        expect(committed("card", id)).toEqual(final);
        expect(st().history.length).toBe(historyBefore + 1);
      }),
      RUNS
    );
  });

  // Feature: detective-board-redesign, Property 13: Drag cancellation restores the pre-drag position with no history entry
  it("Property 13: Escape restores the committed position with no history entry (cards)", () => {
    // **Validates: Requirements 5.6**
    fc.assert(
      fc.property(fc.constantFrom<Kind>("card"), posArb, pathArb, posArb, (kind, start, path, lateStop) => {
        const id = mountBoard(kind, start);
        const historyBefore = st().history.length;
        const mountsBefore = h.mounts;
        act(() => h.props.onNodeDragStart({}, dragNode(id, start)));
        for (const p of path) act(() => h.props.onNodeDrag?.({}, dragNode(id, p)));
        fireEvent.keyDown(window, { key: "Escape" });
        expect(h.mounts).toBe(mountsBefore + 1); // canvas remounted from committed state
        act(() => h.props.onNodeDragStop({}, dragNode(id, lateStop))); // a stop after cancel is ignored
        expect(updates).toBe(0);
        expect(st().history.length).toBe(historyBefore);
        expect(committed(kind, id)).toEqual(start);
        expect(JSON.parse(screen.getByTestId(`node-${id}`).getAttribute("data-pos")!)).toEqual(start);
      }),
      RUNS
    );
  });

  // Feature: detective-board-redesign, Property 20: Note dragging follow the commit-on-drop pattern
  it("Property 20: note drags update the store zero times mid-drag and once on drop", () => {
    // **Validates: Requirements 8.4, 8.11**
    fc.assert(
      fc.property(fc.constantFrom<Kind>("freeNote", "attachedNote"), posArb, pathArb, posArb, (kind, start, path, final) => {
        const id = mountBoard(kind, start);
        const historyBefore = st().history.length;
        act(() => h.props.onNodeDragStart({}, dragNode(id, start)));
        for (const p of path) act(() => h.props.onNodeDrag?.({}, dragNode(id, p)));
        expect(updates).toBe(0);
        act(() => h.props.onNodeDragStop({}, dragNode(id, final)));
        expect(updates).toBe(1);
        expect(committed(kind, id)).toEqual(final);
        expect(st().history.length).toBe(historyBefore + 1);
      }),
      RUNS
    );
  });

  it("Property 13 (notes): Escape cancels a note drag with no store update", () => {
    // **Validates: Requirements 8.4, 8.11**
    fc.assert(
      fc.property(fc.constantFrom<Kind>("freeNote", "attachedNote"), posArb, posArb, (kind, start, lateStop) => {
        const id = mountBoard(kind, start);
        const before = committed(kind, id);
        act(() => h.props.onNodeDragStart({}, dragNode(id, start)));
        fireEvent.keyDown(window, { key: "Escape" });
        act(() => h.props.onNodeDragStop({}, dragNode(id, lateStop)));
        expect(updates).toBe(0);
        expect(committed(kind, id)).toEqual(before);
      }),
      RUNS
    );
  });
});
