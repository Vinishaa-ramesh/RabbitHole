import type { NodeProps } from "@xyflow/react";
import { tiltForId } from "./cardStyles";
import type { Card } from "../../../types";

export function QuestionCard({ data }: NodeProps<{ card: Card }>) {
  const { card } = data;
  const tilt = tiltForId(card.id);
  return (
    <div style={{
      background: "#f5e97e",
      transform: `rotate(${tilt}deg)`,
      boxShadow: "3px 4px 12px rgba(0,0,0,0.4)",
      borderRadius: 2,
      padding: "10px 12px",
      minWidth: 160,
      maxWidth: 200,
      fontFamily: "cursive",
      fontSize: 13,
      cursor: "grab",
    }}>
      <div style={{ fontSize: 18, marginBottom: 4 }}>?</div>
      <div style={{ fontWeight: 700, fontSize: 14, lineHeight: 1.3 }}>{card.title}</div>
      {card.body && (
        <p style={{ fontSize: 12, margin: "4px 0 0", lineHeight: 1.4 }}>
          {card.body.slice(0, 100)}{card.body.length > 100 ? "…" : ""}
        </p>
      )}
    </div>
  );
}
