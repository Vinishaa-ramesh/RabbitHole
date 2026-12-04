import { useMemo, useState } from "react";
import { useSessionStore } from "../store/sessionStore";
import { CardSources } from "../components/CardSources";
import { ExportControls } from "../components/ExportControls";
import { COLORS } from "../components/board/cards/cardStyles";
import { buildReportPages, type ReportPage } from "../lib/reportPagination";

const INK = "#1a1a1a";
const INK_SOFT = "#3d352b";
const INK_LABEL = "#4a4034";
const PAPER_LINK = "#862420";
const PAPER_RULE = "#b8a98a";

const sectionHeading = {
  fontFamily: "monospace", letterSpacing: 1, textTransform: "uppercase", fontSize: 13,
  color: INK_LABEL, marginBottom: 16, marginTop: 0,
} as const;

const navButton = (disabled: boolean) => ({
  background: "none", color: disabled ? "#8a8070" : COLORS.lightPaper,
  border: `1px solid ${disabled ? "#5a5248" : COLORS.grey}`, padding: "6px 14px",
  cursor: disabled ? "default" : "pointer", fontSize: 12, fontFamily: "monospace",
}) as const;

function continuation(label: string, total: number, page: number, count: number): string {
  return count > 1 ? `${label} (${total}) — ${page}/${count}` : `${label} (${total})`;
}

