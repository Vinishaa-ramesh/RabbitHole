import type { Node, NodeProps } from "@xyflow/react";
import { COLORS, INK } from "./cardStyles";
import { CardShell } from "./CardShell";
import type { Card } from "../../../types";

export function PersonCard({ data }: NodeProps<Node<{ card: Card }>>) {
  const { card } = data;
  const initials = card.title
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <CardShell card={card} bg={COLORS.agedPaper}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
        <div style={{
          width: 36, height: 36, borderRadius: 2, background: "#6b5d45",
          display: "flex", alignItems: "center", justifyContent: "center",
          color: "#fff", fontWeight: 700, fontSize: 14,
          flexShrink: 0,
        }}>
          {initials}
        </div>
        <div style={{ fontWeight: 700, fontSize: 14, lineHeight: 1.2 }}>
          {card.title}
        </div>
      </div>
      {card.body && (
        <p style={{ fontSize: 11, color: INK.body, margin: 0, lineHeight: 1.4 }}>
          {card.body.slice(0, 100)}{card.body.length > 100 ? "…" : ""}
        </p>
      )}
    </CardShell>
  );
}
