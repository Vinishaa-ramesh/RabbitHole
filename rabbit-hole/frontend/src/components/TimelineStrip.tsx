/**
 * TimelineStrip — horizontal bar of dated event cards in chronological order.
 */

import { useSessionStore, selectTimelineCards } from "../store/sessionStore";
import { COLORS } from "./board/cards/cardStyles";

interface TimelineStripProps {
  onSelectCard?: (cardId: string) => void;
}

export function TimelineStrip({ onSelectCard }: TimelineStripProps) {
  const events = useSessionStore(selectTimelineCards);

  if (events.length === 0) return null;

  return (
    <div style={{
      position: "fixed", bottom: 0, left: 360, right: 0,
      background: "#1e1a16", borderTop: `2px solid ${COLORS.grey}`,
      display: "flex", alignItems: "center", gap: 12,
      padding: "8px 16px", overflowX: "auto", zIndex: 80,
    }}>
      {events.map((card, i) => (
        <button
          key={card.id}
          onClick={() => onSelectCard?.(card.id)}
          title={card.title}
          style={{
            background: card.is_turning_point ? COLORS.amber : COLORS.agedPaper,
            border: "none", borderRadius: 2, padding: "6px 10px",
            cursor: "pointer", flexShrink: 0, fontFamily: "serif",
            boxShadow: "1px 2px 6px rgba(0,0,0,0.4)",
            maxWidth: 140, textAlign: "left",
          }}
        >
          {card.date && (
            <div style={{ fontFamily: "monospace", fontSize: 9, color: COLORS.grey, marginBottom: 2 }}>
              {card.date}
            </div>
          )}
          <div style={{ fontWeight: 700, fontSize: 11, lineHeight: 1.2 }}>
            {card.title.slice(0, 40)}{card.title.length > 40 ? "…" : ""}
          </div>
        </button>
      ))}
    </div>
  );
}
