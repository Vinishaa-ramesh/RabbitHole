import type { Node, NodeProps } from "@xyflow/react";
import { COLORS, INK } from "./cardStyles";
import { CardShell } from "./CardShell";
import type { Card } from "../../../types";

export function EventCard({ data }: NodeProps<Node<{ card: Card }>>) {
  const { card } = data;
  const isTurningPoint = card.is_turning_point;
  return (
    <CardShell
      card={card}
      bg={COLORS.agedPaper}
      style={
        isTurningPoint
          ? { boxShadow: `0 0 16px 4px ${COLORS.amber}, 3px 4px 12px rgba(0,0,0,0.5)` }
          : undefined
      }
    >
      {isTurningPoint && (
        <div
          title="Possible turning point"
          style={{
            background: COLORS.redAccent, color: "#fff",
            fontSize: 9, fontFamily: "monospace", textTransform: "uppercase",
            letterSpacing: 1.5, padding: "2px 6px", marginBottom: 6, display: "inline-block",
          }}
        >
          TURNING POINT
        </div>
      )}
      {card.date && (
        <div style={{ fontFamily: "monospace", fontSize: 11, color: INK.accent, marginBottom: 4 }}>
          {card.date}
        </div>
      )}
      <div style={{ fontWeight: 700, fontSize: 13, lineHeight: 1.3 }}>
        {card.title}
      </div>
      {card.body && (
        <p style={{ fontSize: 11, color: INK.body, margin: "4px 0 0", lineHeight: 1.4 }}>
          {card.body.slice(0, 100)}{card.body.length > 100 ? "…" : ""}
        </p>
      )}
    </CardShell>
  );
}
