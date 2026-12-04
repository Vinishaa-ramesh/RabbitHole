/**
 * FlashlightLayer: beam movement, clue reveal, determinism, reduced motion, cleanup.
 * Feature: detective-board-redesign
 *   Property 34: the Flashlight_Beam moves only within the stated interval
 *   Property 35: clues are revealed only inside the beam and are deterministic
 *   Property 36: reduced motion freezes the layer
 * **Validates: Requirements 13.2, 13.3, 13.9, 13.10, 13.11, 13.12, 13.13, 10.10, 11.16, 11.17**
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import * as fc from "fast-check";
import {
  FlashlightLayer,
  DECORATIVE_CLUES,
  REVEAL_RADIUS,
  STATIC_BEAM,
  isClueRevealed,
  mulberry32,
} from "../src/components/building/FlashlightLayer";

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

function setHidden(hidden: boolean) {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event("visibilitychange"));
}

const beam = () => {
  const el = screen.getByTestId("flashlight-beam");
  return { x: Number(el.dataset.beamX), y: Number(el.dataset.beamY) };
};

function clueSignature(): string[] {
  return screen.getAllByTestId("decorative-clue").map((el) => {
    const e = el as HTMLElement;
    return [e.dataset.kind, e.style.left, e.style.top, e.style.transform, e.textContent].join("|");
  });
}

/** Replays values so each beam move lands somewhere new and predictable. */
function stubRandom(values: number[]) {
  let i = 0;
  return vi.spyOn(Math, "random").mockImplementation(() => values[i++ % values.length]);
}

