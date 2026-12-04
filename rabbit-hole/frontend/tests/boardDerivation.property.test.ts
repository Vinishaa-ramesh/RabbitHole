/**
 * Feature: detective-board-redesign, Auto-layout bounded overlap, determinism, stored positions, rotation
 * (ring-specific properties live in boardDerivation.ring.property.test.ts)
 * **Validates: Requirements 2.6, 2.8, 2.9, 2.13, 2.14, 11.18**
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { autoLayout, CARD_WIDTH, CARD_HEIGHT } from "../src/lib/boardDerivation";
import { tiltForId } from "../src/components/board/cards/cardStyles";
import type { Card } from "../src/types";


const positionArb = fc.record({
  x: fc.integer({ min: -2000, max: 4000 }),
  y: fc.integer({ min: -2000, max: 4000 }),
});

/** Ordered cards with unique ids; each has a stored position or none. */
const cardsArb = fc
  .array(fc.option(positionArb, { nil: undefined }), { minLength: 0, maxLength: 40 })
  .map((positions): Card[] =>
    positions.map((position, i) => ({
      id: `card-${i}`,
      type: "story",
      title: `Card ${i}`,
      body: null,
      date: null,
      source_id: "s1",
      is_turning_point: false,
      is_ghost: false,
      ...(position ? { position } : {}),
    })),
  );

describe("Feature: detective-board-redesign, Property 1: Auto-layout keeps overlap bounded", () => {
  it("auto-placed cards overlap stay within 15 percent area, and at most 2 partners when nothing is stored", () => {
    const area = CARD_WIDTH * CARD_HEIGHT;
    const overlap = (a: { x: number; y: number }, b: { x: number; y: number }) => {
      const w = Math.min(a.x + CARD_WIDTH, b.x + CARD_WIDTH) - Math.max(a.x, b.x);
      const h = Math.min(a.y + CARD_HEIGHT, b.y + CARD_HEIGHT) - Math.max(a.y, b.y);
      return w > 0 && h > 0 ? w * h : 0;
    };
    fc.assert(
      fc.property(cardsArb, (cards) => {
        const layout = autoLayout(cards);
        expect(layout.size).toBe(cards.length);
        // Stored positions are arbitrary user input, so bound only auto-placed vs auto-placed.
        const auto = cards.filter((c) => !c.position);
        for (const c of auto) {
          const p = layout.get(c.id)!;
          let partners = 0;
          for (const o of auto) {
            if (o === c) continue;
            const a = overlap(p, layout.get(o.id)!);
            if (a === 0) continue;
            partners++;
            expect(a).toBeLessThanOrEqual(0.15 * area);
          }
          if (auto.length === cards.length) expect(partners).toBeLessThanOrEqual(2);
        }
      }),
      { numRuns: 100 },
    );
  });
});
describe("Feature: detective-board-redesign, Property 2: Auto-layout is deterministic", () => {
  it("the same ordered input yields identical positions", () => {
    fc.assert(
      fc.property(cardsArb, (cards) => {
        const a = autoLayout(cards);
        const b = autoLayout(cards.map((c) => ({ ...c })));
        expect([...a.entries()]).toEqual([...b.entries()]);
      }),
      { numRuns: 100 },
    );
  });
});

describe("Feature: detective-board-redesign, Property 3: Stored positions are never overwritten by auto-layout", () => {
  it("cards with a stored position keep it exactly", () => {
    fc.assert(
      fc.property(cardsArb, (cards) => {
        const layout = autoLayout(cards);
        for (const c of cards) {
          if (c.position) expect(layout.get(c.id)).toEqual(c.position);
        }
      }),
      { numRuns: 100 },
    );
  });
});

describe("Feature: detective-board-redesign, Property 4: Card rotation stays within bounds", () => {
  it("tiltForId is within [-3, 3] degrees and stable per id", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 60 }), (id) => {
        const t = tiltForId(id);
        expect(Number.isFinite(t)).toBe(true);
        expect(t).toBeGreaterThanOrEqual(-3);
        expect(t).toBeLessThanOrEqual(3);
        expect(tiltForId(id)).toBe(t);
      }),
      { numRuns: 100 },
    );
  });
});
