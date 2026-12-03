import type { NodeProps } from "@xyflow/react";
import { COLORS, baseCardStyle, tiltForId } from "./cardStyles";
import type { Card } from "../../../types";

export function PersonCard({ data }: NodeProps<{ card: Card }>) {
  const { card } = data;
  const tilt = tiltForId(card.id);
  const initials = card.title
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

  return (
    <div style={baseCardStyle(tilt, COLORS.agedPaper)}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
        <div style={{
          width: 36, height: 36, borderRadius: 2, background: "#8a7a60",
          display: "flex", alignItems: "center", justifyContent: "center",
          color: "#fff", fontFamily: "serif", fontWeight: 700, fontSize: 14,
          flexShrink: 0,
        }}>
          {initials}
        </div>
        <div style={{ fontWeight: 700, fontSize: 14, fontFamily: "serif", lineHeight: 1.2 }}>
          {card.title}
        </div>
      </div>
      {card.body && (
        <p style={{ fontSize: 11, color: "#555", margin: 0, lineHeight: 1.4 }}>
          {card.body.slice(0, 100)}{card.body.length > 100 ? "…" : ""}
        </p>
      )}
    </div>
  );
}
