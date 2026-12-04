/**
 * Feature: detective-board-redesign, Property 34 (scheduler half): the Flashlight_Beam moves
 * only within the stated interval and margins.
 * **Validates: Requirements 13.2, 11.16**
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { FLASHLIGHT_LIMITS, planNextBeamMove } from "../src/lib/flashlightPlan";

/** Deterministic rng that replays a fixed list of values, then repeats the last. */
function seq(values: number[]): () => number {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}

const unit = fc.double({ min: 0, max: 1, noNaN: true });

describe("planNextBeamMove", () => {
  it("schedules 1000 to 3000 ms after the last move, with positions in [4, 96]", () => {
    fc.assert(
      fc.property(unit, unit, unit, fc.integer({ min: 0, max: 10_000_000 }), (a, b, c, last) => {
        const p = planNextBeamMove(seq([a, b, c]), last);
        expect(p.atMs - last).toBeGreaterThanOrEqual(1000);
        expect(p.atMs - last).toBeLessThanOrEqual(3000);
        expect(p.x).toBeGreaterThanOrEqual(4);
        expect(p.x).toBeLessThanOrEqual(96);
        expect(p.y).toBeGreaterThanOrEqual(4);
        expect(p.y).toBeLessThanOrEqual(96);
      }),
      { numRuns: 200 },
    );
  });

  it("is deterministic for a given rng sequence", () => {
    fc.assert(
      fc.property(unit, unit, unit, fc.integer({ min: 0, max: 1_000_000 }), (a, b, c, last) => {
        expect(planNextBeamMove(seq([a, b, c]), last)).toEqual(planNextBeamMove(seq([a, b, c]), last));
      }),
      { numRuns: 100 },
    );
  });

  it("stays within limits for out-of-range or non-finite rng output", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(-5, 7, NaN, Infinity, -Infinity),
        fc.integer({ min: 0, max: 100_000 }),
        (v, last) => {
          const p = planNextBeamMove(() => v, last);
          expect(p.atMs - last).toBeGreaterThanOrEqual(FLASHLIGHT_LIMITS.minIntervalMs);
          expect(p.atMs - last).toBeLessThanOrEqual(FLASHLIGHT_LIMITS.maxIntervalMs);
          expect(p.x).toBeGreaterThanOrEqual(4);
          expect(p.x).toBeLessThanOrEqual(96);
          expect(p.y).toBeGreaterThanOrEqual(4);
          expect(p.y).toBeLessThanOrEqual(96);
        },
      ),
      { numRuns: 50 },
    );
  });

  it("hits the exact interval and margin extremes", () => {
    expect(planNextBeamMove(() => 0, 500)).toEqual({ atMs: 1500, x: 4, y: 4 });
    expect(planNextBeamMove(() => 1, 500)).toEqual({ atMs: 3500, x: 96, y: 96 });
  });
});
