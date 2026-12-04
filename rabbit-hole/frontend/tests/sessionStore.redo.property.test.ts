/**
 * Property tests for redo (detective-board-redesign task 4.2).
 *
 * Property 14: Undo and redo are mutual inverses over the full board state
 * Property 15: A new action after undo clears the redo stack
 */
import { describe, it, expect, beforeEach } from "vitest";
import * as fc from "fast-check";
import { useSessionStore } from "../src/store/sessionStore";
import type { Card } from "../src/types";

const CARD_COUNT = 4;
const ids = Array.from({ length: CARD_COUNT }, (_, i) => `c${i}`);

function seed() {
  const s = useSessionStore.getState();
  s.reset();
  const cards = new Map<string, Card>();
  ids.forEach((id, i) => {
    cards.set(id, {
      id,
      type: "event",
      title: `Card ${i}`,
      body: null,
      date: null,
      source_id: "s1",
      is_turning_point: false,
      is_ghost: i % 2 === 0,
      position: { x: i * 100, y: i * 50 },
    });
  });
  useSessionStore.setState({
    cards,
    trail: [...ids],
  });
}

/** Serialise the whole undoable board state, including Map contents. */
function board() {
  const s = useSessionStore.getState();
  return JSON.stringify({
    cards: Array.from(s.cards.entries()),
    links: Array.from(s.links.entries()),
    notes: Array.from(s.notes.entries()),
    trail: s.trail,
    turningPoint: s.turningPoint,
  });
}

type Action =
  | { kind: "drag"; idx: number; x: number; y: number }
  | { kind: "link"; a: number; b: number; label: string }
  | { kind: "pin"; idx: number }
  | { kind: "dismiss"; idx: number }
  | { kind: "turning"; idx: number }
  | { kind: "freeNote"; text: string; x: number; y: number }
  | { kind: "attachedNote"; text: string; idx: number }
  | { kind: "editNote"; text: string }
  | { kind: "moveNote"; x: number; y: number }
  | { kind: "deleteNote" };

const textArb = fc.string({ minLength: 1, maxLength: 40 }).filter((t) => t.trim() !== "");
const coord = fc.integer({ min: -2000, max: 2000 });

const actionArb: fc.Arbitrary<Action> = fc.oneof(
  fc.record({ kind: fc.constant("drag" as const), idx: fc.nat(10), x: coord, y: coord }),
  fc.record({
    kind: fc.constant("link" as const),
    a: fc.nat(10),
    b: fc.nat(10),
    label: textArb,
  }),
  fc.record({ kind: fc.constant("pin" as const), idx: fc.nat(10) }),
  fc.record({ kind: fc.constant("dismiss" as const), idx: fc.nat(10) }),
  fc.record({ kind: fc.constant("turning" as const), idx: fc.nat(10) }),
  fc.record({ kind: fc.constant("freeNote" as const), text: textArb, x: coord, y: coord }),
  fc.record({ kind: fc.constant("attachedNote" as const), text: textArb, idx: fc.nat(10) }),
  fc.record({ kind: fc.constant("editNote" as const), text: textArb }),
  fc.record({ kind: fc.constant("moveNote" as const), x: coord, y: coord }),
  fc.record({ kind: fc.constant("deleteNote" as const) })
);

function apply(action: Action) {
  const s = useSessionStore.getState();
  const firstNote = Array.from(s.notes.keys())[0];
  switch (action.kind) {
    case "drag":
      s.dragCard(ids[action.idx % CARD_COUNT], { x: action.x, y: action.y });
      break;
    case "link":
      s.drawUserLink(ids[action.a % CARD_COUNT], ids[action.b % CARD_COUNT], action.label);
      break;
    case "pin":
      s.pinGhostCard(ids[action.idx % CARD_COUNT]);
      break;
    case "dismiss":
      s.dismissGhostCard(ids[action.idx % CARD_COUNT]);
      break;
    case "turning":
      s.setTurningPoint(ids[action.idx % CARD_COUNT]);
      break;
    case "freeNote":
      s.addFreeNote(action.text, { x: action.x, y: action.y });
      break;
    case "attachedNote":
      s.addAttachedNote(action.text, ids[action.idx % CARD_COUNT]);
      break;
    case "editNote":
      if (firstNote) s.updateNoteText(firstNote, action.text);
      break;
    case "moveNote":
      if (firstNote) s.moveNote(firstNote, { x: action.x, y: action.y });
      break;
    case "deleteNote":
      if (firstNote) s.deleteNote(firstNote);
      break;
  }
}

/** Apply actions, guaranteeing at least the first action is a real history entry. */
function applyAll(actions: Action[]) {
  actions.forEach(apply);
}

describe("redo property tests (4.2)", () => {
  beforeEach(() => {
    localStorage.clear();
    seed();
  });

  it("Property 14: undo then redo restores the exact pre-undo board state (and redo then undo is the inverse)", () => {
    /** **Validates: Requirements 8.8, 11.4** */
    fc.assert(
      fc.property(
        fc.array(actionArb, { minLength: 1, maxLength: 12 }),
        (actions) => {
          seed();
          applyAll(actions);
          const beforeUndo = board();
          // Note edits on an empty note set are no-ops; require a real entry.
          fc.pre(useSessionStore.getState().history.length > 0);

          useSessionStore.getState().undo();
          const afterUndo = board();

          useSessionStore.getState().redo();
          expect(board()).toBe(beforeUndo);

          // Inverse in the other direction: redo followed by undo.
          useSessionStore.getState().undo();
          expect(board()).toBe(afterUndo);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("Property 15: a new action after undo clears the redo stack", () => {
    /** **Validates: Requirements 8.8, 11.4** */
    fc.assert(
      fc.property(
        fc.array(actionArb, { minLength: 1, maxLength: 8 }),
        fc.integer({ min: 1, max: 4 }),
        fc.constantFrom(
          "drag", "link", "pin", "dismiss", "turning", "freeNote", "attachedNote"
        ) as fc.Arbitrary<Action["kind"]>,
        coord,
        textArb,
        (actions, undoCount, newKind, n, text) => {
          seed();
          applyAll(actions);
          for (let i = 0; i < undoCount; i++) useSessionStore.getState().undo();
          fc.pre(useSessionStore.getState().future.length > 0);

          const newAction = {
            drag: { kind: "drag", idx: 0, x: n, y: n },
            link: { kind: "link", a: 0, b: 1, label: text },
            pin: { kind: "pin", idx: 0 },
            dismiss: { kind: "dismiss", idx: 1 },
            turning: { kind: "turning", idx: 2 },
            freeNote: { kind: "freeNote", text, x: n, y: n },
            attachedNote: { kind: "attachedNote", text, idx: 0 },
          }[newKind as "drag"] as Action;
          const historyBefore = useSessionStore.getState().history.length;
          apply(newAction);
          // Actions rejected without an undo entry (e.g. a note on a card that was
          // dismissed earlier in the sequence) are not "new actions"; skip them.
          fc.pre(useSessionStore.getState().history.length > historyBefore);

          expect(useSessionStore.getState().future).toEqual([]);
          // Redo is now a no-op.
          const after = board();
          useSessionStore.getState().redo();
          expect(board()).toBe(after);
        }
      ),
      { numRuns: 100 }
    );
  });
});
