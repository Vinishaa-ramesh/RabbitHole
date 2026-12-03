/**
 * Property test for isValidStoryInput (Property 2).
 */

import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { isValidStoryInput } from "../src/lib/validators";

describe("isValidStoryInput", () => {
  it("rejects empty and whitespace-only strings with error=empty", () => {
    fc.assert(
      fc.property(
        fc.stringOf(fc.constantFrom(" ", "\t", "\n"), { minLength: 0, maxLength: 20 }),
        (text) => {
          const result = isValidStoryInput(text);
          expect(result.valid).toBe(false);
          if (!result.valid) expect(result.error).toBe("empty");
        }
      )
    );
  });

  it("rejects strings with trimmed length < 50 with error=too_short", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 49 }).map((s) => s.replace(/\s/g, "x")),
        (text) => {
          // Ensure it has actual content (not pure whitespace)
          const trimmed = text.trim();
          if (trimmed.length === 0) return; // skip — covered by empty test
          if (trimmed.length >= 50) return; // skip — fc may generate exactly 50
          const result = isValidStoryInput(text);
          expect(result.valid).toBe(false);
          if (!result.valid) expect(result.error).toBe("too_short");
        }
      ),
      { numRuns: 300 }
    );
  });

  it("accepts strings with trimmed length >= 50", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 50, maxLength: 500 }).map((s) => s.padEnd(50, "x")),
        (text) => {
          if (text.trim().length < 50) return; // skip edge cases
          const result = isValidStoryInput(text);
          expect(result.valid).toBe(true);
        }
      ),
      { numRuns: 300 }
    );
  });
});
