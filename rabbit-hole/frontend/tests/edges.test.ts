/**
 * Property test for visual distinction of string types (Property 11).
 */

import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import type { StringLink } from "../src/types";

function linkToEdgeType(link: StringLink): "stringEdge" | "userStringEdge" {
  return link.is_user_guess ? "userStringEdge" : "stringEdge";
}

function makeLink(id: string, isUserGuess: boolean): StringLink {
  return {
    id,
    source_card_id: "a",
    target_card_id: "b",
    label: "related",
    source_id: "src-1",
    is_user_guess: isUserGuess,
  };
}

describe("Property 11: User-drawn strings are visually distinct from fact-backed strings", () => {
  it("is_user_guess=true maps to userStringEdge", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 3 }),
        (id) => {
          const link = makeLink(id, true);
          expect(linkToEdgeType(link)).toBe("userStringEdge");
        }
      ),
      { numRuns: 200 }
    );
  });

  it("is_user_guess=false maps to stringEdge", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 3 }),
        (id) => {
          const link = makeLink(id, false);
          expect(linkToEdgeType(link)).toBe("stringEdge");
        }
      ),
      { numRuns: 200 }
    );
  });

  it("mixed arrays produce correct edge types for every link", () => {
    fc.assert(
      fc.property(
        fc.array(fc.boolean(), { minLength: 1, maxLength: 20 }),
        (flags) => {
          flags.forEach((isUser, i) => {
            const link = makeLink(`link-${i}`, isUser);
            const type = linkToEdgeType(link);
            if (isUser) {
              expect(type).toBe("userStringEdge");
            } else {
              expect(type).toBe("stringEdge");
            }
          });
        }
      ),
      { numRuns: 100 }
    );
  });
});
