import type { NodeProps } from "@xyflow/react";
import { COLORS, baseCardStyle, tiltForId } from "./cardStyles";
import type { Card } from "../../../types";

export function OrgCard({ data }: NodeProps<{ card: Card }>) {
  const { card } = data;
  const tilt = tiltForId(card.id);
  return (
    <div style={{ ...baseCardStyle(tilt, COLORS.agedPaper), borderTop: `4px solid #8a7a60` }}>
      <div style={{ fontSize: 9, fontFamily: "monospace", color: COLORS.grey, textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>
        ORGANIZATION
      </div>
      <div style={{ fontWeight: 700, fontSize: 14, fontFamily: "serif", lineHeight: 1.3 }}>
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
