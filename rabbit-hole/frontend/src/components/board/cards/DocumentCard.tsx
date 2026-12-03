import type { NodeProps } from "@xyflow/react";
import { COLORS, baseCardStyle, tiltForId } from "./cardStyles";
import type { Card } from "../../../types";

export function DocumentCard({ data }: NodeProps<{ card: Card }>) {
  const { card } = data;
  const tilt = tiltForId(card.id);
  return (
    <div style={{ ...baseCardStyle(tilt, COLORS.lightPaper), borderLeft: `3px solid ${COLORS.grey}` }}>
      <div style={{ fontSize: 9, fontFamily: "monospace", color: COLORS.grey, textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>
        DOCUMENT
      </div>
      <div style={{ fontWeight: 700, fontSize: 13, fontFamily: "serif", lineHeight: 1.3 }}>
        {card.title}
      </div>
      {card.body && (
        <p style={{ fontSize: 11, color: "#555", margin: "4px 0 0", lineHeight: 1.4 }}>
          {card.body.slice(0, 100)}{card.body.length > 100 ? "…" : ""}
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
