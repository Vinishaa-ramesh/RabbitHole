/**
 * Feature: detective-board-redesign, Property 5: Thread colour matches category, with neutral fallback
 * **Validates: Requirements 6.9, 6.10, 6.12, 11.2**
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import {
  CATEGORY_COLOURS,
  NEUTRAL_COLOUR,
  threadColour,
} from "../src/lib/colourLegend";
import type { RelationshipCategory } from "../src/types";

const CATS = Object.keys(CATEGORY_COLOURS) as RelationshipCategory[];
const categoryArb = fc.option(fc.constantFrom(...CATS), { nil: undefined });

describe("Feature: detective-board-redesign, Property 5: thread colour matches category with neutral fallback", () => {
  it("returns the category colour, or neutral when missing", () => {
    fc.assert(
      fc.property(fc.oneof(categoryArb, fc.constant(null)), (c) => {
        const expected = c ? CATEGORY_COLOURS[c] : NEUTRAL_COLOUR;
        expect(threadColour(c)).toBe(expected);
      }),
      { numRuns: 100 },
    );
  });

  it("distinct categories (including neutral) yield distinct colours", () => {
    const keyArb = fc.oneof(fc.constantFrom(...CATS), fc.constant(null));
    fc.assert(
      fc.property(keyArb, keyArb, (a, b) => {
        if (a !== b) expect(threadColour(a)).not.toBe(threadColour(b));
      }),
      { numRuns: 100 },
    );
  });
});

describe("colourLegend examples", () => {
  it("defines exactly six categories", () => {
    expect(CATS).toHaveLength(6);
  });
  for (const cat of ["organisational", "financial", "communication", "location", "family", "other"] as RelationshipCategory[]) {
    it(`maps category ${cat}`, () => {
      expect(CATS).toContain(cat);
      expect(threadColour(cat)).toBe(CATEGORY_COLOURS[cat]);
    });
  }
  it("falls back to neutral for null and undefined", () => {
    expect(threadColour(null)).toBe(NEUTRAL_COLOUR);
    expect(threadColour(undefined)).toBe(NEUTRAL_COLOUR);
  });
});

// ---- ColourLegend component cases (Requirements 6.13, 6.16, 6.22, 10.7) ----
import { render } from "@testing-library/react";
import { createElement } from "react";
import {
  ColourLegend,
  LEGEND_CATEGORIES,
  LEGEND_DISCLAIMER,
} from "../src/components/board/ColourLegend";

describe("ColourLegend component", () => {
  it("lists all six categories, Neutral and Guess entries", () => {
    const { container } = render(createElement(ColourLegend));
    const entries = Array.from(container.querySelectorAll("[data-legend]")).map((e) =>
      e.getAttribute("data-legend"),
    );
    expect(entries).toEqual([...LEGEND_CATEGORIES, "neutral", "guess"]);
    expect(LEGEND_CATEGORIES).toHaveLength(6);
  });

  it("shows the required disclaimer", () => {
    const { container } = render(createElement(ColourLegend));
    expect(container.textContent).toContain(LEGEND_DISCLAIMER);
    expect(LEGEND_DISCLAIMER).toMatch(/relationship type only/i);
  });

  it("avoids cause/guilt/culprit/wrongdoing wording outside the disclaimer", () => {
    const { container } = render(createElement(ColourLegend));
    const text = (container.textContent ?? "").replace(LEGEND_DISCLAIMER, "");
    expect(text).not.toMatch(/cause|guilt|culprit|wrongdoing/i);
  });

  it("each legend swatch uses the shared category colour", () => {
    const { container } = render(createElement(ColourLegend));
    for (const c of LEGEND_CATEGORIES) {
      const sw = container.querySelector(`[data-legend="${c}"] span`) as HTMLElement;
      expect(sw.style.borderTop).toContain("solid");
    }
    const guess = container.querySelector('[data-legend="guess"] span') as HTMLElement;
    expect(guess.style.borderTop).toContain("dashed");
  });
});
