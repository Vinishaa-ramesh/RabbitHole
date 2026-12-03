/**
 * Property 10 (task 11.3): ghost card pin/dismiss is independently operable.
 */
import { describe, it, expect, beforeEach } from "vitest";
import * as fc from "fast-check";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card, SSEEvent } from "../src/types";

const ghostEvent = (id: string, title: string): SSEEvent => ({
  type: "card.ghost",
  data: {
    id,
    type: "person",
    title,
    body: null,
    date: null,
    is_turning_point: false,
    is_ghost: true,
    source_id: "src-" + id,
  } as Card,
});

describe("ghost card independence (11.3)", () => {
  beforeEach(() => {
    useSessionStore.getState().reset();
  });

  const scenario = fc
    .uniqueArray(fc.uuid(), { minLength: 1, maxLength: 12 })
    .chain((ids) =>
      fc.record({
        ids: fc.constant(ids),
        target: fc.integer({ min: 0, max: ids.length - 1 }),
        action: fc.constantFrom("pin", "dismiss"),
      })
    );

  it("Property 10: pinning/dismissing one ghost leaves other ghosts' is_ghost unchanged", () => {
    /** **Validates: Requirements 5.5** */
    fc.assert(
      fc.property(scenario, ({ ids, target, action }) => {
        const store = useSessionStore;
        store.getState().reset();
        ids.forEach((id, i) => store.getState().applySSEEvent(ghostEvent(id, `T${i}`)));
        const targetId = ids[target];
        const others = ids.filter((id) => id !== targetId);

        if (action === "pin") store.getState().pinGhostCard(targetId);
        else store.getState().dismissGhostCard(targetId);

        const cards = store.getState().cards;
        for (const id of others) {
          expect(cards.get(id)?.is_ghost).toBe(true);
        }
        if (action === "pin") expect(cards.get(targetId)?.is_ghost).toBe(false);
        else expect(cards.has(targetId)).toBe(false);
      }),
      { numRuns: 100 }
    );
  });
});
