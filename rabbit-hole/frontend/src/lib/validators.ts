/**
 * Client-side validation for the story input field.
 */

export type ValidationResult =
  | { valid: true }
  | { valid: false; error: "empty" | "too_short" };

/**
 * Validate a story input string.
 *
 * Returns `{ valid: false, error: "empty" }` for blank/whitespace-only input,
 * `{ valid: false, error: "too_short" }` when trimmed length < 50,
 * and `{ valid: true }` otherwise.
 */
export function isValidStoryInput(text: string): ValidationResult {
  if (!text || text.trim().length === 0) {
    return { valid: false, error: "empty" };
  }
  if (text.trim().length < 50) {
    return { valid: false, error: "too_short" };
  }
  return { valid: true };
}
