/**
 * Property test for progress labels (Property 8).
 */

import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { STEP_LABELS } from "../src/screens/BuildingScreen";

const KNOWN_STEPS = [
  "article_fetch",
  "entity_extraction",
  "searching_sources",
  "retrieving_sources",
  "building_relationships",
  "building_trail",
  "identifying_turning_point",
  "reconnecting",
];

describe("Property 8: Progress labels cover all pipeline steps", () => {
  it("every known pipeline step has a non-empty label in STEP_LABELS", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...KNOWN_STEPS),
        (step) => {
          const label = STEP_LABELS[step];
          expect(label).toBeDefined();
          expect(typeof label).toBe("string");
          expect(label.length).toBeGreaterThan(0);
        }
      ),
      { numRuns: KNOWN_STEPS.length * 3 }
    );
  });

  it("all KNOWN_STEPS are covered by STEP_LABELS", () => {
    KNOWN_STEPS.forEach((step) => {
      expect(STEP_LABELS).toHaveProperty(step);
      expect(STEP_LABELS[step].length).toBeGreaterThan(0);
    });
  });
});
