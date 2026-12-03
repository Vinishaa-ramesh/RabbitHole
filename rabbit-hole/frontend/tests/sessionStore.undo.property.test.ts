/**
 * Property tests for drawUserLink and undo (task 11.2).
 */
import { describe, it, expect, beforeEach } from "vitest";
import * as fc from "fast-check";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card, CardType } from "../src/types";

const cardTypes: CardType[] = [
  "story", "person", "organization", "event", "quote", "document", "question",
];

const cardArb = fc.record({
  type: fc.constantFrom(...cardTypes),
  title: fc.string({ minLength: 1, maxLength: 20 }),
  is_ghost: fc.boolean(),
});

/** Seed the store with 2-6 cards (unique ids), some links and a trail. */
function seed(specs: { type: CardType; title: string; is_ghost: boolean }[]): string[] {
  const s = useSessionStore.getState();
  const ids: string[] = [];
  specs.forEach((spec, i) => {
    const id = `c${i}`;
    ids.push(id);
    s.applySSEEvent({
      type: "card.added",
      data: {
        id,
        type: spec.type,
        title: spec.title,
        body: null,
        date: null,
        source_id: "s1",
        is_turning_point: false,
        is_ghost: spec.is_ghost,
      } as Card,
    });
  });
  s.applySSEEvent({
    type: "link.added",
    data: {
      id: "l0",
      source_card_id: ids[0],
      target_card_id: ids[1],
      label: "seed",
      source_id: "s1",
      is_user_guess: false,
    },
  });
  useSessionStore.setState({ trail: [...ids] });
  return ids;
}

function snap() {
  const s = useSessionStore.getState();
  return {
    cards: JSON.stringify(Array.from(s.cards.entries())),
    links: JSON.stringify(Array.from(s.links.entries())),
    trail: JSON.stringify(s.trail),
  };
}

describe("drawUserLink / undo property tests (11.2)", () => {
  beforeEach(() => {
    useSessionStore.getState().reset();
  });

  it("Property 12: drawUserLink creates a user-guess StringLink with given ids and label", () => {
    /** **Validates: Requirements 5.6** */
    fc.assert(
      fc.property(
        fc.uuid(),
        fc.uuid(),
        fc.string({ minLength: 1, maxLength: 60 }),
        (a, b, label) => {
          fc.pre(a !== b);
          useSessionStore.getState().reset();
          useSessionStore.getState().drawUserLink(a, b, label);
          const links = Array.from(useSessionStore.getState().links.values());
          expect(links).toHaveLength(1);
          expect(links[0].is_user_guess).toBe(true);
          expect(links[0].source_card_id).toBe(a);
          expect(links[0].target_card_id).toBe(b);
          expect(links[0].label).toBe(label);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("Property 13: undo restores cards, links and trail after any reversible action", () => {
    /** **Validates: Requirements 5.7** */
    const actionArb = fc.oneof(
      fc.record({
        kind: fc.constant("drag" as const),
        idx: fc.nat(10),
        x: fc.integer({ min: -2000, max: 2000 }),
        y: fc.integer({ min: -2000, max: 2000 }),
      }),
      fc.record({ kind: fc.constant("pin" as const), idx: fc.nat(10) }),
      fc.record({ kind: fc.constant("dismiss" as const), idx: fc.nat(10) }),
      fc.record({
        kind: fc.constant("link" as const),
        a: fc.nat(10),
        b: fc.nat(10),
        label: fc.string({ minLength: 1, maxLength: 30 }),
      })
    );

    fc.assert(
      fc.property(
        fc.array(cardArb, { minLength: 2, maxLength: 6 }),
        actionArb,
        (specs, action) => {
          useSessionStore.getState().reset();
          const ids = seed(specs);
          const before = snap();
          const s = useSessionStore.getState();
          switch (action.kind) {
            case "drag":
              s.dragCard(ids[action.idx % ids.length], { x: action.x, y: action.y });
              break;
            case "pin":
              s.pinGhostCard(ids[action.idx % ids.length]);
              break;
            case "dismiss":
              s.dismissGhostCard(ids[action.idx % ids.length]);
              break;
            case "link":
              s.drawUserLink(ids[action.a % ids.length], ids[action.b % ids.length], action.label);
              break;
          }
          useSessionStore.getState().undo();
          expect(snap()).toEqual(before);
        }
      ),
      { numRuns: 100 }
    );
  });
});
