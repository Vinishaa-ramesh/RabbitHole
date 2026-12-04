// Card type → paper style. Single source of truth (design §12, Requirements 1.3).

import type { CardType } from "../types";

export type PaperStyle = "clipping" | "written_note" | "printed_text";

export function paperStyleForType(type: CardType): PaperStyle {
  switch (type) {
    case "story":
    case "event":
    case "quote":
      return "clipping";
    case "question":
      return "written_note";
    default:
      return "printed_text"; // person, organization, document
  }
}
