import { COLORS, INK, tiltForId } from "./cardStyles";
import { useSessionStore } from "../../../store/sessionStore";
import type { Card } from "../../../types";

interface GhostCardProps {
  card: Card;
}

export function GhostCard({ card }: GhostCardProps) {
  const pinGhostCard = useSessionStore((s) => s.pinGhostCard);
  const dismissGhostCard = useSessionStore((s) => s.dismissGhostCard);
  const tilt = tiltForId(card.id);

  return (
    <div style={{
      background: COLORS.agedPaper,
      opacity: 0.5,
      transform: `rotate(${tilt}deg)`,
      boxShadow: "3px 4px 12px rgba(0,0,0,0.3)",
      border: `2px dashed ${COLORS.grey}`,
      borderRadius: 2,
      padding: "10px 12px",
      minWidth: 180,
      maxWidth: 220,
      fontFamily: "serif",
      fontSize: 13,
    }}>
      <div style={{ fontSize: 9, fontFamily: "monospace", color: INK.label, textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>
        PENDING
      </div>
      <div style={{ fontWeight: 700, fontSize: 14, lineHeight: 1.3, marginBottom: 8 }}>
        {card.title}
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        <button
          onClick={() => pinGhostCard(card.id)}
          style={{ flex: 1, background: COLORS.redAccent, color: "#fff", border: "none", borderRadius: 2, padding: "4px 8px", cursor: "pointer", fontSize: 11, fontFamily: "sans-serif" }}
        >
          Pin
        </button>
        <button
          onClick={() => dismissGhostCard(card.id)}
          style={{ flex: 1, background: COLORS.grey, color: "#fff", border: "none", borderRadius: 2, padding: "4px 8px", cursor: "pointer", fontSize: 11, fontFamily: "sans-serif" }}
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
