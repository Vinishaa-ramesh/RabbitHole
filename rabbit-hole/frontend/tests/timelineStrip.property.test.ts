/**
 * Property 15: Timeline strip is in non-decreasing chronological order
 *
 * **Validates: Requirements 5.9**
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fc from "fast-check";
import { createElement } from "react";
import { render, cleanup } from "@testing-library/react";
import { useSessionStore } from "../src/store/sessionStore";
import { TimelineStrip } from "../src/components/TimelineStrip";
import type { Card } from "../src/types";

// Valid ISO dates (day precision) generated from integer day offsets.
const dateArb = fc
  .integer({ min: Date.UTC(1900, 0, 1), max: Date.UTC(2100, 11, 31) })
  .map((ms) => new Date(ms).toISOString().slice(0, 10));

const cardSpecArb = fc.record({
  kind: fc.constantFrom<"dated" | "undated" | "nonEvent">("dated", "undated", "nonEvent"),
  date: dateArb,
});

describe("Property 15: Timeline strip is in non-decreasing chronological order", () => {
  beforeEach(() => useSessionStore.getState().reset());
  afterEach(() => cleanup());

  it("rendered strip order is non-decreasing by date; undated and non-event cards are excluded", () => {
    fc.assert(
      fc.property(fc.array(cardSpecArb, { maxLength: 25 }), (specs) => {
        cleanup();
        const cards = new Map<string, Card>();
        specs.forEach((s, i) => {
          const id = `c${i}`;
          cards.set(id, {
            id,
            type: s.kind === "nonEvent" ? "person" : "event",
            title: id,
            body: null,
            date: s.kind === "undated" ? null : s.date,
            source_id: "src-1",
            is_turning_point: false,
            is_ghost: false,
          });
        });
        useSessionStore.setState({ cards });

        const { container } = render(createElement(TimelineStrip, {}));
        const renderedIds = Array.from(container.querySelectorAll("button")).map(
          (b) => b.getAttribute("title") as string
        );

        const expected = specs
          .map((s, i) => ({ s, id: `c${i}` }))
          .filter(({ s }) => s.kind === "dated");

        // Exactly the dated event cards are rendered.
        expect(new Set(renderedIds)).toEqual(new Set(expected.map((e) => e.id)));
        expect(renderedIds.length).toBe(expected.length);

        // Non-decreasing by actual date value.
        const dateOf = new Map(expected.map((e) => [e.id, Date.parse(e.s.date)]));
        for (let i = 1; i < renderedIds.length; i++) {
          expect(dateOf.get(renderedIds[i])!).toBeGreaterThanOrEqual(
            dateOf.get(renderedIds[i - 1])!
          );
        }
      }),
      { numRuns: 100 }
    );
  });
});
