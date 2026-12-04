import type { Node, NodeProps } from "@xyflow/react";
import { COLORS, INK } from "./cardStyles";
import { CardShell } from "./CardShell";
import type { Card } from "../../../types";

export function QuoteCard({ data }: NodeProps<Node<{ card: Card }>>) {
  const { card } = data;
  return (
    <CardShell card={card} bg={COLORS.agedPaper}>
      <div style={{ fontSize: 24, color: INK.accent, lineHeight: 1, marginBottom: 2 }}>"</div>
      <p style={{ fontStyle: "italic", fontSize: 12, margin: "0 0 4px", lineHeight: 1.5 }}>
        {(card.body ?? card.title).slice(0, 150)}
      </p>
      {card.body && (
        <div style={{ fontWeight: 700, fontSize: 11 }}>— {card.title}</div>
      )}
    </CardShell>
  );
}
