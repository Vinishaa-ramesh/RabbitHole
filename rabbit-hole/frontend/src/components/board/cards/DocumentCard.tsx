import type { Node, NodeProps } from "@xyflow/react";
import { COLORS, INK } from "./cardStyles";
import { CardShell } from "./CardShell";
import type { Card } from "../../../types";

export function DocumentCard({ data }: NodeProps<Node<{ card: Card }>>) {
  const { card } = data;
  return (
    <CardShell card={card} bg={COLORS.lightPaper} style={{ borderLeft: `3px solid ${COLORS.grey}` }}>
      <div style={{ fontSize: 9, fontFamily: "monospace", color: INK.label, textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>
        DOCUMENT
      </div>
      <div style={{ fontWeight: 700, fontSize: 13, lineHeight: 1.3 }}>
        {card.title}
      </div>
      {card.body && (
        <p style={{ fontSize: 11, color: INK.body, margin: "4px 0 0", lineHeight: 1.4 }}>
          {card.body.slice(0, 100)}{card.body.length > 100 ? "…" : ""}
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
