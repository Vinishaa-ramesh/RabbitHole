/**
 * Property tests for isValidStoryInput (Properties 1 and 2).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import * as fc from "fast-check";
import { isValidStoryInput } from "../src/lib/validators";

// Strings that do not look like a URL (no scheme prefix).
const nonUrlText = fc
  .string({ maxLength: 300 })
  .filter((s) => !/^\s*(https?:\/\/|www\.)/i.test(s));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("isValidStoryInput properties", () => {
  /**
   * Property 1: Non-URL text bypasses article fetcher.
   * **Validates: Requirements 1.4, 1.5, 1.6**
   */
  it("Property 1: non-URL text never triggers HTTP requests and yields valid or a length/blank rejection", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const xhrSpy = vi.fn();
    vi.stubGlobal("XMLHttpRequest", xhrSpy);

    fc.assert(
      fc.property(nonUrlText, (text) => {
        const result = isValidStoryInput(text);
        if (result.valid) return true;
        // Blank input is reported as "empty"; all other rejections are "too_short".
        return result.error === "too_short" || result.error === "empty";
      })
    );

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  /**
   * Property 2: Short input is always rejected.
   * **Validates: Requirements 1.4, 1.5, 1.6**
   */
  it("Property 2: any string with trimmed length < 50 returns valid:false with too_short or empty", () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 120 }).filter((s) => s.trim().length < 50),
        (text) => {
          const result = isValidStoryInput(text);
          expect(result.valid).toBe(false);
          if (!result.valid) {
            expect(["too_short", "empty"]).toContain(result.error);
            expect(result.error).toBe(text.trim().length === 0 ? "empty" : "too_short");
          }
        }
      )
    );
  });

  it("accepts any string with trimmed length >= 50", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 50, maxLength: 200 }).filter((s) => s.trim().length >= 50),
        (text) => {
          expect(isValidStoryInput(text)).toEqual({ valid: true });
        }
      )
    );
  });
});
