/**
 * Search focus on the Board (refinement 2.1): setCenter target, repeat selection
 * re-centres, reduced motion uses duration 0.
 * **Validates: Requirements 2.1, 3.9**
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { FlowHarness } from "./flowHarness";

const h = vi.hoisted(() => ({ props: null, mounts: 0 }) as FlowHarness);
vi.mock("@xyflow/react", async (orig) => {
  const { makeFlowMock } = await import("./flowHarness");
  return makeFlowMock(await orig(), h);
});

import { BoardScreen } from "../src/screens/BoardScreen";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card } from "../src/types";

const st = () => useSessionStore.getState();

function stubMatchMedia(reduced: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (q: string) => ({
      matches: reduced && q.includes("prefers-reduced-motion"),
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
}

const card = (id: string, title: string): Card => ({
  id, type: "organization", title, body: null, date: null, source_id: "s",
  is_turning_point: false, is_ghost: false, position: { x: 100, y: 200 },
});

function install(node: unknown) {
  const setCenter = vi.fn();
  act(() =>
    h.props.onInit({
      screenToFlowPosition: (p: { x: number; y: number }) => p,
      setCenter,
      getZoom: () => 1.5,
      getNode: () => node,
    })
  );
  return setCenter;
}

const search = (value: string) => fireEvent.change(screen.getByPlaceholderText(/search cards/i), { target: { value } });
const pick = (name: RegExp) =>
  fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name }));

beforeEach(() => {
  localStorage.clear();
  h.props = null;
  h.mounts = 0;
  stubMatchMedia(false);
  st().reset();
  useSessionStore.setState({ cards: new Map([["a", card("a", "Acme Corp")]]) });
});
afterEach(cleanup);

describe("search selection centres the Board", () => {
  it("centres on the measured node centre at the current zoom", () => {
    render(<BoardScreen />);
    const setCenter = install({ measured: { width: 200, height: 100 }, position: { x: 100, y: 200 } });
    search("acme");
    pick(/acme corp/i);
    expect(setCenter).toHaveBeenCalledWith(200, 250, { zoom: 1.5, duration: 250 });
  });

  it("falls back to a 220x120 node size when the node is not measured", () => {
    render(<BoardScreen />);
    const setCenter = install({ position: { x: 0, y: 0 } });
    search("acme");
    pick(/acme corp/i);
    expect(setCenter).toHaveBeenCalledWith(110, 60, { zoom: 1.5, duration: 250 });
  });

  it("selecting the same card twice re-centres it", () => {
    render(<BoardScreen />);
    const setCenter = install({ measured: { width: 200, height: 100 }, position: { x: 100, y: 200 } });
    search("acme");
    pick(/acme corp/i);
    search("acme corp");
    pick(/acme corp/i);
    expect(setCenter).toHaveBeenCalledTimes(2);
  });

  it("uses duration 0 under reduced motion", () => {
    stubMatchMedia(true);
    render(<BoardScreen />);
    const setCenter = install({ measured: { width: 200, height: 100 }, position: { x: 100, y: 200 } });
    search("acme");
    pick(/acme corp/i);
    expect(setCenter.mock.calls[0][2]).toMatchObject({ duration: 0 });
  });

  it("does nothing when the React Flow instance has no setCenter", () => {
    render(<BoardScreen />);
    act(() => h.props.onInit({ screenToFlowPosition: (p: unknown) => p }));
    search("acme");
    expect(() => pick(/acme corp/i)).not.toThrow();
    expect(st().spotlightCardId).toBe("a");
  });
});
