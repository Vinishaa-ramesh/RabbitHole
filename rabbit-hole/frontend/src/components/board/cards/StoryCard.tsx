import type { NodeProps } from "@xyflow/react";
import { COLORS, baseCardStyle, tiltForId } from "./cardStyles";
import type { Card } from "../../../types";

export function StoryCard({ data }: NodeProps<{ card: Card }>) {
  const { card } = data;
  const tilt = tiltForId(card.id);
  return (
    <div style={baseCardStyle(tilt, COLORS.lightPaper)}>
      <div style={{ fontSize: 9, fontFamily: "monospace", color: COLORS.grey, textTransform: "uppercase", letterSpacing: 1 }}>
        BREAKING
      </div>
      <div style={{ fontFamily: "serif", fontWeight: 700, fontSize: 15, lineHeight: 1.3, marginBottom: 4 }}>
        {card.title}
      </div>
      {card.body && (
        <p style={{ fontSize: 12, color: "#444", margin: 0, lineHeight: 1.4 }}>
          {card.body.slice(0, 120)}{card.body.length > 120 ? "…" : ""}
        </p>
      )}
      {card.date && (
        <div style={{ fontFamily: "monospace", fontSize: 10, color: COLORS.grey, marginTop: 6 }}>
          {card.date}
        </div>
      )}
    </div>
  );
}