beforeEach(() => {
  stubMatchMedia(false);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] });
});
afterEach(() => {
  cleanup();
  setHidden(false);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Property 34: beam moves only within the stated interval", () => {
  it("is aria-hidden, non-interactive and starts with a beam on screen", () => {
    render(<FlashlightLayer />);
    const layer = screen.getByTestId("flashlight-layer");
    expect(layer).toHaveAttribute("aria-hidden", "true");
    expect(layer.style.pointerEvents).toBe("none");
    expect(screen.getByTestId("flashlight-beam")).toHaveAttribute("aria-hidden", "true");
    for (const c of screen.getAllByTestId("decorative-clue")) {
      expect(c).toHaveAttribute("aria-hidden", "true");
      expect((c as HTMLElement).style.pointerEvents).toBe("none");
    }
  });

  it("does not move before 1000 ms and has moved within 3000 ms, to a position in [4, 96]", () => {
    stubRandom([0.0, 0.5, 0.25]); // first delay = 1000 ms, then x = 50, y = 27
    render(<FlashlightLayer />);
    const start = beam();
    act(() => void vi.advanceTimersByTime(999));
    expect(beam()).toEqual(start);
    act(() => void vi.advanceTimersByTime(1));
    const moved = beam();
    expect(moved).not.toEqual(start);
    expect(moved.x).toBeGreaterThanOrEqual(4);
    expect(moved.x).toBeLessThanOrEqual(96);
    expect(moved.y).toBeGreaterThanOrEqual(4);
    expect(moved.y).toBeLessThanOrEqual(96);

    // slowest possible delay: 3000 ms
    stubRandom([1, 0.1, 0.9]);
    cleanup();
    render(<FlashlightLayer />);
    const s2 = beam();
    act(() => void vi.advanceTimersByTime(2999));
    expect(beam()).toEqual(s2);
    act(() => void vi.advanceTimersByTime(1));
    expect(beam()).not.toEqual(s2);
  });

  it("keeps every observed beam position inside the margins and at least 1 s apart (property)", () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { minLength: 3, maxLength: 30 }), (vals) => {
        cleanup();
        vi.restoreAllMocks();
        stubRandom(vals);
        render(<FlashlightLayer />);
        let last = beam();
        let sinceChange = 0;
        for (let t = 0; t < 12_000; t += 100) {
          act(() => void vi.advanceTimersByTime(100));
          sinceChange += 100;
          const now = beam();
          expect(now.x).toBeGreaterThanOrEqual(4);
          expect(now.x).toBeLessThanOrEqual(96);
          expect(now.y).toBeGreaterThanOrEqual(4);
          expect(now.y).toBeLessThanOrEqual(96);
          if (now.x !== last.x || now.y !== last.y) {
            expect(sinceChange).toBeGreaterThanOrEqual(1000);
            sinceChange = 0;
            last = now;
          }
        }
      }),
      { numRuns: 20 },
    );
  });

  it("pauses while the document is hidden and resumes when visible", () => {
    stubRandom([0, 0.5, 0.25, 0, 0.75, 0.6]);
    render(<FlashlightLayer />);
    setHidden(true);
    const before = beam();
    act(() => void vi.advanceTimersByTime(10_000));
    expect(beam()).toEqual(before);
    setHidden(false);
    act(() => void vi.advanceTimersByTime(3000));
    expect(beam()).not.toEqual(before);
  });

  it("clears its timer on unmount", () => {
    render(<FlashlightLayer />);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    cleanup();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("Property 35: clues are revealed only inside the beam and are deterministic", () => {
  it("clue data-revealed and opacity match the beam distance after every move", () => {
    stubRandom([0, 0.2, 0.8, 0.1, 0.5, 0.5, 0.9, 0.9, 0.3]);
    render(<FlashlightLayer />);
    for (let i = 0; i < 6; i++) {
      const b = beam();
      screen.getAllByTestId("decorative-clue").forEach((el, idx) => {
        const inside = isClueRevealed(DECORATIVE_CLUES[idx], b);
        expect(el.dataset.revealed).toBe(inside ? "true" : "false");
        if (!inside) expect((el as HTMLElement).style.opacity).toBe("0");
      });
      act(() => void vi.advanceTimersByTime(3000));
    }
  });

  it("clue set is a fixed, frozen array identical across renders", () => {
    expect(Object.isFrozen(DECORATIVE_CLUES)).toBe(true);
    expect(DECORATIVE_CLUES.length).toBeGreaterThan(0);
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 4 }), fc.boolean(), (renders, reduced) => {
        stubMatchMedia(reduced);
        let first: string[] | null = null;
        for (let i = 0; i < renders; i++) {
          const { unmount } = render(<FlashlightLayer />);
          const sig = clueSignature();
          expect(sig).toHaveLength(DECORATIVE_CLUES.length);
          if (first === null) first = sig;
          else expect(sig).toEqual(first);
          unmount();
        }
      }),
      { numRuns: 30 },
    );
  });

  it("mulberry32 is deterministic and in [0, 1)", () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const a = mulberry32(seed);
        const b = mulberry32(seed);
        for (let i = 0; i < 10; i++) {
          const v = a();
          expect(v).toBe(b());
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThan(1);
        }
      }),
      { numRuns: 50 },
    );
  });

  it("date clues are short MM/DD labels, never ISO dates", () => {
    const dates = DECORATIVE_CLUES.filter((c) => c.kind === "date");
    expect(dates.length).toBeGreaterThan(0);
    for (const d of dates) {
      expect(d.label).toMatch(/^\d{2}\/\d{2}$/);
      expect(d.label).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    }
  });

  it("does not read the story, store or network", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    render(<FlashlightLayer />);
    act(() => void vi.advanceTimersByTime(5000));
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe("Property 36: reduced motion freezes the layer", () => {
  it("shows one stationary beam with the same clues revealed inside it", () => {
    stubMatchMedia(true);
    const spy = stubRandom([0.1, 0.2, 0.3]);
    render(<FlashlightLayer />);
    expect(screen.getByTestId("flashlight-layer")).toHaveAttribute("data-static", "true");
    expect(beam()).toEqual({ x: STATIC_BEAM.x, y: STATIC_BEAM.y });
    act(() => void vi.advanceTimersByTime(20_000));
    expect(beam()).toEqual({ x: STATIC_BEAM.x, y: STATIC_BEAM.y });
    expect(spy).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);

    const revealed = screen
      .getAllByTestId("decorative-clue")
      .filter((el) => el.dataset.revealed === "true");
    expect(revealed.length).toBeGreaterThan(0);
    for (const el of revealed) {
      const clue = DECORATIVE_CLUES[screen.getAllByTestId("decorative-clue").indexOf(el)];
      expect(Math.hypot(clue.x - STATIC_BEAM.x, clue.y - STATIC_BEAM.y)).toBeLessThanOrEqual(REVEAL_RADIUS);
    }
    for (const el of screen.getAllByTestId("decorative-clue")) {
      expect((el as HTMLElement).style.transition).toBe("none");
    }
  });

  it("renders identical beam, clues and positions on every render", () => {
    stubMatchMedia(true);
    const sigs: string[][] = [];
    const revealedSets: string[][] = [];
    for (let i = 0; i < 3; i++) {
      const { unmount } = render(<FlashlightLayer />);
      sigs.push(clueSignature());
      revealedSets.push(
        screen.getAllByTestId("decorative-clue").map((e) => e.dataset.revealed as string),
      );
      unmount();
    }
    expect(sigs[1]).toEqual(sigs[0]);
    expect(sigs[2]).toEqual(sigs[0]);
    expect(revealedSets[1]).toEqual(revealedSets[0]);
    expect(revealedSets[2]).toEqual(revealedSets[0]);
  });
});
