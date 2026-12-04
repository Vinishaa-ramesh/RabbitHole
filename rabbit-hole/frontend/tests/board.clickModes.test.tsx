/**
 * Bug-condition exploration (refinement 1.2): click gesture routing.
 * Expected to FAIL on unfixed code: the first click of a double-click opens the
 * File Drawer, and S+click has no single-card highlight.
 * **Validates: Requirements 2.2, 3.2**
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
import { useSessionStore } from "../src/store/sessionStore";
import type { Card } from "../src/types";

const st = () => useSessionStore.getState();

function mkCard(id: string, x: number): Card {
  return {
    id, type: "person", title: `Card ${id}`, body: null, date: null,
    source_id: "s", is_turning_point: false, is_ghost: false, position: { x, y: 100 },
  };
}

const node = (id: string) => ({ id, position: { x: 0, y: 0 }, data: {} });
const click = (id: string, detail = 1) =>
  act(() => h.props.onNodeClick({ detail } as any, node(id)));
const dblClick = (id: string) =>
  act(() => h.props.onNodeDoubleClick({ detail: 2 } as any, node(id)));
// The File Drawer is the only element with a close button labelled ✕.
const drawerOpen = () => screen.queryByText("✕") !== null;
const soloId = () => (st() as any).soloHighlightCardId ?? null;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  h.props = null;
  st().reset();
  useSessionStore.setState({
    cards: new Map([["c1", mkCard("c1", 100)], ["c2", mkCard("c2", 700)]]),
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("card click gestures", () => {
  it("click, click, double-click opens no drawer and toggles Spotlight", () => {
    render(<Board />);
    click("c1", 1);
    click("c1", 2);
    dblClick("c1");
    act(() => void vi.advanceTimersByTime(1000));
    expect(drawerOpen()).toBe(false);
    expect(st().spotlightCardId).toBe("c1");
  });

  it("a double-click toggles Spotlight off again on the second double-click", () => {
    render(<Board />);
    click("c1", 1); click("c1", 2); dblClick("c1");
    click("c1", 1); click("c1", 2); dblClick("c1");
    act(() => void vi.advanceTimersByTime(1000));
    expect(drawerOpen()).toBe(false);
    expect(st().spotlightCardId ?? null).toBeNull();
  });

  it("S+click toggles a single-card highlight, opens no drawer and dims no other card", () => {
    render(<Board />);
    fireEvent.keyDown(window, { key: "s" });
    click("c1", 1);
    fireEvent.keyUp(window, { key: "s" });
    act(() => void vi.advanceTimersByTime(1000));
    expect(drawerOpen()).toBe(false);
    expect(soloId()).toBe("c1");
    const opacities = h.props.nodes.map((n: any) => n.style?.opacity ?? 1);
    expect(opacities.every((o: number) => o === 1)).toBe(true);
  });

  it("S+click on the same card again clears the highlight", () => {
    render(<Board />);
    fireEvent.keyDown(window, { key: "s" });
    click("c1"); click("c1");
    fireEvent.keyUp(window, { key: "s" });
    expect(soloId()).toBeNull();
  });

  // --- preservation-style checks that must hold both before and after the fix ---
  it("a single click still opens the drawer (after any short delay)", () => {
    render(<Board />);
    click("c1", 1);
    act(() => void vi.advanceTimersByTime(1000));
    expect(drawerOpen()).toBe(true);
  });

  it("double-click on empty canvas still opens a draft sticky note", () => {
    render(<Board />);
    fireEvent.doubleClick(screen.getByTestId("flow-pane"), { clientX: 10, clientY: 20 });
    expect(screen.getByRole("textbox", { name: /sticky note text/i })).toBeInTheDocument();
  });
});
