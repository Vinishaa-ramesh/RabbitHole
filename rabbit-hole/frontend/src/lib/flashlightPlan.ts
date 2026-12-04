// Pure Flashlight_Beam scheduler (design §13, Requirement 13.2).
// Randomness is injected so limits are testable without timers.

export const FLASHLIGHT_LIMITS = {
  minIntervalMs: 1000,
  maxIntervalMs: 3000,
  minPercent: 4,
  maxPercent: 96,
};

export interface FlashlightPosition {
  x: number; // % of viewport
  y: number; // % of viewport
  atMs: number;
}

function unit(rng: () => number): number {
  const v = rng();
  if (!Number.isFinite(v)) return 0;
  return Math.min(Math.max(v, 0), 1);
}

function between(lo: number, hi: number, t: number): number {
  return lo + (hi - lo) * t;
}

/**
 * Plan the next beam move: scheduled between 1000 and 3000 ms after
 * `lastMoveAtMs`, with x/y independently sampled in [4, 96] percent.
 */
export function planNextBeamMove(
  rng: () => number,
  lastMoveAtMs: number,
): FlashlightPosition {
  const { minIntervalMs, maxIntervalMs, minPercent, maxPercent } =
    FLASHLIGHT_LIMITS;
  // Whole milliseconds avoid floating-point gaps like 999.9999 ms.
  const delay = Math.round(between(minIntervalMs, maxIntervalMs, unit(rng)));
  return {
    atMs: lastMoveAtMs + delay,
    x: between(minPercent, maxPercent, unit(rng)),
    y: between(minPercent, maxPercent, unit(rng)),
  };
}
