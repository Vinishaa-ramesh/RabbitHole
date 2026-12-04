/**
 * Bug-condition exploration (refinement 1.6): the Building Screen shows the
 * bundled search video instead of the flashlight, and plays one pop per strict
 * increase of the found-card count.
 * Expected to FAIL on unfixed code: flashlight is rendered and no sound plays.
 * **Validates: Requirements 2.6, 3.8, 3.9**
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

const pop = vi.hoisted(() => ({ fn: vi.fn(), throws: false }));
vi.mock("../src/hooks/useSSE", () => ({ useSSE: () => ({ status: "open" }) }));
vi.mock("../src/lib/popSound", () => ({
  playPop: () => {
    pop.fn();
    if (pop.throws) throw new Error("audio blocked");
  },
}));

import { BuildingScreen } from "../src/screens/BuildingScreen";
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

function mkCard(id: string, title = id): Card {
  return {
    id, type: "person", title, body: null, date: null,
    source_id: "s1", is_turning_point: false, is_ghost: false,
  };
}
const add = (c: Card) => act(() => st().applySSEEvent({ type: "card.added", data: c } as any));

beforeEach(() => {
  stubMatchMedia(false);
  pop.fn.mockClear();
  pop.throws = false;
  st().reset();
  useSessionStore.setState({ screen: "building", sessionId: "sess" });
});
afterEach(() => {
  cleanup();
  st().reset();
});

describe("loading visual", () => {
  it("renders the search video and not the flashlight while the pipeline runs", () => {
    render(<BuildingScreen />);
    const video = screen.getByTestId("search-video") as HTMLVideoElement;
    expect(video.getAttribute("src") ?? video.currentSrc).toMatch(/search_video.*\.mp4/);
    expect(video.muted).toBe(true);
    expect(video.loop).toBe(true);
    expect(screen.queryByTestId("flashlight-layer")).toBeNull();
  });

  it("reduced motion shows the static visual and mounts no video", () => {
    stubMatchMedia(true);
    render(<BuildingScreen />);
    expect(screen.getByTestId("search-loading-static")).toBeInTheDocument();
    expect(screen.queryByTestId("search-video")).toBeNull();
  });

  it("a video error falls back to the static visual without touching pipeline status", () => {
    render(<BuildingScreen />);
    act(() => void screen.getByTestId("search-video").dispatchEvent(new Event("error")));
    expect(screen.getByTestId("search-loading-static")).toBeInTheDocument();
    expect(screen.getByTestId("status-layer")).toBeInTheDocument();
  });
});

describe("found-card pop sound", () => {
  it("plays exactly one pop per strict increase of the distinct card count", () => {
    render(<BuildingScreen />);
    add(mkCard("a"));
    expect(pop.fn).toHaveBeenCalledTimes(1);
    add(mkCard("b"));
    expect(pop.fn).toHaveBeenCalledTimes(2);
  });

  it("a replayed card.added for an existing id is silent", () => {
    render(<BuildingScreen />);
    add(mkCard("a"));
    add(mkCard("a"));
    add(mkCard("a", "renamed"));
    expect(pop.fn).toHaveBeenCalledTimes(1);
  });

  it("a throwing audio helper does not break the screen", () => {
    pop.throws = true;
    render(<BuildingScreen />);
    expect(() => add(mkCard("a"))).not.toThrow();
    expect(screen.getByText(/1 card found/)).toBeInTheDocument();
  });
});

describe("found-card pop model and media isolation (task 4)", () => {
  it("property: pops equal the number of strict increases of the distinct card count", async () => {
    const fc = await import("fast-check");
    fc.assert(
      fc.property(fc.array(fc.constantFrom("a", "b", "c", "d", "e"), { maxLength: 15 }), (ids) => {
        cleanup();
        st().reset();
        useSessionStore.setState({ screen: "building", sessionId: "sess" });
        pop.fn.mockClear();
        render(<BuildingScreen />);
        const seen = new Set<string>();
        let increases = 0;
        for (const id of ids) {
          if (!seen.has(id)) {
            seen.add(id);
            increases += 1;
          }
          add(mkCard(id));
        }
        expect(pop.fn).toHaveBeenCalledTimes(increases);
      }),
      { numRuns: 30 }
    );
  });

  it("the video asset never enters the store, JSON export or PDF request", async () => {
    render(<BuildingScreen />);
    add(mkCard("a"));
    const json = st().exportJSON().toLowerCase();
    expect(json).not.toMatch(/mp4|search_video|search-video/);
    expect(JSON.stringify(Array.from(st().cards.values())).toLowerCase()).not.toMatch(/mp4|search_video/);

    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, blob: async () => new Blob(["x"]) });
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => {} }));
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { ExportControls } = await import("../src/components/ExportControls");
    cleanup();
    render(<ExportControls />);
    screen.getByText("Export PDF").click();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(String(fetchMock.mock.calls[0][1].body).toLowerCase()).not.toMatch(/mp4|search_video/);
    vi.unstubAllGlobals();
  });
});
