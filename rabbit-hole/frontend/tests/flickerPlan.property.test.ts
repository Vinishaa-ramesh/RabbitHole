/**
 * Feature: detective-board-redesign, Property 27: Flicker plans stay within the stated limits, now with a dark-flicker minimum drop
 * **Validates: Requirements 1.7, 1.8, 1.9, 1.12, 11.12, 11.19**
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import {
  FLICKER_LIMITS,
  planNextFlicker,
  contrastUnderOverlay,
  type FlickerEvent,
} from "../src/lib/flickerPlan";
import { COLORS } from "../src/lib/designTokens";

const rngArb = fc
  .array(fc.double({ min: 0, max: 1, noNaN: true }), { minLength: 1, maxLength: 16 })
  .map((vals) => {
    let i = 0;
    return () => vals[i++ % vals.length];
  });

describe("Feature: detective-board-redesign, Property 27: Flicker plans stay within the stated limits", () => {
  it("a single planned event respects duration, level, dark gap and min spacing", () => {
    fc.assert(
      fc.property(
        rngArb,
        fc.integer({ min: -100000, max: 1000000 }),
        fc.integer({ min: -100000, max: 1000000 }),
        fc.integer({ min: 0, max: 1000000 }),
        (rng, lastEvent, lastDark, now) => {
          const e = planNextFlicker(rng, lastEvent, lastDark, now);
          expect(e.atMs).toBeGreaterThanOrEqual(lastEvent + FLICKER_LIMITS.minEventGapMs);
          expect(e.atMs).toBeGreaterThanOrEqual(now);
          expect(e.durationMs).toBeGreaterThan(0);
          expect(e.level).toBeGreaterThan(0);
          if (e.kind === "slight") {
            expect(e.durationMs).toBeLessThanOrEqual(FLICKER_LIMITS.slightMaxMs);
            expect(e.level).toBeLessThanOrEqual(FLICKER_LIMITS.slightMaxDrop);
            expect(e.level).toBeGreaterThanOrEqual(0.08 - 1e-9);
          } else {
            expect(e.durationMs).toBeLessThanOrEqual(FLICKER_LIMITS.darkMaxMs);
            expect(e.level).toBeLessThanOrEqual(FLICKER_LIMITS.darkOverlayMax);
            expect(e.level).toBeGreaterThanOrEqual(0.35 - 1e-9);
            expect(e.atMs - lastDark).toBeGreaterThanOrEqual(FLICKER_LIMITS.darkMinGapMs);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it("chained plans keep every limit, including odd rng outputs", () => {
    const oddRng = fc.oneof(
      fc.double({ min: 0, max: 1, noNaN: true }),
      fc.constantFrom(NaN, Infinity, -Infinity, -1, 2),
    );
    fc.assert(
      fc.property(
        fc.array(oddRng, { minLength: 1, maxLength: 24 }),
        fc.integer({ min: 5, max: 60 }),
        (vals, steps) => {
          let i = 0;
          const rng = () => vals[i++ % vals.length];
          const events: FlickerEvent[] = [];
          let lastEvent = -Infinity;
          let lastDark = -Infinity;
          let now = 0;
          for (let s = 0; s < steps; s++) {
            const e = planNextFlicker(rng, lastEvent, lastDark, now);
            events.push(e);
            lastEvent = e.atMs;
            if (e.kind === "dark") lastDark = e.atMs;
            now = e.atMs + e.durationMs;
          }
          let prevDark: FlickerEvent | null = null;
          events.forEach((e, idx) => {
            if (idx > 0) {
              expect(e.atMs - events[idx - 1].atMs).toBeGreaterThanOrEqual(
                FLICKER_LIMITS.minEventGapMs,
              );
            }
            if (e.kind === "slight") {
              expect(e.durationMs).toBeLessThanOrEqual(FLICKER_LIMITS.slightMaxMs);
              expect(e.level).toBeLessThanOrEqual(FLICKER_LIMITS.slightMaxDrop);
              expect(e.level).toBeGreaterThanOrEqual(0.08 - 1e-9);
            } else {
              expect(e.durationMs).toBeLessThanOrEqual(FLICKER_LIMITS.darkMaxMs);
              expect(e.level).toBeLessThanOrEqual(FLICKER_LIMITS.darkOverlayMax);
              expect(e.level).toBeGreaterThanOrEqual(0.35 - 1e-9);
              if (prevDark) {
                expect(e.atMs - prevDark.atMs).toBeGreaterThanOrEqual(
                  FLICKER_LIMITS.darkMinGapMs,
                );
              }
              prevDark = e;
            }
          });
        },
      ),
      { numRuns: 100 },
    );
  });

  it("limits match the requirement values", () => {
    expect(FLICKER_LIMITS.slightMaxMs).toBe(300);
    expect(FLICKER_LIMITS.slightMaxDrop).toBe(0.2);
    expect(FLICKER_LIMITS.darkMaxMs).toBe(400);
    expect(FLICKER_LIMITS.darkMinGapMs).toBeGreaterThanOrEqual(15000);
    expect(FLICKER_LIMITS.minEventGapMs).toBeGreaterThanOrEqual(1000);
    expect(FLICKER_LIMITS.darkOverlayMax).toBeLessThanOrEqual(0.45);
    expect(FLICKER_LIMITS.darkMinDrop).toBe(0.35);
    expect(FLICKER_LIMITS.darkMinDrop).toBeLessThanOrEqual(FLICKER_LIMITS.darkOverlayMax);
  });

  it("card text keeps at least 3:1 contrast at any allowed overlay, including the maximum", () => {
    const ink = "#1a1510";
    const papers = [COLORS.agedPaper, COLORS.lightPaper];
    fc.assert(
      fc.property(
        fc.constantFrom(...papers),
        fc.double({ min: 0, max: FLICKER_LIMITS.darkOverlayMax, noNaN: true }),
        (paper, overlay) => {
          expect(contrastUnderOverlay(ink, paper, overlay)).toBeGreaterThanOrEqual(3);
        },
      ),
      { numRuns: 100 },
    );
    for (const paper of papers) {
      expect(
        contrastUnderOverlay(ink, paper, FLICKER_LIMITS.darkOverlayMax),
      ).toBeGreaterThanOrEqual(3);
    }
  });
});
