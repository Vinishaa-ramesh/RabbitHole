// @vitest-environment jsdom
/**
 * Board decoration makes no network requests; reduced motion disables
 * decorative animation.
 * **Validates: Requirements 1.12, 11.7**
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { FlowHarness } from "./flowHarness";
const h = vi.hoisted(() => ({ props: null, mounts: 0 }) as FlowHarness);
vi.mock("@xyflow/react", async (orig) => {
  const { makeFlowMock } = await import("./flowHarness");
  return makeFlowMock(await orig(), h);
});
import { Board } from "../src/components/board/Board";
import { StringEdge } from "../src/components/board/StringEdge";
import { UserStringEdge } from "../src/components/board/UserStringEdge";
import { __resetThreadTextureStatus, THREAD_TEXTURE_SRC } from "../src/components/board/ThreadTexture";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card } from "../src/types";
const st = () => useSessionStore.getState();
const mk = (id: string, x: number): Card => ({
  id, type: "person", title: `Card ${id}`, body: null, date: null,
  source_id: "s", is_turning_point: false, is_ghost: false, position: { x, y: 100 },
});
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
const edgeProps: any = {
  id: "e1", source: "a", target: "b", sourceX: 0, sourceY: 0, targetX: 200, targetY: 100,
  sourcePosition: "right", targetPosition: "left",
};
let fetchSpy: any;
let xhrSpy: any;
beforeEach(() => {
  localStorage.clear();
  st().reset();
  useSessionStore.setState({ cards: new Map([["a", mk("a", 0)], ["b", mk("b", 600)]]) });
  stubMatchMedia(false);
  __resetThreadTextureStatus("ready");
  fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network disabled"));
  xhrSpy = vi.spyOn(XMLHttpRequest.prototype, "open");
});
afterEach(() => {
  cleanup();
  fetchSpy.mockRestore();
  xhrSpy.mockRestore();
});
describe("board makes no network requests", () => {
  it("renders textured threads without fetch or XHR", () => {
    render(
      <>
        <Board />
        <svg>
          <StringEdge {...edgeProps} data={{ link: { category: "location" } }} />
          <UserStringEdge {...edgeProps} label="guess" />
        </svg>
      </>,
    );
    expect(screen.getAllByTestId("thread-texture").length).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
  });
  it("every image asset the board references is bundled (no remote URL)", () => {
    const { container } = render(<Board />);
    expect(THREAD_TEXTURE_SRC).not.toMatch(/^(https?:)?\/\//i);
    container.querySelectorAll("img").forEach((img) => {
      expect(img.getAttribute("src") ?? "").not.toMatch(/^(https?:)?\/\//i);
    });
  });
});
describe("reduced motion", () => {
  const dimmed = () => {
    // Spotlight card "a": the other card dims, which carries a decorative transition.
    st().toggleSpotlight("a");
    render(<Board />);
    return h.props.nodes.find((n: any) => n.id === "b").style as { opacity: number; transition?: string };
  };
  it("animates dimming normally", () => {
    const s = dimmed();
    expect(s.opacity).toBeLessThan(1);
    expect(s.transition).toBeTruthy();
    expect(s.transition).not.toBe("none");
  });
  it("disables decorative animation when the user prefers reduced motion", () => {
    stubMatchMedia(true);
    const s = dimmed();
    expect(s.opacity).toBeLessThan(1);
    expect(s.transition ?? "none").toBe("none");
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("[data-testid='board'] *"))) {
      expect(el.style.animation ?? "").toBe("");
    }
  });
});
