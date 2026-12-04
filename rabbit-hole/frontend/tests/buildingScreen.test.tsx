/**
 * BuildingScreen: progress labels (Property 8) and the dark-until-loaded flashlight
 * screen (Properties 34, 35, 36).
 * **Validates: Requirements 3.3, 13.1 to 13.15, 10.10, 11.16, 11.17**
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as fc from "fast-check";
import type { FlowHarness } from "./flowHarness";

const h = vi.hoisted(() => ({ props: null, mounts: 0 }) as FlowHarness);
vi.mock("@xyflow/react", async (orig) => {
  const { makeFlowMock } = await import("./flowHarness");
  return makeFlowMock(await orig(), h);
});
vi.mock("../src/hooks/useSSE", () => ({ useSSE: () => ({ status: "open" }) }));

import { BuildingScreen, STEP_LABELS, LIGHTS_ON_MS } from "../src/screens/BuildingScreen";
import { DECORATIVE_CLUES } from "../src/components/building/FlashlightLayer";
import { ExportControls } from "../src/components/ExportControls";
import { COLORS } from "../src/components/board/cards/cardStyles";
import { contrastRatio } from "../src/lib/flickerPlan";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card, PipelineResult } from "../src/types";

const st = () => useSessionStore.getState();

const KNOWN_STEPS = [
  "article_fetch",
  "entity_extraction",
  "searching_sources",
  "retrieving_sources",
  "building_relationships",
  "building_trail",
  "identifying_turning_point",
  "reconnecting",
];

describe("Property 8: Progress labels cover all pipeline steps", () => {
  it("every known pipeline step has a non-empty label in STEP_LABELS", () => {
    fc.assert(
      fc.property(fc.constantFrom(...KNOWN_STEPS), (step) => {
        const label = STEP_LABELS[step];
        expect(label).toBeDefined();
        expect(typeof label).toBe("string");
        expect(label.length).toBeGreaterThan(0);
      }),
      { numRuns: KNOWN_STEPS.length * 3 },
    );
  });

  it("all KNOWN_STEPS are covered by STEP_LABELS", () => {
    KNOWN_STEPS.forEach((step) => {
      expect(STEP_LABELS).toHaveProperty(step);
      expect(STEP_LABELS[step].length).toBeGreaterThan(0);
    });
  });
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

function mkCard(id: string, title: string): Card {
  return {
    id, type: "person", title, body: null, date: null,
    source_id: "s1", is_turning_point: false, is_ghost: false,
  };
}

function result(cards: Card[]): PipelineResult {
  return {
    session_id: "sess",
    cards,
    links: [],
    sources: [{ id: "s1", url: "https://example.com/a", title: "A", publisher: null,
      published_at: null, retrieved_at: "2024-01-01T00:00:00Z", excerpt: "x" } as any],
    trail: cards.map((c) => c.id),
    turning_point: { card_id: cards[0]?.id ?? "", explanation: "e", source_id: "s1" },
    runner_ups: [],
  };
}

/** Mirrors App: the building screen stays mounted through the store's switch to "board". */
function Host() {
  const screenName = useSessionStore((s) => s.screen);
  return screenName === "building" || screenName === "board"
    ? <BuildingScreen />
    : <div data-testid="other-screen" />;
}

const BOARD_TESTIDS = ["board", "board-cork", "ambient-dark", "overhead-glow", "overhead-dim"];

function expectDark() {
  for (const id of BOARD_TESTIDS) expect(screen.queryByTestId(id)).toBeNull();
  expect(screen.queryByTestId("flow-pane")).toBeNull();
}

beforeEach(() => {
  stubMatchMedia(false);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  useSessionStore.getState().reset();
  useSessionStore.setState({ screen: "building", sessionId: "sess" });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  useSessionStore.getState().reset();
});

