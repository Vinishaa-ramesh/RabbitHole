import type { Node, NodeProps } from "@xyflow/react";
import { COLORS, INK } from "./cardStyles";
import { CardShell } from "./CardShell";
import type { Card } from "../../../types";

export function StoryCard({ data }: NodeProps<Node<{ card: Card }>>) {
  const { card } = data;
  return (
    <CardShell card={card} bg={COLORS.lightPaper}>
      <div style={{ fontSize: 9, fontFamily: "monospace", color: INK.label, textTransform: "uppercase", letterSpacing: 1 }}>
        BREAKING
      </div>
      <div style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.3, marginBottom: 4 }}>
        {card.title}
      </div>
      {card.body && (
        <p style={{ fontSize: 12, color: INK.body, margin: 0, lineHeight: 1.4 }}>
          {card.body.slice(0, 120)}{card.body.length > 120 ? "…" : ""}
        </p>
      )}
      {card.date && (
        <div style={{ fontFamily: "monospace", fontSize: 10, color: INK.label, marginTop: 6 }}>
          {card.date}
        </div>
      )}
    </CardShell>
  );
}
