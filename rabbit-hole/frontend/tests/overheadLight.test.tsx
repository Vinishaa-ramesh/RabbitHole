/**
 * Overhead_Light flicker limits with fake timers (task 6.7).
 * Validates: Requirements 1.7, 1.8, 1.9, 1.12, 11.12
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, render, renderHook, screen } from "@testing-library/react";
import OverheadLight from "../src/components/OverheadLight";
import { useOverheadLight } from "../src/hooks/useOverheadLight";
import { FLICKER_LIMITS, contrastUnderOverlay } from "../src/lib/flickerPlan";
import { INK, COLORS } from "../src/components/board/cards/cardStyles";

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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

interface Ev {
  start: number;
  end: number;
  kind: "slight" | "dark";
  level: number;
}

/** Advance in 1 ms steps, recording each non-steady period. */
function record(
  get: () => { intensity: number; dim: number },
  totalMs: number,
): Ev[] {
  const events: Ev[] = [];
  let cur: Ev | null = null;
  for (let t = 0; t <= totalMs; t++) {
    const { intensity, dim } = get();
    const active = intensity !== 1 || dim !== 0;
    if (active && !cur) {
      cur = {
        start: t,
        end: t,
        kind: dim > 0 ? "dark" : "slight",
        level: dim > 0 ? dim : 1 - intensity,
      };
    } else if (!active && cur) {
      cur.end = t;
      events.push(cur);
      cur = null;
    }
    act(() => {
      vi.advanceTimersByTime(1);
    });
  }
  return events;
}

beforeEach(() => {
  vi.useFakeTimers();
  stubMatchMedia(false);
  setHidden(false);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  setHidden(false);
});

describe("Overhead_Light flicker limits", () => {
  it("keeps durations, levels, dark spacing and event rate within limits", () => {
    const { result } = renderHook(() => useOverheadLight(seeded(7)));
    const events = record(() => result.current, 180_000);

    expect(events.length).toBeGreaterThan(10);
    expect(events.some((e) => e.kind === "dark")).toBe(true);
    expect(events.some((e) => e.kind === "slight")).toBe(true);

    for (const e of events) {
      const dur = e.end - e.start;
      if (e.kind === "slight") {
        expect(dur).toBeLessThanOrEqual(FLICKER_LIMITS.slightMaxMs + 1);
        expect(e.level).toBeLessThanOrEqual(FLICKER_LIMITS.slightMaxDrop + 1e-9);
        expect(e.level).toBeGreaterThanOrEqual(0.08 - 1e-9);
      } else {
        expect(e.level).toBeGreaterThanOrEqual(FLICKER_LIMITS.darkMinDrop - 1e-9);
        expect(dur).toBeLessThanOrEqual(FLICKER_LIMITS.darkMaxMs + 1);
        expect(e.level).toBeLessThanOrEqual(FLICKER_LIMITS.darkOverlayMax + 1e-9);
      }
      expect(e.level).toBeGreaterThan(0);
    }

    const darks = events.filter((e) => e.kind === "dark");
    for (let i = 1; i < darks.length; i++) {
      expect(darks[i].start - darks[i - 1].start).toBeGreaterThanOrEqual(
        FLICKER_LIMITS.darkMinGapMs,
      );
    }

    // No more than 3 flashes in any 1 s window (Requirement 1.7/1.8).
    for (let i = 0; i < events.length; i++) {
      const inWindow = events.filter(
        (e) => e.start >= events[i].start && e.start < events[i].start + 1000,
      );
      expect(inWindow.length).toBeLessThanOrEqual(3);
    }
    for (let i = 1; i < events.length; i++) {
      expect(events[i].start - events[i - 1].start).toBeGreaterThanOrEqual(
        FLICKER_LIMITS.minEventGapMs - 1,
      );
    }
  });

  it("keeps card text at >= 3:1 contrast under the strongest dim overlay", () => {
    for (const ink of Object.values(INK)) {
      expect(
        contrastUnderOverlay(ink, COLORS.agedPaper, FLICKER_LIMITS.darkOverlayMax),
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it("renders both layers aria-hidden with pointer-events none and never exceeds limits", () => {
    vi.spyOn(Math, "random").mockImplementation(seeded(11));
    render(<OverheadLight />);
    const glow = screen.getByTestId("overhead-glow");
    const dim = screen.getByTestId("overhead-dim");
    let maxDim = 0;
    let minGlow = 1;
    for (let t = 0; t < 60_000; t += 10) {
      act(() => {
        vi.advanceTimersByTime(10);
      });
      maxDim = Math.max(maxDim, Number(dim.style.opacity));
      minGlow = Math.min(minGlow, Number(glow.style.opacity));
      for (const el of [glow, dim]) {
        expect(el).toHaveAttribute("aria-hidden", "true");
        expect(el.style.pointerEvents).toBe("none");
      }
    }
    expect(maxDim).toBeLessThanOrEqual(FLICKER_LIMITS.darkOverlayMax + 1e-9);
    expect(minGlow).toBeGreaterThanOrEqual(1 - FLICKER_LIMITS.slightMaxDrop - 1e-9);
    expect(minGlow).toBeLessThan(1);
  });
});

describe("reduced motion (Requirement 1.12)", () => {
  it("produces no flicker and steady intensity", () => {
    stubMatchMedia(true);
    const { result } = renderHook(() => useOverheadLight(seeded(7)));
    expect(record(() => result.current, 60_000)).toHaveLength(0);
    expect(result.current).toEqual({ intensity: 1, dim: 0 });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("renders steady layers in the component", () => {
    stubMatchMedia(true);
    render(<OverheadLight />);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByTestId("overhead-glow").style.opacity).toBe("1");
    expect(screen.getByTestId("overhead-dim").style.opacity).toBe("0");
  });
});

describe("document.hidden", () => {
  it("pauses flicker while hidden and resumes when visible", () => {
    const { result } = renderHook(() => useOverheadLight(seeded(3)));
    act(() => {
      setHidden(true);
    });
    expect(vi.getTimerCount()).toBe(0);
    expect(record(() => result.current, 60_000)).toHaveLength(0);
    expect(result.current).toEqual({ intensity: 1, dim: 0 });

    act(() => {
      setHidden(false);
    });
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    expect(record(() => result.current, 30_000).length).toBeGreaterThan(0);
  });

  it("clears timers on unmount", () => {
    const { unmount } = renderHook(() => useOverheadLight(seeded(3)));
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