describe("Property 34: Dark_Screen shows no board content while running", () => {
  it("renders only the dark screen, status layer and search video at the start", () => {
    render(<Host />);
    expectDark();
    expect(screen.getByTestId("building-screen")).toHaveAttribute("data-lit", "false");
    expect(screen.getByTestId("building-screen").style.background).toBe("rgb(5, 5, 5)");
    expect(screen.getByTestId("search-video")).toBeInTheDocument();
    expect(screen.getByTestId("status-layer")).toBeInTheDocument();
    expect(screen.queryByTestId("detective-animation")).toBeNull();
  });

  it("shows no cards while cards stream in, but counts them in the status layer", () => {
    render(<Host />);
    act(() => {
      st().applySSEEvent({ type: "pipeline.step", data: { step: "EntityExtractor" } });
      st().applySSEEvent({ type: "card.added", data: mkCard("a", "Zebulon Quark") } as any);
      st().applySSEEvent({ type: "card.added", data: mkCard("b", "Marlowe Finch") } as any);
    });
    expectDark();
    expect(screen.queryByText("Zebulon Quark")).toBeNull();
    expect(screen.queryByText("Marlowe Finch")).toBeNull();
    expect(screen.getByText(/2 cards found/)).toBeVisible();
    expect(screen.queryByTestId("lights-on-overlay")).toBeNull();
  });

  it("status text is readable: labelled, announced politely, above the dark layer, 4.5:1 contrast", () => {
    render(<Host />);
    act(() => st().applySSEEvent({ type: "pipeline.step", data: { step: "ArticleFetcher" } }));
    const label = screen.getByText("Fetching article");
    expect(label).toBeVisible();
    expect(label).toHaveAttribute("role", "status");
    expect(label).toHaveAttribute("aria-live", "polite");
    expect(label.closest("[aria-hidden='true']")).toBeNull();
    const layer = screen.getByTestId("status-layer");
    expect(layer.style.zIndex).toBe("10");
    expect(layer.contains(label)).toBe(true);
    expect(screen.getByTestId("search-video").contains(label)).toBe(false);
    expect(contrastRatio(COLORS.amber, "#050505")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(COLORS.grey, "#050505")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#ff8a80", "#050505")).toBeGreaterThanOrEqual(4.5);
  });

  it("loops the muted search video while running (replaces the moving beam)", () => {
    render(<Host />);
    const video = screen.getByTestId("search-video") as HTMLVideoElement;
    expect(video.loop).toBe(true);
    expect(video.muted).toBe(true);
    expect(screen.queryByTestId("flashlight-beam")).toBeNull();
  });
});
describe("Lights_On_Transition", () => {
  it("unmounts the search video immediately and shows the board with its lighting layers", () => {
    render(<Host />);
    act(() => {
      st().applySSEEvent({ type: "pipeline.complete", data: result([mkCard("a", "Alice"), mkCard("b", "Bob")]) });
    });
    expect(st().screen).toBe("board");
    expect(screen.queryByTestId("search-video")).toBeNull();
    expect(screen.getByTestId("building-screen")).toHaveAttribute("data-lit", "true");
    expect(screen.getByTestId("board")).toBeInTheDocument();
    expect(screen.getByTestId("ambient-dark")).toBeInTheDocument();
    expect(screen.getByTestId("overhead-glow")).toBeInTheDocument();
    const overlay = screen.getByTestId("lights-on-overlay");
    expect(overlay).toHaveAttribute("aria-hidden", "true");
    expect(overlay.style.pointerEvents).toBe("none");
  });

  it("finishes within 600 ms with at most 3 flashes, each at least 350 ms apart", () => {
    expect(LIGHTS_ON_MS).toBeLessThanOrEqual(600);
    render(<Host />);
    act(() => st().applySSEEvent({ type: "pipeline.complete", data: result([mkCard("a", "Alice")]) }));
    const overlay = screen.getByTestId("lights-on-overlay");
    expect(overlay.style.animation).toContain(`${LIGHTS_ON_MS}ms`);

    const css = Array.from(document.querySelectorAll("style")).map((s) => s.textContent).join("\n");
    const block = /@keyframes rh-lights-on\s*\{([^]*?)\n\s*\}\s*(?:\n|$)/.exec(css)?.[1] ?? "";
    const frames = [...block.matchAll(/(\d+(?:\.\d+)?)%\s*\{\s*opacity:\s*([\d.]+)/g)].map((m) => ({
      ms: (Number(m[1]) / 100) * LIGHTS_ON_MS,
      opacity: Number(m[2]),
    }));
    expect(frames.length).toBeGreaterThanOrEqual(3);
    expect(frames[frames.length - 1]).toEqual({ ms: LIGHTS_ON_MS, opacity: 0 });
    // A flash is a local minimum of overlay opacity (the board briefly brightens).
    const flashes = frames
      .slice(1, -1)
      .filter((f, i) => f.opacity < frames[i].opacity && f.opacity < frames[i + 2].opacity);
    expect(flashes.length).toBeLessThanOrEqual(3);
    for (let i = 1; i < flashes.length; i++) {
      expect(flashes[i].ms - flashes[i - 1].ms).toBeGreaterThanOrEqual(350);
    }
    // Never more than 3 flashes in any one-second window (trivial inside 600 ms).
    expect(flashes.length).toBeLessThanOrEqual(3);
  });

  it("reduced motion swaps at once with no animation overlay", () => {
    stubMatchMedia(true);
    render(<Host />);
    expect(screen.getByTestId("search-loading-static")).toBeInTheDocument();
    expect(screen.queryByTestId("search-video")).toBeNull();
    act(() => st().applySSEEvent({ type: "pipeline.complete", data: result([mkCard("a", "Alice")]) }));
    expect(screen.queryByTestId("lights-on-overlay")).toBeNull();
    expect(screen.queryByTestId("search-video")).toBeNull();
    expect(screen.getByTestId("board")).toBeInTheDocument();
    expect(screen.getByTestId("overhead-glow")).toBeInTheDocument();
  });
});

describe("Error handling", () => {
  it("stays dark, removes the search video, and keeps the message and Back button operable", () => {
    render(<Host />);
    expect(screen.getByTestId("search-video")).toBeInTheDocument();
    act(() => st().applySSEEvent({ type: "pipeline.error", data: { message: "Could not fetch article" } }));
    expectDark();
    expect(screen.queryByTestId("search-video")).toBeNull();
    expect(screen.getByTestId("building-screen")).toHaveAttribute("data-lit", "false");
    expect(screen.queryByTestId("lights-on-overlay")).toBeNull();
    const alert = screen.getByRole("alert");
    expect(alert).toBeVisible();
    expect(alert).toHaveTextContent("Could not fetch article");
    const back = screen.getByRole("button", { name: /back/i });
    expect(back).toBeVisible();
    fireEvent.click(back);
    expect(st().screen).toBe("home");
  });

  it("shows the error text and no board content", () => {
    render(<Host />);
    act(() => st().applySSEEvent({ type: "pipeline.error", data: { message: "boom" } }));
    expect(screen.getByRole("alert")).toHaveTextContent("boom");
    expectDark();
  });
});

describe("Property 35: clues never reach the store or exports", () => {
  it("clues are absent from store, JSON export and the PDF request", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, blob: async () => new Blob(["x"]) });
    vi.stubGlobal("fetch", fetchMock);
    vi.useRealTimers();

    const titles = fc.stringMatching(/^[A-Z][a-z]{2,8}$/);
    await fc.assert(
      fc.asyncProperty(fc.uniqueArray(titles, { minLength: 1, maxLength: 5 }), async (names) => {
        useSessionStore.getState().reset();
        useSessionStore.setState({ screen: "building", sessionId: "sess" });
        fetchMock.mockClear();

        const { unmount } = render(<Host />);
        expect(screen.getByTestId("search-video")).toBeInTheDocument();
        const cards = names.map((n, i) => mkCard(`c${i}`, n));
        act(() => {
          cards.forEach((c) => st().applySSEEvent({ type: "card.added", data: c } as any));
          st().applySSEEvent({ type: "pipeline.complete", data: result(cards) });
        });
        unmount();

        expect(Array.from(st().cards.keys()).sort()).toEqual(cards.map((c) => c.id).sort());
        expect(st().links.size).toBe(0);

        const json = st().exportJSON();
        const { unmount: unmountExport } = render(<ExportControls />);
        fireEvent.click(screen.getByText(/pdf/i));
        await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
        const pdfBody = String(fetchMock.mock.calls[0][1].body);
        unmountExport();

        for (const text of [json, pdfBody, JSON.stringify(Array.from(st().cards.values()))]) {
          for (const m of ["decorative", "footprints", "fingerprint", "rh-clue", "flashlight"]) {
            expect(text).not.toContain(m);
          }
          for (const clue of DECORATIVE_CLUES) {
            if (clue.label) expect(text).not.toContain(`"${clue.label}"`);
          }
        }
      }),
      { numRuns: 25 },
    );
  });
});

describe("Property 36: reduced motion freezes the Building_Screen", () => {
  it("shows a static visual, no video and no timers while running", () => {
    stubMatchMedia(true);
    render(<Host />);
    expect(screen.getByTestId("search-loading-static")).toBeInTheDocument();
    expect(screen.queryByTestId("search-video")).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    act(() => void vi.advanceTimersByTime(30_000));
    expect(screen.getByTestId("search-loading-static")).toBeInTheDocument();
    expectDark();
  });
});
