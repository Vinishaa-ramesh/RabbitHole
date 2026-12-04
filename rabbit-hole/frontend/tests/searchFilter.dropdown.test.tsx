/**
 * Bug-condition exploration (refinement 1.1): typing in the card search shows a
 * selectable dropdown; selecting a result centres the Board and sets Spotlight.
 * Expected to FAIL on unfixed code: no dropdown is rendered and the query is
 * never connected to the Board.
 * **Validates: Requirements 2.1, 3.1**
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

function mkCard(id: string, title: string, type: Card["type"] = "organization", body: string | null = null): Card {
  return {
    id, type, title, body, date: null, source_id: "s", is_turning_point: false,
    is_ghost: false, position: { x: id === "a" ? 100 : 700, y: 100 },
  };
}

function setCenterInstance() {
  const setCenter = vi.fn();
  const instance = {
    screenToFlowPosition: (p: { x: number; y: number }) => p,
    setCenter,
    getZoom: () => 1,
    getNode: () => ({ measured: { width: 200, height: 100 }, position: { x: 100, y: 100 } }),
  };
  act(() => h.props.onInit(instance));
  return setCenter;
}

beforeEach(() => {
  localStorage.clear();
  h.props = null;
  h.mounts = 0;
  st().reset();
  useSessionStore.setState({
    cards: new Map([
      ["a", mkCard("a", "Acme Corp")],
      ["b", mkCard("b", "Alice Smith", "person", "works somewhere else")],
    ]),
  });
});
afterEach(cleanup);

const input = () => screen.getByPlaceholderText(/search cards/i);
// The type <select> also exposes role=option children; only count the results listbox.
const resultOptions = () => {
  const lb = screen.queryByRole("listbox");
  return lb ? within(lb).queryAllByRole("option") : [];
};

describe("search dropdown", () => {
  it("shows exactly one selectable option for query 'acme'", () => {
    render(<BoardScreen />);
    fireEvent.change(input(), { target: { value: "acme" } });
    const options = resultOptions();
    expect(options.map((o) => o.textContent)).toEqual([expect.stringContaining("Acme Corp")]);
    expect(screen.getByRole("listbox")).toBeInTheDocument();
  });

  it("selecting a result sets Spotlight and centres the Board on that card", () => {
    render(<BoardScreen />);
    const setCenter = setCenterInstance();
    fireEvent.change(input(), { target: { value: "acme" } });
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: /acme corp/i }));
    expect(st().spotlightCardId).toBe("a");
    expect(setCenter).toHaveBeenCalledTimes(1);
  });

  it("keyboard: ArrowDown + Enter selects the active result", () => {
    render(<BoardScreen />);
    const setCenter = setCenterInstance();
    fireEvent.change(input(), { target: { value: "acme" } });
    fireEvent.keyDown(input(), { key: "ArrowDown" });
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(st().spotlightCardId).toBe("a");
    expect(setCenter).toHaveBeenCalled();
  });

  it("matches card body case-insensitively", () => {
    render(<BoardScreen />);
    fireEvent.change(input(), { target: { value: "SOMEWHERE" } });
    expect(resultOptions()).toHaveLength(1);
    expect(resultOptions()[0]).toHaveTextContent("Alice Smith");
  });

  it("empty query and no-match query expose no selectable options", () => {
    render(<BoardScreen />);
    expect(resultOptions()).toHaveLength(0);
    fireEvent.change(input(), { target: { value: "zzzz-no-match" } });
    expect(resultOptions()).toHaveLength(0);
    expect(screen.getByText(/no matching cards/i)).toBeInTheDocument();
  });

  it("applies the type filter to dropdown results", () => {
    render(<BoardScreen />);
    fireEvent.change(input(), { target: { value: "a" } });
    expect(resultOptions().length).toBe(2);
    const select = document.querySelector("select")!;
    fireEvent.change(select, { target: { value: "person" } });
    const options = resultOptions();
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent("Alice Smith");
  });
});
