import type { Node, NodeProps } from "@xyflow/react";
import { COLORS, INK } from "./cardStyles";
import { CardShell } from "./CardShell";
import type { Card } from "../../../types";

export function OrgCard({ data }: NodeProps<Node<{ card: Card }>>) {
  const { card } = data;
  return (
    <CardShell card={card} bg={COLORS.agedPaper} style={{ borderTop: `4px solid #8a7a60` }}>
      <div style={{ fontSize: 9, fontFamily: "monospace", color: INK.label, textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>
        ORGANIZATION
      </div>
      <div style={{ fontWeight: 700, fontSize: 14, lineHeight: 1.3 }}>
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
