import { relativeLuminance } from "../lib/flickerPlan";

/**
 * Ambient_Dark_Layer (Requirements 1.14-1.16).
 *
 * A constant black fill between the cork and the card layer. It is never driven
 * by useOverheadLight and has no animation, so it is identical under
 * prefers-reduced-motion. It sits beneath card paper and text, so it cannot
 * change a card's ink-on-paper contrast.
 */

/** Cork surface colour (mirrors COLORS.corkSurface in cardStyles.ts). */
export const CORK_HEX = "#302820";
/** Centre colour and peak alpha of the OverheadLight glow at steady intensity. */
export const GLOW_RGB: readonly [number, number, number] = [255, 214, 140];
export const GLOW_PEAK_ALPHA = 0.5;
/** Constant opacity of the ambient black fill; the board is visibly darker. */
export const AMBIENT_DARK_OPACITY = 0.6;
/** Required Light_Pool : cork luminance ratio at steady intensity (Req 1.14). */
export const MIN_LIGHT_POOL_RATIO = 1.5;

type Rgb = readonly [number, number, number];

function hexToRgb(hex: string): Rgb {
  const h = hex.replace(/^#/, "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as unknown as Rgb;
}
function toHex(rgb: Rgb): string {
  return (
    "#" +
    rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")
  );
}
function over(top: Rgb, alpha: number, bottom: Rgb): Rgb {
  return top.map((v, i) => v * alpha + bottom[i] * (1 - alpha)) as unknown as Rgb;
}

/** Rendered cork colour outside the light pool: cork under the ambient fill. */
export function renderedCorkHex(opacity: number = AMBIENT_DARK_OPACITY): string {
  return toHex(over([0, 0, 0], opacity, hexToRgb(CORK_HEX)));
}

/** Rendered colour at the brightest point of the light pool (steady intensity). */
export function renderedLightPoolHex(
  opacity: number = AMBIENT_DARK_OPACITY,
): string {
  const dark = over([0, 0, 0], opacity, hexToRgb(CORK_HEX));
  return toHex(over(GLOW_RGB, GLOW_PEAK_ALPHA, dark));
}

/** Light_Pool luminance divided by outside-cork luminance (Requirement 1.14). */
export function lightPoolRatio(opacity: number = AMBIENT_DARK_OPACITY): number {
  return (
    relativeLuminance(renderedLightPoolHex(opacity)) /
    relativeLuminance(renderedCorkHex(opacity))
  );
}

export default function AmbientDarkLayer() {
  return (
    <div
      aria-hidden="true"
      data-testid="ambient-dark"
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        zIndex: 0,
        background: "#000",
        opacity: AMBIENT_DARK_OPACITY,
      }}
    />
  );
}
