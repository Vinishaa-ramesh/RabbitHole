import type { Node, NodeProps } from "@xyflow/react";
import { INK, WRITTEN_NOTE_PAPER } from "./cardStyles";
import { CardShell } from "./CardShell";
import type { Card } from "../../../types";

/**
 * Written-note paper: ruled muted paper, dog-eared corner and a handwriting
 * stack. Differs from a user Sticky_Note in shape, colour and font family, and
 * keeps its type label and source indicator (Requirement 1.4).
 */
export function QuestionCard({ data }: NodeProps<Node<{ card: Card }>>) {
  const { card } = data;
  return (
    <CardShell card={card} bg={WRITTEN_NOTE_PAPER} style={{ minWidth: 160, maxWidth: 200 }}>
      <div style={{ fontSize: 9, fontFamily: "monospace", color: INK.label, textTransform: "uppercase", letterSpacing: 1, marginBottom: 2 }}>
        QUESTION
      </div>
      <div style={{ fontSize: 18, marginBottom: 4 }}>?</div>
      <div style={{ fontWeight: 700, fontSize: 14, lineHeight: 1.3 }}>{card.title}</div>
      {card.body && (
        <p style={{ fontSize: 12, color: INK.body, margin: "4px 0 0", lineHeight: 1.4 }}>
          {card.body.slice(0, 100)}{card.body.length > 100 ? "…" : ""}
        </p>
      )}
    </CardShell>
  );
}
