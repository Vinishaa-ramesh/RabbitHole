import type { RelationshipCategory } from "../types";

/** Single source of truth for thread colours (Board, StringEdge, ColourLegend). */
export const CATEGORY_COLOURS: Record<RelationshipCategory, string> = {
  organisational: "#C9862E",
  financial: "#4C9A6B",
  communication: "#4472B3",
  location: "#B33A35",
  family: "#8E5BA8",
  other: "#A6A092",
};

/** Used when a StringLink has no category. */
export const NEUTRAL_COLOUR = "#7A746A";

export function threadColour(
  category: RelationshipCategory | null | undefined,
): string {
  return category ? CATEGORY_COLOURS[category] : NEUTRAL_COLOUR;
}
