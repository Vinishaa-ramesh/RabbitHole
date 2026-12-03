/**
 * TurningPointPanel — shows the identified turning point and runner-ups.
 */

import { useSessionStore } from "../store/sessionStore";
import { COLORS } from "./board/cards/cardStyles";

export function TurningPointPanel() {
  const turningPoint = useSessionStore((s) => s.turningPoint);
  const runnerUps = useSessionStore((s) => s.runnerUps);
  const cards = useSessionStore((s) => s.cards);
  const sources = useSessionStore((s) => s.sources);
  const setTurningPoint = useSessionStore((s) => s.setTurningPoint);

  if (!turningPoint) return null;

  const tpCard = cards.get(turningPoint.card_id);
  const tpSource = sources.get(turningPoint.source_id);

  return (
    <div style={{
      position: "fixed", left: 0, bottom: 0, width: 360,
      background: "#1e1a16", borderTop: `3px solid ${COLORS.amber}`,
      color: "#e8dcc8", fontFamily: "serif", zIndex: 90,
      maxHeight: "50vh", overflowY: "auto", padding: "16px 20px",
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
        <div style={{ fontWeight: 700, fontSize: 14, color: COLORS.amber, fontFamily: "monospace", letterSpacing: 1 }}>
          TURNING POINT
        </div>
        <button
          onClick={() => setTurningPoint(null)}
          style={{ background: "none", border: `1px solid ${COLORS.grey}`, color: COLORS.grey, padding: "2px 8px", cursor: "pointer", fontSize: 11, fontFamily: "monospace" }}
        >
          Remove
        </button>
      </div>

      {tpCard && (
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 6 }}>{tpCard.title}</div>
      )}
      <p style={{ fontSize: 12, lineHeight: 1.6, margin: "0 0 8px", color: "#c8b89a" }}>
        {turningPoint.explanation}
      </p>
      {tpSource && (
        <a href={tpSource.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: COLORS.redAccent }}>
          {tpSource.url}
        </a>
      )}

      {runnerUps.length > 0 && (
        <>
          <div style={{ marginTop: 16, marginBottom: 8, fontSize: 11, fontFamily: "monospace", color: COLORS.grey, textTransform: "uppercase", letterSpacing: 1 }}>
            Runner-ups
          </div>
          {runnerUps.map((ru, i) => {
            const ruCard = cards.get(ru.card_id);
            const ruSource = sources.get(ru.source_id);
            return (
              <div key={i} style={{ marginBottom: 12, paddingBottom: 12, borderBottom: `1px solid #3a3228` }}>
                {ruCard && <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4 }}>{ruCard.title}</div>}
                <p style={{ fontSize: 11, lineHeight: 1.5, margin: "0 0 4px", color: "#a89880" }}>{ru.explanation}</p>
                {ruSource && (
                  <a href={ruSource.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 10, color: COLORS.redAccent }}>
                    {ruSource.url}
                  </a>
                )}
                <div style={{ marginTop: 6 }}>
                  <button
                    onClick={() => setTurningPoint(ru.card_id)}
                    style={{ background: COLORS.redAccent, color: "#fff", border: "none", padding: "3px 10px", cursor: "pointer", fontSize: 11, fontFamily: "monospace" }}
                  >
                    Make Primary
                  </button>
                </div>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
