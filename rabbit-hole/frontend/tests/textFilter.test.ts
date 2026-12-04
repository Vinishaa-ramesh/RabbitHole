/**
 * Paste filter tests: the same case table as backend/tests/test_text_clean_shared_cases.py.
 * **Validates: Requirements 2.5, 3.7**
 */
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import cases from "../../backend/tests/fixtures/text_filter_cases.json";
import { filterStoryText, isUrlInput } from "../src/lib/textFilter";

describe("filterStoryText shared case table", () => {
  for (const c of cases as { name: string; input: string; output: string }[]) {
    it(c.name, () => {
      expect(filterStoryText(c.input)).toBe(c.output);
    });
  }
});

describe("filterStoryText properties", () => {
  it("is idempotent", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 300 }), (t) => {
        const once = filterStoryText(t);
        expect(filterStoryText(once)).toBe(once);
      }),
      { numRuns: 50 }
    );
  });

  it("detects URL input", () => {
    expect(isUrlInput("  https://example.com/a")).toBe(true);
    expect(isUrlInput("Advertisement\nhttps://example.com")).toBe(false);
  });
});
