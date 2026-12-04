import { INK } from "./cardStyles";
import type { Card } from "../../../types";

/** Small source indicator shown on every card (Requirements 1.4, 1.10, 10.3). */
export function SourceIndicator({ card }: { card: Card }) {
  return (
    <div
      data-testid="source-indicator"
      title={`Source: ${card.source_id}`}
      style={{
        marginTop: 6,
        fontSize: 9,
        fontFamily: "monospace",
        letterSpacing: 0.5,
        textTransform: "uppercase",
        color: INK.label,
      }}
    >
      ▪ Source
    </div>
  );
}
