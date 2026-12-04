import { useSessionStore } from "../store/sessionStore";
import { CardSources } from "../components/CardSources";
import { ExportControls } from "../components/ExportControls";
import { COLORS } from "../components/board/cards/cardStyles";

export function FileScreen() {
  const setScreen = useSessionStore((s) => s.setScreen);
  const cards = useSessionStore((s) => s.cards);
  const sources = useSessionStore((s) => s.sources);
  const turningPoint = useSessionStore((s) => s.turningPoint);
  const notes = useSessionStore((s) => s.notes);

  const sourceList = Array.from(sources.values());
  const cardList = Array.from(cards.values());
  const noteList = Array.from(notes.values());

  return (
    <div style={{
      minHeight: "100vh", background: COLORS.boardBackground,
      color: "#e8dcc8", fontFamily: "serif",
    }}>
      {/* Header */}
      <div style={{
        background: "#1e1a16", borderBottom: `2px solid ${COLORS.redAccent}`,
        padding: "16px 24px", display: "flex", alignItems: "center", justifyContent: "space-between",
      }}>
        <div>
          <div style={{ fontFamily: "monospace", fontSize: 10, color: COLORS.grey, letterSpacing: 1, textTransform: "uppercase" }}>
            Rabbit Hole
          </div>
          <div style={{ fontSize: 22, fontWeight: 700 }}>Investigation File</div>
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <ExportControls />
          <button
            onClick={() => setScreen("board")}
            style={{ background: "none", color: COLORS.grey, border: `1px solid ${COLORS.grey}`, padding: "6px 14px", cursor: "pointer", fontSize: 12, fontFamily: "monospace" }}
          >
            ← Board
          </button>
        </div>
      </div>

      <div style={{ maxWidth: 800, margin: "0 auto", padding: "32px 24px" }}>
        {/* Turning Point */}
        {turningPoint && (
          <section style={{ marginBottom: 40 }}>
            <h2 style={{ fontFamily: "monospace", letterSpacing: 1, textTransform: "uppercase", fontSize: 13, color: COLORS.amber, marginBottom: 12 }}>
              Turning Point
            </h2>
            <div style={{ background: "#1e1a16", border: `2px solid ${COLORS.amber}`, borderRadius: 2, padding: "16px 20px" }}>
              {(() => {
                const tpCard = cards.get(turningPoint.card_id);
                const tpSource = sources.get(turningPoint.source_id);
                return (
                  <>
                    {tpCard && <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 8 }}>{tpCard.title}</div>}
                    <p style={{ lineHeight: 1.7, margin: "0 0 10px", fontSize: 14 }}>{turningPoint.explanation}</p>
                    {tpSource && (
                      <a href={tpSource.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: COLORS.redAccent }}>
                        {tpSource.url}
                      </a>
                    )}
                  </>
                );
              })()}
            </div>
          </section>
        )}

        {/* Cards */}
        <section style={{ marginBottom: 40 }}>
          <h2 style={{ fontFamily: "monospace", letterSpacing: 1, textTransform: "uppercase", fontSize: 13, color: COLORS.grey, marginBottom: 16 }}>
            Board Cards ({cardList.length})
          </h2>
          <div style={{ display: "grid", gap: 12 }}>
            {cardList.map((card) => {
              return (
                <div key={card.id} data-testid="file-card" data-card-id={card.id} style={{
                  background: "#1e1a16", border: `1px solid ${card.is_turning_point ? COLORS.amber : "#3a3228"}`,
                  borderRadius: 2, padding: "14px 16px",
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                    <span style={{ fontWeight: 700, fontSize: 14 }}>{card.title}</span>
                    <span style={{ fontFamily: "monospace", fontSize: 10, color: COLORS.grey, textTransform: "uppercase" }}>
                      {card.type}
                    </span>
                  </div>
                  {card.date && <div style={{ fontFamily: "monospace", fontSize: 11, color: COLORS.grey, marginBottom: 6 }}>{card.date}</div>}
                  {card.body && <p style={{ fontSize: 13, margin: "0 0 8px", color: "#c8b89a", lineHeight: 1.6 }}>{card.body}</p>}
                  <CardSources card={card} sources={sources} />
                </div>
              );
            })}
          </div>
        </section>

        {/* All Sources */}
        <section>
          <h2 style={{ fontFamily: "monospace", letterSpacing: 1, textTransform: "uppercase", fontSize: 13, color: COLORS.grey, marginBottom: 16 }}>
            All Sources ({sourceList.length})
          </h2>
          <div style={{ display: "grid", gap: 10 }}>
            {sourceList.map((source) => (
              <div key={source.id} data-testid="file-source" data-source-id={source.id} style={{ background: "#1e1a16", border: "1px solid #3a3228", borderRadius: 2, padding: "12px 16px" }}>
                <a href={source.url} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 700, fontSize: 13, color: COLORS.redAccent, display: "block", marginBottom: 4, wordBreak: "break-all" }}>
                  {source.url}
                </a>
                {source.publication_date && (
                  <div style={{ fontFamily: "monospace", fontSize: 10, color: COLORS.grey, marginBottom: 6 }}>{source.publication_date}</div>
                )}
                <blockquote style={{ borderLeft: `2px solid ${COLORS.grey}`, marginLeft: 0, paddingLeft: 10, fontSize: 12, fontStyle: "italic", color: "#a89880", lineHeight: 1.5 }}>
                  {source.excerpt}
                </blockquote>
              </div>
            ))}
          </div>
        </section>

        {/* My notes (user-written) */}
        <section data-testid="file-notes" style={{ marginTop: 40 }}>
          <h2 style={{ fontFamily: "monospace", letterSpacing: 1, textTransform: "uppercase", fontSize: 13, color: COLORS.grey, marginBottom: 6 }}>
            My notes ({noteList.length})
          </h2>
          <div style={{ fontFamily: "monospace", fontSize: 11, color: COLORS.grey, marginBottom: 12 }}>
            User-written. These notes are not evidence and are not sourced.
          </div>
          {noteList.length === 0 ? (
            <p data-testid="file-notes-empty" style={{ fontSize: 13, color: "#a89880", margin: 0 }}>
              No notes yet. Add a note from the board.
            </p>
          ) : (
            <div style={{ display: "grid", gap: 10 }}>
              {noteList.map((note) => {
                const attached = note.card_id ? cards.get(note.card_id) : undefined;
                return (
                  <div key={note.id} data-testid="file-note" data-note-id={note.id} style={{ background: "#1e1a16", border: "1px dashed #8a7a1f", borderRadius: 2, padding: "12px 16px" }}>
                    <div style={{ fontFamily: "monospace", fontSize: 10, color: COLORS.grey, textTransform: "uppercase", marginBottom: 6 }}>
                      user-written{attached ? <> · attached to <span data-testid="file-note-card">{attached.title}</span></> : " · free note"}
                    </div>
                    <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, whiteSpace: "pre-wrap", color: "#e8dcc8" }}>{note.text}</p>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
