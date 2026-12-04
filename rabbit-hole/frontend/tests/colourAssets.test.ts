import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import fc from "fast-check";
import {
  CATEGORY_COLOURS,
  NEUTRAL_COLOUR,
  threadColour,
} from "../src/lib/colourLegend";
import { PLACEHOLDER_IMAGES } from "../src/lib/placeholderAssets";
import { useReducedMotion } from "../src/hooks/useReducedMotion";
import type { RelationshipCategory } from "../src/types";

const CATS = Object.keys(CATEGORY_COLOURS) as RelationshipCategory[];

describe("colourLegend", () => {
  it("has seven distinct colours including neutral", () => {
    const all = [...Object.values(CATEGORY_COLOURS), NEUTRAL_COLOUR].map((c) =>
      c.toLowerCase(),
    );
    expect(all).toHaveLength(7);
    expect(new Set(all).size).toBe(7);
  });

  it("threadColour maps categories and falls back to neutral", () => {
    expect(threadColour(null)).toBe(NEUTRAL_COLOUR);
    expect(threadColour(undefined)).toBe(NEUTRAL_COLOUR);
    fc.assert(
      fc.property(fc.constantFrom(...CATS), (c) => {
        expect(threadColour(c)).toBe(CATEGORY_COLOURS[c]);
      }),
    );
  });
});

describe("placeholderAssets", () => {
  it("registers only local bundled assets", () => {
    const srcs = Object.values(PLACEHOLDER_IMAGES);
    expect(Object.keys(PLACEHOLDER_IMAGES).sort()).toEqual(["generic", "logo", "silhouette"]);
    for (const s of srcs) {
      expect(s).toBeTruthy();
      expect(s).not.toMatch(/^(https?:)?\/\//);
    }
  });
});

describe("useReducedMotion", () => {
  it("reflects prefers-reduced-motion", () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({
      matches: q.includes("reduce"),
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
    const { result } = renderHook(() => useReducedMotion());
    expect(result.current).toBe(true);
    window.matchMedia = original;
  });
});
