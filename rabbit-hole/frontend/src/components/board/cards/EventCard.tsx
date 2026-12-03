import type { NodeProps } from "@xyflow/react";
import { COLORS, baseCardStyle, tiltForId } from "./cardStyles";
import type { Card } from "../../../types";

export function EventCard({ data }: NodeProps<{ card: Card }>) {
  const { card } = data;
  const tilt = tiltForId(card.id);
  const isTurningPoint = card.is_turning_point;

  const style: React.CSSProperties = {
    ...baseCardStyle(tilt, COLORS.agedPaper),
    ...(isTurningPoint
      ? { boxShadow: `0 0 16px 4px ${COLORS.amber}, 3px 4px 12px rgba(0,0,0,0.5)` }
      : {}),
  };

  return (
    <div style={style}>
      {isTurningPoint && (
        <div style={{
          background: COLORS.redAccent, color: "#fff",
          fontSize: 9, fontFamily: "monospace", textTransform: "uppercase",
          letterSpacing: 1.5, padding: "2px 6px", marginBottom: 6, display: "inline-block",
        }}>
          TURNING POINT
        </div>
      )}
      {card.date && (
        <div style={{ fontFamily: "monospace", fontSize: 11, color: COLORS.redAccent, marginBottom: 4 }}>
          {card.date}
        </div>
      )}
      <div style={{ fontWeight: 700, fontSize: 13, fontFamily: "serif", lineHeight: 1.3 }}>
        {card.title}
      </div>
      {card.body && (
        <p style={{ fontSize: 11, color: "#555", margin: "4px 0 0", lineHeight: 1.4 }}>
          {card.body.slice(0, 100)}{card.body.length > 100 ? "…" : ""}
        </p>
      )}
    </div>
  );
}
