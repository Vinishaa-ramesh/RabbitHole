/**
 * Feature: detective-board-redesign, Properties 1-8: Ring layout
 * **Validates: Requirements 2.1 to 2.15, 11.18**
 */
import { describe, it, expect, beforeEach } from "vitest";
import * as fc from "fast-check";
import {
  autoLayout,
  layoutJitter,
  CARD_WIDTH,
  CARD_HEIGHT,
  LAYOUT_CENTRE,
  READABLE_INSET,
} from "../src/lib/boardDerivation";
import { tiltForId } from "../src/components/board/cards/cardStyles";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card, CardType } from "../src/types";
const MIN_GAP = 24;
const TYPES: CardType[] = ["story", "person", "organization", "event", "quote", "document", "question"];
type P = { x: number; y: number };
function mk(id: string, type: CardType, position?: P): Card {
  return {
    id, type, title: id, body: null, date: null, source_id: "s1",
    is_turning_point: false, is_ghost: false, ...(position ? { position } : {}),
  };
}
const typesArb = fc.array(fc.constantFrom(...TYPES), { minLength: 0, maxLength: 40 });
const cardsArb = typesArb.map((ts) => ts.map((t, i) => mk(`card-${i}`, t)));
const isInner = (c: Card) => c.type === "person" || c.type === "organization";
const centreOf = (cards: Card[]) => cards.find((c) => c.type === "story");
const overlap = (a: P, b: P) => {
  const w = Math.min(a.x + CARD_WIDTH, b.x + CARD_WIDTH) - Math.max(a.x, b.x);
  const h = Math.min(a.y + CARD_HEIGHT, b.y + CARD_HEIGHT) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
};
const boxGap = (a: P, b: P) => Math.max(Math.abs(a.x - b.x) - CARD_WIDTH, Math.abs(a.y - b.y) - CARD_HEIGHT);
const readableHit = (owner: P, other: P) => {
  const rx = owner.x + READABLE_INSET;
  const ry = owner.y + READABLE_INSET;
  const w = Math.min(rx + CARD_WIDTH - 2 * READABLE_INSET, other.x + CARD_WIDTH) - Math.max(rx, other.x);
  const h = Math.min(ry + CARD_HEIGHT - 2 * READABLE_INSET, other.y + CARD_HEIGHT) - Math.max(ry, other.y);
  return w > 0 && h > 0;
};
function split(cards: Card[]) {
  const layout = autoLayout(cards);
  const centre = centreOf(cards);
  const inner = cards.filter((c) => c !== centre && isInner(c));
  const outer = cards.filter((c) => c !== centre && !isInner(c));
  const pos = (c: Card) => layout.get(c.id)!;
  return { layout, centre, inner, outer, pos };
}
describe("Property 1: Inner_Ring and Centre_Card keep a minimum gap", () => {
  it("holds a 24px gap between the centre and inner cards and between inner cards", () => {
    fc.assert(
      fc.property(cardsArb, (cards) => {
        const { centre, inner, pos } = split(cards);
        const group = centre ? [centre, ...inner] : inner;
        for (let i = 0; i < group.length; i++)
          for (let j = i + 1; j < group.length; j++)
            expect(boxGap(pos(group[i]), pos(group[j]))).toBeGreaterThanOrEqual(MIN_GAP);
      }),
      { numRuns: 100 },
    );
  });
});
describe("Property 2: Outer_Ring cards never overlap the Centre_Card or Inner_Ring", () => {
  it("has zero overlap area", () => {
    fc.assert(
      fc.property(cardsArb, (cards) => {
        const { centre, inner, outer, pos } = split(cards);
        for (const o of outer)
          for (const q of centre ? [centre, ...inner] : inner) expect(overlap(pos(o), pos(q))).toBe(0);
      }),
      { numRuns: 100 },
    );
  });
});
describe("Property 3: Outer_Ring overlap stays within the stated bounds", () => {
  it("limits overlap area, keeps readable regions free, and caps partners at 2", () => {
    fc.assert(
      fc.property(cardsArb, (cards) => {
        const { outer, pos } = split(cards);
        for (const a of outer) {
          let partners = 0;
          for (const b of outer) {
            if (a === b) continue;
            const area = overlap(pos(a), pos(b));
            if (area === 0) continue;
            partners++;
            expect(area).toBeLessThanOrEqual(0.15 * CARD_WIDTH * CARD_HEIGHT);
            expect(readableHit(pos(a), pos(b))).toBe(false);
            expect(readableHit(pos(b), pos(a))).toBe(false);
          }
          expect(partners).toBeLessThanOrEqual(2);
        }
      }),
      { numRuns: 100 },
    );
  });
});
describe("Property 4: Layout_Jitter depends on the card id alone", () => {
  it("is deterministic and within 12 percent radius and 25 percent angle", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), (id) => {
        const j = layoutJitter(id);
        expect(layoutJitter(id)).toEqual(j);
        expect(Math.abs(j.radiusFraction)).toBeLessThanOrEqual(0.12);
        expect(Math.abs(j.angleFraction)).toBeLessThanOrEqual(0.25);
      }),
      { numRuns: 100 },
    );
  });
});
describe("Property 5: Ring layout is deterministic and never moves placed cards", () => {
  it("same ordered input gives the same positions; a prefix is unchanged by later cards", () => {
    fc.assert(
      fc.property(cardsArb, fc.nat(40), (cards, k) => {
        const a = autoLayout(cards);
        expect([...a.entries()]).toEqual([...autoLayout(cards.map((c) => ({ ...c }))).entries()]);
        const prefix = cards.slice(0, Math.min(k, cards.length));
        const p = autoLayout(prefix);
        for (const c of prefix) expect(a.get(c.id)).toEqual(p.get(c.id));
      }),
      { numRuns: 100 },
    );
  });
  it("stored positions are kept and placed cards are not moved by incremental additions", () => {
    fc.assert(
      fc.property(
        cardsArb,
        fc.integer({ min: -2000, max: 4000 }),
        fc.integer({ min: -2000, max: 4000 }),
        (cards, x, y) => {
          const first = autoLayout(cards);
          const stored = cards.map((c) => ({ ...c, position: first.get(c.id) }));
          const extra = mk("extra", "event");
          const again = autoLayout([...stored, extra]);
          for (const c of stored) expect(again.get(c.id)).toEqual(c.position);
          const pinned = autoLayout([mk("pinned", "person", { x, y })]);
          expect(pinned.get("pinned")).toEqual({ x, y });
        },
      ),
      { numRuns: 100 },
    );
  });
});
describe("Property 6: Without a Centre_Card the ring is centred on the layout centre", () => {
  it("places inner cards on a ring around LAYOUT_CENTRE, with no card on the centre itself", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom<CardType>("person", "organization"), { minLength: 1, maxLength: 20 }), (ts) => {
        const cards = ts.map((t, i) => mk(`n-${i}`, t));
        const layout = autoLayout(cards);
        const first = layout.get("n-0")!;
        const d = Math.hypot(first.x + CARD_WIDTH / 2 - LAYOUT_CENTRE.x, first.y + CARD_HEIGHT / 2 - LAYOUT_CENTRE.y);
        // First ring radius is >= 360 with up to 12 percent radius jitter.
        expect(d).toBeGreaterThanOrEqual(360 * 0.88 - 1);
        for (const c of cards) {
          const p = layout.get(c.id)!;
          expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
          expect(overlap(p, { x: LAYOUT_CENTRE.x - CARD_WIDTH / 2, y: LAYOUT_CENTRE.y - CARD_HEIGHT / 2 })).toBe(0);
        }
      }),
      { numRuns: 50 },
    );
  });
});
describe("Property 7: Ring placement never creates a relationship", () => {
  beforeEach(() => useSessionStore.getState().reset());
  it("autoLayout returns positions only, and adding cards to the store creates no links", () => {
    fc.assert(
      fc.property(typesArb, (ts) => {
        const cards = ts.map((t, i) => mk(`c-${i}`, t));
        const layout = autoLayout(cards);
        expect(layout.size).toBe(cards.length);
        for (const v of layout.values()) expect(Object.keys(v).sort()).toEqual(["x", "y"]);
      }),
      { numRuns: 50 },
    );
    const st = useSessionStore.getState();
    for (const [i, t] of TYPES.entries()) st.applySSEEvent({ type: "card.added", data: mk(`s-${i}`, t) } as never);
    expect(useSessionStore.getState().cards.size).toBe(TYPES.length);
    expect(useSessionStore.getState().links.size).toBe(0);
  });
});
describe("Property 8: Card rotation stays within bounds", () => {
  it("tiltForId is within [-3, 3] degrees and stable per id", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 60 }), (id) => {
        const t = tiltForId(id);
        expect(t).toBeGreaterThanOrEqual(-3);
        expect(t).toBeLessThanOrEqual(3);
        expect(tiltForId(id)).toBe(t);
      }),
      { numRuns: 100 },
    );
  });
});
describe("Ring layout examples", () => {
  const centreBox = { x: LAYOUT_CENTRE.x - CARD_WIDTH / 2, y: LAYOUT_CENTRE.y - CARD_HEIGHT / 2 };
  it("puts the first story card at the layout centre", () => {
    const l = autoLayout([mk("a", "person"), mk("s1", "story"), mk("s2", "story")]);
    expect(l.get("s1")).toEqual(centreBox);
    expect(l.get("s2")).not.toEqual(centreBox);
  });
  it("keeps people and organizations nearer the centre than other card types", () => {
    const cards = [mk("s", "story"), mk("p", "person"), mk("o", "organization"), mk("e", "event"), mk("q", "quote")];
    const l = autoLayout(cards);
    const dist = (id: string) => {
      const p = l.get(id)!;
      return Math.hypot(p.x - centreBox.x, p.y - centreBox.y);
    };
    expect(Math.max(dist("p"), dist("o"))).toBeLessThan(Math.min(dist("e"), dist("q")));
  });
  it("starts a further concentric ring when the inner ring is full", () => {
    const cards = [mk("s", "story"), ...Array.from({ length: 30 }, (_, i) => mk(`p${i}`, "person"))];
    const l = autoLayout(cards);
    const radii = cards.slice(1).map((c) => {
      const p = l.get(c.id)!;
      return Math.hypot(p.x - centreBox.x, p.y - centreBox.y);
    });
    expect(Math.max(...radii) - Math.min(...radii)).toBeGreaterThan(CARD_HEIGHT / 2);
  });
  it("does not move earlier cards when a later card is added", () => {
    const base = [mk("s", "story"), mk("p", "person"), mk("e", "event")];
    const a = autoLayout(base);
    const b = autoLayout([...base, mk("o", "organization")]);
    for (const c of base) expect(b.get(c.id)).toEqual(a.get(c.id));
  });
  it("places store cards incrementally without moving earlier ones", () => {
    useSessionStore.getState().reset();
    const st = () => useSessionStore.getState();
    st().applySSEEvent({ type: "card.added", data: mk("s", "story") } as never);
    st().applySSEEvent({ type: "card.added", data: mk("p", "person") } as never);
    const before = st().cards.get("p")!.position;
    st().applySSEEvent({ type: "card.added", data: mk("e", "event") } as never);
    expect(st().cards.get("s")!.position).toEqual(centreBox);
    expect(st().cards.get("p")!.position).toEqual(before);
    expect(st().cards.get("e")!.position).toBeDefined();
  });
});

describe("Layout footprint covers the rendered card box", () => {
  // Found in the task 17 browser check: cards render up to 220px wide while the
  // layout assumed 200px, so "non-overlapping" ring cards overlapped on screen.
  it("CARD_WIDTH is at least the card style maxWidth, and CARD_HEIGHT leaves room for a pictured card", async () => {
    const { baseCardStyle } = await import("../src/components/board/cards/cardStyles");
    const style = baseCardStyle(0, "#fff");
    expect(CARD_WIDTH).toBeGreaterThanOrEqual(Number(style.maxWidth));
    // Tallest card measured in the running app was 264px.
    expect(CARD_HEIGHT).toBeGreaterThanOrEqual(264);
  });
});
