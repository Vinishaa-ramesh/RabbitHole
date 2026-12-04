/**
 * Feature: detective-board-redesign, Property 28: The Ambient_Dark_Layer keeps the Light_Pool
 * at least 1.5 times brighter than the surrounding cork, without lowering Card contrast.
 * **Validates: Requirements 1.14, 1.15, 1.16, 1.9, 1.10, 11.19**
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import * as fc from "fast-check";
import type { FlowHarness } from "./flowHarness";
const h = vi.hoisted(() => ({ props: null, mounts: 0 }) as FlowHarness);
vi.mock("@xyflow/react", async (orig) => {
  const { makeFlowMock } = await import("./flowHarness");
  return makeFlowMock(await orig(), h);
});
import { Board } from "../src/components/board/Board";
import AmbientDarkLayer, {
  AMBIENT_DARK_OPACITY,
  MIN_LIGHT_POOL_RATIO,
  lightPoolRatio,
  renderedCorkHex,
  renderedLightPoolHex,
} from "../src/components/AmbientDarkLayer";
import { FLICKER_LIMITS, contrastRatio, contrastUnderOverlay, relativeLuminance } from "../src/lib/flickerPlan";
import { INK, COLORS } from "../src/components/board/cards/cardStyles";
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
afterEach(() => cleanup());
describe("Property 28: Ambient_Dark_Layer", () => {
  it("keeps the Light_Pool at least 1.5x the luminance of the cork outside it", () => {
    expect(AMBIENT_DARK_OPACITY).toBeGreaterThan(0);
    expect(AMBIENT_DARK_OPACITY).toBeLessThan(1);
    expect(lightPoolRatio()).toBeGreaterThanOrEqual(MIN_LIGHT_POOL_RATIO);
    expect(relativeLuminance(renderedLightPoolHex())).toBeGreaterThanOrEqual(
      MIN_LIGHT_POOL_RATIO * relativeLuminance(renderedCorkHex()),
    );
  });
  it("keeps card ink at >= 4.5:1 at steady intensity and >= 3:1 at the strongest dim", () => {
    // The layer sits beneath card paper, so card colours are never composited with it.
    for (const ink of Object.values(INK)) {
      for (const paper of [COLORS.agedPaper, COLORS.lightPaper]) {
        expect(contrastRatio(ink, paper)).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastUnderOverlay(ink, paper, FLICKER_LIMITS.darkOverlayMax),
        ).toBeGreaterThanOrEqual(3);
      }
    }
  });
  it("holds the ratio for any opacity up to the configured constant", () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: AMBIENT_DARK_OPACITY, noNaN: true }), (o) => {
        expect(lightPoolRatio(o)).toBeGreaterThanOrEqual(MIN_LIGHT_POOL_RATIO);
      }),
      { numRuns: 50 },
    );
  });
  it("is a constant, inert, aria-hidden layer", () => {
    render(<AmbientDarkLayer />);
    const el = screen.getByTestId("ambient-dark");
    expect(el).toHaveAttribute("aria-hidden", "true");
    expect(el.style.pointerEvents).toBe("none");
    expect(Number(el.style.opacity)).toBe(AMBIENT_DARK_OPACITY);
    expect(el.style.animation).toBe("");
    expect(el.style.transition).toBe("");
  });
  it("renders identically with and without reduced motion", () => {
    stubMatchMedia(false);
    const a = render(<AmbientDarkLayer />).container.innerHTML;
    cleanup();
    stubMatchMedia(true);
    const b = render(<AmbientDarkLayer />).container.innerHTML;
    expect(b).toBe(a);
  });
  it("sits above the cork, below the card layer and the OverheadLight", () => {
    stubMatchMedia(false);
    render(<Board />);
    const cork = screen.getByTestId("board-cork");
    const ambient = screen.getByTestId("ambient-dark");
    const glow = screen.getByTestId("overhead-glow");
    const dim = screen.getByTestId("overhead-dim");
    expect(ambient.parentElement).toBe(cork);
    const kids = Array.from(cork.children);
    const cardLayer = kids.find((k) => k !== ambient && !k.contains(glow) && k !== glow && k !== dim && k.querySelector("[data-testid^='node-'], .react-flow, [data-testid]"));
    const ai = kids.indexOf(ambient);
    expect(ai).toBe(0);
    expect(kids.indexOf(glow)).toBeGreaterThan(ai);
    if (cardLayer) expect(kids.indexOf(cardLayer)).toBeGreaterThan(ai);
    expect(Number(ambient.style.zIndex)).toBeLessThan(Number(glow.style.zIndex));
    expect(Number(ambient.style.zIndex)).toBeLessThan(Number(dim.style.zIndex));
  });
});
