/**
 * Shared card styling utilities.
 */
import type React from "react";
import type { PaperStyle } from "../../../lib/paperStyle";
import corkTextureUrl from "../../../../assets/cork-texture.webp";
import woodFrameUrl from "../../../../assets/wood-frame.webp";

export const COLORS = {
  boardBackground: "#171615",
  corkSurface: "#302820",
  redAccent: "#B33A35",
  agedPaper: "#D9C7A2",
  lightPaper: "#E8E0D0",
  grey: "#A6A092",
  amber: "#D9A441",
} as const;

/** Cork / wood / pin palette (design §3). Assets are bundled; nothing is fetched remotely. */
export const BOARD_THEME = {
  corkTexture: `url(${corkTextureUrl})`,
  woodFrame: `url(${woodFrameUrl})`,
  pinHead: "radial-gradient(circle at 35% 30%, #e05a4f, #7a2420 80%)",
} as const;

/**
 * Text colours for paper cards. Each reaches >= 4.5:1 against agedPaper,
 * lightPaper and the written-note paper at steady light (Requirement 1.10).
 */
export const INK = {
  main: "#1f1a14",
  body: "#3d352b",
  label: "#4a4034",
  accent: "#862420", // darker red for dates on paper
} as const;

/**
 * Local system font stacks. No handwriting or typewriter font files are
 * bundled and third-party downloads are not allowed, so these fall back through
 * installed faces to the generic families.
 */
export const FONT_STACKS = {
  serif: "Georgia, 'Times New Roman', serif",
  handwriting: "'Bradley Hand', 'Segoe Print', 'Marker Felt', 'Comic Sans MS', cursive",
  typewriter: "'Courier New', Courier, 'Lucida Console', monospace",
} as const;

/** Reference look of a user Sticky_Note: square, saturated yellow, plain cursive. */
export const STICKY_NOTE_PAPER = "#f5e97e";

/** Muted ruled paper used by written_note cards (differs from STICKY_NOTE_PAPER). */
export const WRITTEN_NOTE_PAPER = "#CDC1A4";

export const CARD_TILT_RANGE = [-3, 3] as const;

/** Generate a deterministic tilt from a card id string. */
export function tiltForId(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) & 0xffff;
  }
  const range = CARD_TILT_RANGE[1] - CARD_TILT_RANGE[0];
  const tilt = CARD_TILT_RANGE[0] + (hash % (range * 10)) / 10;
  return Math.min(CARD_TILT_RANGE[1], Math.max(CARD_TILT_RANGE[0], tilt));
}

/** Zig-zag torn bottom edge. The other sides extend outside the box so the pin and shadows are not clipped. */
function tornBottomPolygon(): string {
  const steps = 12;
  const bleed = "-40px";
  const far = "calc(100% + 40px)";
  const pts = [`${bleed} ${bleed}`, `${far} ${bleed}`, `${far} 100%`];
  for (let i = steps; i >= 0; i--) {
    pts.push(`${((i / steps) * 100).toFixed(2)}% ${i % 2 === 0 ? "100%" : "98.5%"}`);
  }
  pts.push(`${bleed} 100%`);
  return `polygon(${pts.join(", ")})`;
}

/** Dog-eared (cut) bottom-right corner, the written-note shape. */
const DOG_EAR_POLYGON =
  "polygon(-40px -40px, calc(100% + 40px) -40px, calc(100% + 40px) calc(100% - 16px), calc(100% - 16px) 100%, -40px 100%)";

/** Per-paper-style CSS (design §12). */
export function paperStyleCss(style: PaperStyle): React.CSSProperties {
  switch (style) {
    case "clipping":
      // Off-white newsprint with a torn bottom edge and a serif body.
      return {
        fontFamily: FONT_STACKS.serif,
        clipPath: tornBottomPolygon(),
        borderRadius: 0,
        paddingBottom: 16,
      };
    case "written_note":
      // Ruled, aged paper with a dog-eared corner and a handwriting face.
      return {
        fontFamily: FONT_STACKS.handwriting,
        clipPath: DOG_EAR_POLYGON,
        backgroundImage:
          "repeating-linear-gradient(to bottom, transparent 0, transparent 17px, rgba(60,50,40,0.28) 17px, rgba(60,50,40,0.28) 18px)",
        borderRadius: "0 0 6px 6px",
        borderLeft: "2px solid rgba(134,36,32,0.55)",
      };
    case "printed_text":
    default:
      // Typed sheet with a typewriter face and a faint edge.
      return {
        fontFamily: FONT_STACKS.typewriter,
        border: "1px solid rgba(31,26,20,0.25)",
        borderRadius: 1,
      };
  }
}

export const baseCardStyle = (
  tilt: number,
  bg: string,
  paper: PaperStyle = "printed_text",
): React.CSSProperties => ({
  background: bg,
  color: INK.main, // paper cards need dark ink; the app theme text is light
  transform: `rotate(${tilt}deg)`,
  boxShadow: "3px 4px 12px rgba(0,0,0,0.5)",
  borderRadius: 2,
  padding: "14px 12px 10px",
  minWidth: 180,
  maxWidth: 220,
  fontFamily: "serif",
  fontSize: 13,
  cursor: "grab",
  userSelect: "none",
  position: "relative",
  ...paperStyleCss(paper),
});

/** Decorative transition, disabled under the Reduced_Motion_Preference (Requirement 1.12). */
export function decorativeTransition(reducedMotion: boolean): string {
  return reducedMotion ? "none" : "box-shadow 0.2s ease";
}
