import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { useReducedMotion } from "../../hooks/useReducedMotion";
import { planNextBeamMove } from "../../lib/flashlightPlan";

/** Seeded PRNG so the decorative layout is identical on every render (Requirements 13.11, 13.13). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type ClueKind = "footprints" | "date" | "fingerprint" | "question";

export interface DecorativeClue {
  id: number;
  kind: ClueKind;
  /** Percent of layer width / height. */
  x: number;
  y: number;
  rotation: number;
  /** Fixed decorative text (MM/DD) for date clues; not a story date and not ISO. */
  label?: string;
}

const KINDS: ClueKind[] = ["footprints", "date", "fingerprint", "question"];
const DATES = ["03/14", "07/02", "11/29", "05/21", "09/08", "12/16"];
const CLUE_COUNT = 28;
const SEED = 17;

/** Reveal radius, in percent of the viewport (distance measured in percent space). */
export const REVEAL_RADIUS = 16;
/** Fixed beam position used under reduced motion. */
export const STATIC_BEAM = Object.freeze({ x: 50, y: 50 });
/** Number of clues guaranteed to sit inside the static reduced-motion beam. */
const STATIC_CLUES = 4;

const round = (v: number, p: number) => Math.round(v * p) / p;

function buildClues(): DecorativeClue[] {
  const rnd = mulberry32(SEED);
  const out: DecorativeClue[] = [];
  for (let i = 0; i < CLUE_COUNT; i++) {
    const kind = KINDS[Math.floor(rnd() * KINDS.length)];
    let x: number;
    let y: number;
    if (i < STATIC_CLUES) {
      // Placed around the fixed reduced-motion beam so it always lights some clues.
      const angle = (i / STATIC_CLUES) * Math.PI * 2 + rnd() * 0.5;
      const r = 4 + rnd() * (REVEAL_RADIUS - 8);
      x = STATIC_BEAM.x + Math.cos(angle) * r;
      y = STATIC_BEAM.y + Math.sin(angle) * r;
    } else {
      x = 4 + rnd() * 88;
      y = 6 + rnd() * 84;
    }
    out.push({
      id: i,
      kind,
      x: round(x, 100),
      y: round(y, 100),
      rotation: round(rnd() * 50 - 25, 10),
      label: kind === "date" ? DATES[Math.floor(rnd() * DATES.length)] : undefined,
    });
  }
  return out;
}

/** Generated once at module load; never stored in the session store, cards or exports. */
export const DECORATIVE_CLUES: readonly DecorativeClue[] = Object.freeze(
  buildClues().map((c) => Object.freeze(c)),
);

/** True when a clue at (x, y) is inside the beam centred on `beam`. */
export function isClueRevealed(
  clue: Pick<DecorativeClue, "x" | "y">,
  beam: { x: number; y: number },
): boolean {
  return Math.hypot(clue.x - beam.x, clue.y - beam.y) <= REVEAL_RADIUS;
}

const INK = "#c9b896";

function ClueGlyph({ clue }: { clue: DecorativeClue }) {
  switch (clue.kind) {
    case "footprints":
      return (
        <svg width="34" height="30" viewBox="0 0 34 30" fill={INK} aria-hidden="true">
          <ellipse cx="8" cy="20" rx="4" ry="7" />
          <ellipse cx="25" cy="9" rx="4" ry="7" />
        </svg>
      );
    case "fingerprint":
      return (
        <svg
          width="30"
          height="30"
          viewBox="0 0 30 30"
          fill="none"
          stroke={INK}
          strokeWidth="1.5"
          aria-hidden="true"
        >
          <ellipse cx="15" cy="15" rx="12" ry="14" />
          <ellipse cx="15" cy="15" rx="8" ry="10" />
          <ellipse cx="15" cy="15" rx="4" ry="6" />
        </svg>
      );
    case "date":
      return <span style={{ fontFamily: "monospace", fontSize: 14, color: INK }}>{clue.label}</span>;
    default:
      return (
        <span style={{ fontFamily: "serif", fontSize: 26, fontWeight: 700, color: INK }}>?</span>
      );
  }
}

const layerStyle: CSSProperties = {
  position: "fixed",
  inset: 0,
  overflow: "hidden",
  pointerEvents: "none",
};

/** Soft-edged radial hole in a near-black overlay, centred on the beam. */
function darkOverlay(beam: { x: number; y: number }): string {
  const inner = REVEAL_RADIUS * 0.6;
  const outer = REVEAL_RADIUS * 1.1;
  return `radial-gradient(circle at ${beam.x}% ${beam.y}%, rgba(0,0,0,0) 0%, rgba(0,0,0,0.05) ${inner}vmin, rgba(0,0,0,0.94) ${outer}vmin)`;
}

/**
 * Building-screen flashlight: a dark overlay with a beam that jumps to random positions every
 * 1 to 3 seconds, revealing fixed Decorative_Clues only while the beam is near them.
 * Purely visual and aria-hidden. It reads nothing from the story, pipeline or store, and the
 * parent unmounts it when the pipeline completes or errors.
 */
export function FlashlightLayer() {
  const reduced = useReducedMotion();
  const [beam, setBeam] = useState<{ x: number; y: number }>({ ...STATIC_BEAM });

  useEffect(() => {
    if (reduced) {
      setBeam({ ...STATIC_BEAM });
      return;
    }

    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastMoveAt = performance.now();
    const rng = Math.random;

    const clear = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    };

    const schedule = () => {
      if (stopped || document.hidden) return;
      const next = planNextBeamMove(rng, lastMoveAt);
      const delay = Math.max(0, next.atMs - performance.now());
      timer = setTimeout(() => {
        timer = undefined;
        if (stopped || document.hidden) return;
        lastMoveAt = next.atMs;
        setBeam({ x: next.x, y: next.y });
        schedule();
      }, delay);
    };

    const onVisibility = () => {
      clear();
      if (!document.hidden) {
        // Resume scheduling from now, not mid-transit.
        lastMoveAt = performance.now();
        schedule();
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    schedule();
    return () => {
      stopped = true;
      clear();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [reduced]);

  return (
    <div
      data-testid="flashlight-layer"
      data-static={reduced ? "true" : "false"}
      aria-hidden="true"
      style={layerStyle}
    >
      {DECORATIVE_CLUES.map((clue) => {
        const revealed = isClueRevealed(clue, beam);
        return (
          <div
            key={clue.id}
            data-testid="decorative-clue"
            data-kind={clue.kind}
            data-revealed={revealed ? "true" : "false"}
            aria-hidden="true"
            style={{
              position: "absolute",
              left: `${clue.x}%`,
              top: `${clue.y}%`,
              transform: `rotate(${clue.rotation}deg)`,
              opacity: revealed ? 0.6 : 0,
              transition: reduced ? "none" : "opacity 0.4s ease-out",
              pointerEvents: "none",
            }}
          >
            <ClueGlyph clue={clue} />
          </div>
        );
      })}

      <div
        data-testid="flashlight-beam"
        aria-hidden="true"
        data-beam-x={beam.x}
        data-beam-y={beam.y}
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          background: darkOverlay(beam),
        }}
      />
    </div>
  );
}

export default FlashlightLayer;
