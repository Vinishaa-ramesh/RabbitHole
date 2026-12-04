// Pure Overhead_Light flicker scheduler (design §13, Requirements 1.7-1.9).
// Randomness and time are injected so limits are testable without timers.

export const FLICKER_LIMITS = {
  slightMaxMs: 300,
  slightMaxDrop: 0.2, // Requirement 1.7
  darkMaxMs: 400,
  darkMinDrop: 0.35, // a dark flicker is clearly visible: overlay opacity at least this
  darkMinGapMs: 15000, // Requirement 1.8
  minEventGapMs: 1000, // at most 1 event/s, so never more than 3 flashes in a second
  darkOverlayMax: 0.4, // keeps card text at least 3:1 (Requirement 1.9)
};

export type FlickerEvent = {
  atMs: number;
  durationMs: number;
  kind: "slight" | "dark";
  /**
   * slight: fractional drop in light intensity (0 < level <= slightMaxDrop).
   * dark: opacity of the black dimming overlay (0 < level <= darkOverlayMax).
   */
  level: number;
};

const MIN_DURATION_MS = 40;
const MIN_LEVEL_FRACTION = 0.4; // slight drop falls in [0.08, 0.20]
const MIN_WAIT_MS = 500;
const MAX_EXTRA_WAIT_MS = 4000;
const DARK_PROBABILITY = 0.25;

function unit(rng: () => number): number {
  const v = rng();
  if (!Number.isFinite(v)) return 0;
  return Math.min(Math.max(v, 0), 1);
}

function between(lo: number, hi: number, t: number): number {
  return lo + (hi - lo) * t;
}

/**
 * Plan the next flicker. The event starts no sooner than `nowMs` and no sooner
 * than `minEventGapMs` after the last event. A dark flicker is only chosen when
 * at least `darkMinGapMs` separates it from the previous dark flicker.
 */
export function planNextFlicker(
  rng: () => number,
  lastEventAtMs: number,
  lastDarkAtMs: number,
  nowMs: number,
): FlickerEvent {
  const wait = between(MIN_WAIT_MS, MIN_WAIT_MS + MAX_EXTRA_WAIT_MS, unit(rng));
  // Whole milliseconds: avoids floating-point gaps like 999.9999 ms.
  let atMs = Math.ceil(
    Math.max(nowMs + wait, lastEventAtMs + FLICKER_LIMITS.minEventGapMs),
  );

  const wantsDark = unit(rng) < DARK_PROBABILITY;
  const darkAllowed = atMs - lastDarkAtMs >= FLICKER_LIMITS.darkMinGapMs;

  if (wantsDark && darkAllowed) {
    return {
      atMs,
      kind: "dark",
      durationMs: Math.round(
        between(MIN_DURATION_MS, FLICKER_LIMITS.darkMaxMs, unit(rng)),
      ),
      level: between(
        FLICKER_LIMITS.darkMinDrop,
        FLICKER_LIMITS.darkOverlayMax,
        unit(rng),
      ),
    };
  }

  atMs = Math.ceil(
    Math.max(atMs, lastEventAtMs + FLICKER_LIMITS.minEventGapMs),
  );
  return {
    atMs,
    kind: "slight",
    durationMs: Math.round(
      between(MIN_DURATION_MS, FLICKER_LIMITS.slightMaxMs, unit(rng)),
    ),
    level: between(
      FLICKER_LIMITS.slightMaxDrop * MIN_LEVEL_FRACTION,
      FLICKER_LIMITS.slightMaxDrop,
      unit(rng),
    ),
  };
}

// ---- Contrast helpers (WCAG 2.x), used by tests for Requirement 1.9 ----

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace(/^#/, "");
  const full =
    h.length === 3
      ? h
          .split("")
          .map((c) => c + c)
          .join("")
      : h;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    throw new Error(`Invalid hex colour: ${hex}`);
  }
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function channelLuminance(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex);
  return (
    0.2126 * channelLuminance(r) +
    0.7152 * channelLuminance(g) +
    0.0722 * channelLuminance(b)
  );
}

export function contrastRatio(fgHex: string, bgHex: string): number {
  const a = relativeLuminance(fgHex);
  const b = relativeLuminance(bgHex);
  const [hi, lo] = a >= b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

/** Composite a colour under a black overlay of the given opacity; returns an [r,g,b] hex string. */
export function darkenHex(hex: string, overlayOpacity: number): string {
  const k = 1 - Math.min(Math.max(overlayOpacity, 0), 1);
  const to = (v: number) =>
    Math.round(v * k)
      .toString(16)
      .padStart(2, "0");
  const [r, g, b] = parseHex(hex);
  return `#${to(r)}${to(g)}${to(b)}`;
}

/** Contrast of ink on paper when both sit under a black overlay. */
export function contrastUnderOverlay(
  inkHex: string,
  paperHex: string,
  overlayOpacity: number,
): number {
  return contrastRatio(
    darkenHex(inkHex, overlayOpacity),
    darkenHex(paperHex, overlayOpacity),
  );
}
