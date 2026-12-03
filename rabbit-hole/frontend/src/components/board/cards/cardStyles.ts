/**
 * Shared card styling utilities.
 */

export const COLORS = {
  boardBackground: "#171615",
  corkSurface: "#302820",
  redAccent: "#B33A35",
  agedPaper: "#D9C7A2",
  lightPaper: "#E8E0D0",
  grey: "#A6A092",
  amber: "#D9A441",
} as const;

export const CARD_TILT_RANGE = [-4, 4] as const;

/** Generate a deterministic tilt from a card id string. */
export function tiltForId(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) & 0xffff;
  }
  const range = CARD_TILT_RANGE[1] - CARD_TILT_RANGE[0];
  return CARD_TILT_RANGE[0] + (hash % (range * 10)) / 10;
}

export const baseCardStyle = (tilt: number, bg: string): React.CSSProperties => ({
  background: bg,
  transform: `rotate(${tilt}deg)`,
  boxShadow: "3px 4px 12px rgba(0,0,0,0.5)",
  borderRadius: 2,
  padding: "10px 12px",
  minWidth: 180,
  maxWidth: 220,
  fontFamily: "serif",
  fontSize: 13,
  cursor: "grab",
  userSelect: "none",
});

// Keep React import available for the CSSProperties type.
import type React from "react";
