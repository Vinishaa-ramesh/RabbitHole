/**
 * FileDrawer — slides in when the user clicks a card or string.
 * Shows Source URL, excerpt, and publication date.
 */

import { useSessionStore } from "../store/sessionStore";
import type { Card, StringLink } from "../types";
import { CardSources } from "./CardSources";
import { COLORS } from "./board/cards/cardStyles";

interface FileDrawerProps {
  card?: Card;
  link?: StringLink;
  onClose: () => void;
}

export function FileDrawer({ card, link, onClose }: FileDrawerProps) {
  const sources = useSessionStore((s) => s.sources);

  const sourceId = card?.source_id ?? link?.source_id ?? null;
  const source = sourceId ? sources.get(sourceId) : null;

  const title = card ? card.title : link ? link.label : "Details";

  return (
    <div style={{
      position: "fixed", right: 0, top: 0, bottom: 0, width: 360,
      background: COLORS.lightPaper, boxShadow: "-4px 0 20px rgba(0,0,0,0.5)",
      display: "flex", flexDirection: "column", zIndex: 100,
      fontFamily: "serif",
    }}>
      {/* Header */}
      <div style={{ padding: "16px 20px", borderBottom: `2px solid ${COLORS.grey}`, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ fontWeight: 700, fontSize: 15 }}>{title}</div>
        <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 18, color: COLORS.grey }}>✕</button>
      </div>

      {/* Body */}
      <div style={{ padding: "16px 20px", overflowY: "auto", flex: 1 }}>
        {card && (
          <>
            <div style={{ fontSize: 10, fontFamily: "monospace", color: COLORS.grey, textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>
              {card.type}
            </div>
            {card.image && (
              <div data-testid="image-credit" style={{ fontSize: 11, marginBottom: 12, color: COLORS.grey }}>
                <div style={{ fontWeight: 700 }}>Image credit</div>
                <div>{card.image.credit}{card.image.licence ? ` (${card.image.licence})` : ""}</div>
                <div style={{ fontStyle: "italic" }}>Illustrative image of {card.image.entity_name}; not evidence for this card's claim.</div>
                {/^https?:\/\//i.test(card.image.source_page_url) && (
                  <a
                    href={card.image.source_page_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: COLORS.redAccent, wordBreak: "break-all" }}
                  >
                    Image source page
                  </a>
                )}
              </div>
            )}
            {card.body && <p style={{ fontSize: 13, lineHeight: 1.6, margin: "0 0 12px" }}>{card.body}</p>}
            {card.date && (
              <div style={{ fontFamily: "monospace", fontSize: 11, color: COLORS.grey, marginBottom: 12 }}>
                {card.date}
              </div>
            )}
          </>
        )}

        {link && (
          <div style={{ marginBottom: 12 }}>
            <span style={{ fontSize: 11, fontFamily: "monospace", color: COLORS.grey }}>
              {link.is_user_guess ? "User guess" : "Fact-backed string"}
            </span>
          </div>
        )}

        {card && (card.additional_source_ids?.length || card.claim_classification === "disputed") ? (
          <CardSources card={card} sources={sources} />
        ) : source ? (
          <>
            <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 4 }}>Source</div>
            <a
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: 12, color: COLORS.redAccent, wordBreak: "break-all", display: "block", marginBottom: 8 }}
            >
              {source.url}
            </a>
            {source.publication_date && (
              <div style={{ fontFamily: "monospace", fontSize: 10, color: COLORS.grey, marginBottom: 8 }}>
                {source.publication_date}
              </div>
            )}
            <blockquote style={{
              borderLeft: `3px solid ${COLORS.redAccent}`,
              marginLeft: 0, paddingLeft: 12,
              fontStyle: "italic", fontSize: 12,
              color: "#555", lineHeight: 1.6,
            }}>
              {source.excerpt}
            </blockquote>
          </>
        ) : (
          <p style={{ color: COLORS.grey, fontSize: 12 }}>No source available.</p>
        )}
      </div>
    </div>
  );
}
