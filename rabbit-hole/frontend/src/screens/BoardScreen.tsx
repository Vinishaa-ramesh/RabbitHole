import { useMemo, useState } from "react";
import { useSessionStore, selectSearchResults } from "../store/sessionStore";
import { Board } from "../components/board/Board";
import { TurningPointPanel } from "../components/TurningPointPanel";
import { TimelineStrip } from "../components/TimelineStrip";
import { SearchFilter } from "../components/SearchFilter";
import { ExportControls } from "../components/ExportControls";
import { useUndoHistory } from "../hooks/useUndoHistory";
import { COLORS } from "../components/board/cards/cardStyles";
import type { CardType } from "../types";

export function BoardScreen() {
  const setScreen = useSessionStore((s) => s.setScreen);
  const { canUndo, undo, canRedo, redo } = useUndoHistory();
  const [addNoteRequest, setAddNoteRequest] = useState(0);
  const cards = useSessionStore((s) => s.cards);
  const setSpotlight = useSessionStore((s) => s.setSpotlight);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<CardType | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ cardId: string; nonce: number } | null>(null);
  const results = useMemo(() => selectSearchResults({ cards }, query, typeFilter), [cards, query, typeFilter]);

  const onSelectResult = (cardId: string) => {
    setSpotlight(cardId);
    setFocusRequest((prev) => ({ cardId, nonce: (prev?.nonce ?? 0) + 1 }));
  };

  return (
    <div style={{
      width: "100vw", height: "100vh", background: COLORS.boardBackground,
      display: "flex", flexDirection: "column", overflow: "hidden",
    }}>
      {/* Top toolbar */}
      <div style={{
        height: 48, background: "#1e1a16", borderBottom: `1px solid ${COLORS.grey}`,
        display: "flex", alignItems: "center", padding: "0 16px", gap: 16,
        flexShrink: 0, zIndex: 50,
      }}>
        <div style={{ fontFamily: "serif", fontWeight: 700, fontSize: 16, color: "#e8dcc8", marginRight: 8 }}>
          🐇
        </div>
        <SearchFilter
          query={query}
          type={typeFilter}
          results={results}
          onQueryChange={setQuery}
          onTypeChange={setTypeFilter}
          onSelectResult={onSelectResult}
        />
        <div style={{ flex: 1 }} />
        <button
          onClick={undo}
          disabled={!canUndo}
          title="Undo last action"
          style={{
            background: "none", color: canUndo ? "#e8dcc8" : COLORS.grey,
            border: `1px solid ${canUndo ? COLORS.grey : "#3a3228"}`,
            padding: "4px 10px", cursor: canUndo ? "pointer" : "not-allowed",
            fontSize: 11, fontFamily: "monospace",
          }}
        >
          ↩ Undo
        </button>
        <button
          onClick={redo}
          disabled={!canRedo}
          title="Redo last undone action"
          style={{
            background: "none", color: canRedo ? "#e8dcc8" : COLORS.grey,
            border: `1px solid ${canRedo ? COLORS.grey : "#3a3228"}`,
            padding: "4px 10px", cursor: canRedo ? "pointer" : "not-allowed",
            fontSize: 11, fontFamily: "monospace",
          }}
        >
          ↪ Redo
        </button>
        <button
          onClick={() => setAddNoteRequest((n) => n + 1)}
          title="Add a sticky note to the board"
          style={{
            background: "none", color: "#e8dcc8", border: `1px solid ${COLORS.grey}`,
            padding: "4px 10px", cursor: "pointer", fontSize: 11, fontFamily: "monospace",
          }}
        >
          + Add note
        </button>
        <ExportControls />
        <button
          onClick={() => setScreen("file")}
          style={{
            background: COLORS.redAccent, color: "#fff", border: "none",
            padding: "6px 14px", cursor: "pointer", fontSize: 12, fontFamily: "monospace",
          }}
        >
          Investigation File
        </button>
      </div>

      {/* Board */}
      <div style={{ flex: 1, position: "relative", overflow: "hidden", minHeight: 0 }}>
        <Board addNoteRequest={addNoteRequest} focusRequest={focusRequest} />
      </div>

      <TurningPointPanel />
      <TimelineStrip />
    </div>
  );
}