export function FileScreen() {
  const setScreen = useSessionStore((s) => s.setScreen);
  const cards = useSessionStore((s) => s.cards);
  const sources = useSessionStore((s) => s.sources);
  const turningPoint = useSessionStore((s) => s.turningPoint);
  const notes = useSessionStore((s) => s.notes);
  const [pageIndex, setPageIndex] = useState(0);

  const sourceList = useMemo(() => Array.from(sources.values()), [sources]);
  const cardList = useMemo(() => Array.from(cards.values()), [cards]);
  const noteList = useMemo(() => Array.from(notes.values()), [notes]);
  const pages = useMemo(
    () => buildReportPages({ turningPoint, cards: cardList, sources: sourceList, notes: noteList }),
    [turningPoint, cardList, sourceList, noteList],
  );
  const safeIndex = Math.min(pageIndex, pages.length - 1);
  const page: ReportPage = pages[safeIndex];

  const renderPage = () => {
    switch (page.kind) {
      case "turning_point": {
        const tpCard = turningPoint ? cards.get(turningPoint.card_id) : undefined;
        const tpSource = turningPoint ? sources.get(turningPoint.source_id) : undefined;
        return (
          <section>
            <h2 style={{ ...sectionHeading, color: "#7a5a12" }}>Turning Point</h2>
            <div style={{ border: "2px solid #7a5a12", borderRadius: 2, padding: "16px 20px" }}>
              {tpCard && <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 8 }}>{tpCard.title}</div>}
              <p style={{ lineHeight: 1.7, margin: "0 0 10px", fontSize: 14 }}>{turningPoint?.explanation}</p>
              {tpSource && (
                <a href={tpSource.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: PAPER_LINK }}>
                  {tpSource.url}
                </a>
              )}
            </div>
          </section>
        );
      }
      case "cards":
        return (
          <section>
            <h2 style={sectionHeading}>
              {continuation("Board Cards", cardList.length, page.sectionPage, page.sectionPageCount)}
            </h2>
            {page.cards.length === 0 && <p style={{ fontSize: 13, color: INK_SOFT, margin: 0 }}>No cards.</p>}
            <div style={{ display: "grid", gap: 12 }}>
              {page.cards.map((card) => (
                <div key={card.id} data-testid="file-card" data-card-id={card.id} style={{
                  border: `1px solid ${card.is_turning_point ? "#7a5a12" : PAPER_RULE}`,
                  borderRadius: 2, padding: "14px 16px",
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                    <span style={{ fontWeight: 700, fontSize: 14 }}>{card.title}</span>
                    <span style={{ fontFamily: "monospace", fontSize: 10, color: INK_LABEL, textTransform: "uppercase" }}>
                      {card.type}
                    </span>
                  </div>
                  {card.date && <div style={{ fontFamily: "monospace", fontSize: 11, color: INK_LABEL, marginBottom: 6 }}>{card.date}</div>}
                  {card.body && <p style={{ fontSize: 13, margin: "0 0 8px", color: INK_SOFT, lineHeight: 1.6 }}>{card.body}</p>}
                  <CardSources card={card} sources={sources} variant="paper" />
                </div>
              ))}
            </div>
          </section>
        );
      case "sources":
        return (
          <section>
            <h2 style={sectionHeading}>
              {continuation("All Sources", sourceList.length, page.sectionPage, page.sectionPageCount)}
            </h2>
            {page.sources.length === 0 && <p style={{ fontSize: 13, color: INK_SOFT, margin: 0 }}>No sources.</p>}
            <div style={{ display: "grid", gap: 10 }}>
              {page.sources.map((source) => (
                <div key={source.id} data-testid="file-source" data-source-id={source.id}
                  style={{ border: `1px solid ${PAPER_RULE}`, borderRadius: 2, padding: "12px 16px" }}>
                  <a href={source.url} target="_blank" rel="noopener noreferrer"
                    style={{ fontWeight: 700, fontSize: 13, color: PAPER_LINK, display: "block", marginBottom: 4, wordBreak: "break-all" }}>
                    {source.url}
                  </a>
                  {source.publication_date && (
                    <div style={{ fontFamily: "monospace", fontSize: 10, color: INK_LABEL, marginBottom: 6 }}>{source.publication_date}</div>
                  )}
                  <blockquote style={{ borderLeft: `2px solid ${PAPER_LINK}`, marginLeft: 0, paddingLeft: 10, fontSize: 12, fontStyle: "italic", color: INK_SOFT, lineHeight: 1.5 }}>
                    {source.excerpt}
                  </blockquote>
                </div>
              ))}
            </div>
          </section>
        );
      case "notes":
        return (
          <section data-testid="file-notes">
            <h2 style={{ ...sectionHeading, marginBottom: 6 }}>
              {continuation("My notes", noteList.length, page.sectionPage, page.sectionPageCount)}
            </h2>
            <div style={{ fontFamily: "monospace", fontSize: 11, color: INK_LABEL, marginBottom: 12 }}>
              User-written. These notes are not evidence and are not sourced.
            </div>
            {noteList.length === 0 ? (
              <p data-testid="file-notes-empty" style={{ fontSize: 13, color: INK_SOFT, margin: 0 }}>
                No notes yet. Add a note from the board.
              </p>
            ) : (
              <div style={{ display: "grid", gap: 10 }}>
                {page.notes.map((note) => {
                  const attached = note.card_id ? cards.get(note.card_id) : undefined;
                  return (
                    <div key={note.id} data-testid="file-note" data-note-id={note.id}
                      style={{ border: "1px dashed #8a7a1f", borderRadius: 2, padding: "12px 16px" }}>
                      <div style={{ fontFamily: "monospace", fontSize: 10, color: INK_LABEL, textTransform: "uppercase", marginBottom: 6 }}>
                        user-written{attached ? <> · attached to <span data-testid="file-note-card">{attached.title}</span></> : " · free note"}
                      </div>
                      <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, whiteSpace: "pre-wrap", color: INK }}>{note.text}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
    }
  };

  const atFirst = safeIndex === 0;
  const atLast = safeIndex === pages.length - 1;

  return (
    <div style={{
      minHeight: "100vh", background: COLORS.boardBackground,
      color: "#e8dcc8", fontFamily: "serif",
    }}>
      <style>{`.file-nav-btn:focus-visible { outline: 2px solid ${COLORS.amber}; outline-offset: 2px; }`}</style>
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
            className="file-nav-btn"
            onClick={() => setScreen("board")}
            style={{ background: "none", color: COLORS.grey, border: `1px solid ${COLORS.grey}`, padding: "6px 14px", cursor: "pointer", fontSize: 12, fontFamily: "monospace" }}
          >
            ← Board
          </button>
        </div>
      </div>

      <div style={{ maxWidth: 800, margin: "0 auto", padding: "32px 24px" }}>
        <div
          data-testid="file-page"
          data-page-kind={page.kind}
          data-page-number={safeIndex + 1}
          style={{
            backgroundColor: COLORS.lightPaper, color: INK, border: `1px solid ${PAPER_RULE}`,
            boxShadow: "0 6px 24px rgba(0,0,0,0.45)", minHeight: 520, padding: "32px 36px",
          }}
        >
          {renderPage()}
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 16 }}>
          <button
            type="button" className="file-nav-btn" data-testid="file-prev"
            disabled={atFirst} onClick={() => setPageIndex(Math.max(0, safeIndex - 1))}
            style={navButton(atFirst)}
          >
            ← Previous
          </button>
          <div
            role="status" aria-live="polite" data-testid="file-page-indicator"
            style={{ fontFamily: "monospace", fontSize: 12, color: COLORS.grey }}
          >
            {`Page ${safeIndex + 1} of ${pages.length}`}
          </div>
          <button
            type="button" className="file-nav-btn" data-testid="file-next"
            disabled={atLast} onClick={() => setPageIndex(Math.min(pages.length - 1, safeIndex + 1))}
            style={navButton(atLast)}
          >
            Next →
          </button>
        </div>
      </div>
    </div>
  );
}
