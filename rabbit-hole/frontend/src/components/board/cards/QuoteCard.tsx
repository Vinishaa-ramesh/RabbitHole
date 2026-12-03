import type { NodeProps } from "@xyflow/react";
import { COLORS, baseCardStyle, tiltForId } from "./cardStyles";
import type { Card } from "../../../types";

export function QuoteCard({ data }: NodeProps<{ card: Card }>) {
  const { card } = data;
  const tilt = tiltForId(card.id);
  return (
    <div style={baseCardStyle(tilt, COLORS.agedPaper)}>
      <div style={{ fontSize: 24, color: COLORS.redAccent, lineHeight: 1, marginBottom: 2 }}>"</div>
      <p style={{ fontStyle: "italic", fontSize: 12, margin: "0 0 4px", lineHeight: 1.5 }}>
        {(card.body ?? card.title).slice(0, 150)}
      </p>
      {card.body && (
        <div style={{ fontWeight: 700, fontSize: 11, fontFamily: "serif" }}>— {card.title}</div>
      )}
    </div>
  );
}
