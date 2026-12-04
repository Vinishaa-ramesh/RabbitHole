/**
 * Feature: detective-board-redesign, Property 23: Paper style is a pure function of card type
 * **Validates: Requirements 1.3**
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { paperStyleForType } from "../src/lib/paperStyle";
import type { CardType } from "../src/types";

const CLIPPING: CardType[] = ["story", "event", "quote"];
const PRINTED: CardType[] = ["person", "organization", "document"];
const ALL: CardType[] = [...CLIPPING, "question", ...PRINTED];

describe("Feature: detective-board-redesign, Property 23: Paper style is a pure function of card type", () => {
  it("maps each card type to its stated paper style and is deterministic", () => {
    fc.assert(
      fc.property(fc.constantFrom(...ALL), (type) => {
        const expected = CLIPPING.includes(type)
          ? "clipping"
          : type === "question"
            ? "written_note"
            : "printed_text";
        expect(paperStyleForType(type)).toBe(expected);
        expect(paperStyleForType(type)).toBe(paperStyleForType(type));
      }),
      { numRuns: 100 },
    );
  });

  it("question is the only type with written_note", () => {
    fc.assert(
      fc.property(fc.constantFrom(...ALL), (type) => {
        expect(paperStyleForType(type) === "written_note").toBe(type === "question");
      }),
      { numRuns: 100 },
    );
  });
});
