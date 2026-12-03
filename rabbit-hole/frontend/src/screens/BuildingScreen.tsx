import { useEffect } from "react";
import { useSessionStore } from "../store/sessionStore";
import { useSSE } from "../hooks/useSSE";
import { Board } from "../components/board/Board";
import { COLORS } from "../components/board/cards/cardStyles";

/** Human-readable labels for each pipeline step identifier. */
export const STEP_LABELS: Record<string, string> = {
  // Identifiers emitted by backend/app/pipeline/orchestrator.py
  ArticleFetcher: "Fetching article",
  EntityExtractor: "Extracting entities",
  SearchAgent: "Searching sources",
  SourceRetriever: "Retrieving sources",
  RelationshipBuilder: "Building relationships",
  TrailBuilder: "Building timeline trail",
  TurningPointIdentifier: "Identifying possible turning point",
  // Legacy / client-side identifiers
  article_fetch: "Fetching article",
  entity_extraction: "Extracting entities",
  searching_sources: "Searching sources",
  retrieving_sources: "Retrieving sources",
  building_relationships: "Building relationships",
  building_trail: "Building timeline trail",
  identifying_turning_point: "Identifying turning point",
  reconnecting: "Reconnecting…",
};

/** Returns a non-empty human-readable label for a pipeline step id. */
export function getStepLabel(step: string): string {
  const label = STEP_LABELS[step];
  if (label) return label;
  return step.trim() ? step : "Processing…";
}

export function BuildingScreen() {
  const sessionId = useSessionStore((s) => s.sessionId);
  const pipelineStep = useSessionStore((s) => s.pipelineStep);
  const error = useSessionStore((s) => s.error);
  const setScreen = useSessionStore((s) => s.setScreen);
  const cards = useSessionStore((s) => s.cards);

  const { status } = useSSE(sessionId ?? "");

  const stepLabel =
    pipelineStep
      ? getStepLabel(pipelineStep)
      : status === "connecting"
        ? "Connecting…"
        : "Processing…";

  return (
    <div style={{
      minHeight: "100vh", background: COLORS.boardBackground,
      display: "flex", flexDirection: "column", color: "#e8dcc8",
    }}>
      {/* Top status bar */}
      <div style={{
        height: 48, background: "#1e1a16", borderBottom: `1px solid ${COLORS.grey}`,
        display: "flex", alignItems: "center", padding: "0 20px", gap: 12,
        fontFamily: "monospace", fontSize: 12, flexShrink: 0,
      }}>
        {!error && (
          <>
            <div style={{
              width: 8, height: 8, borderRadius: "50%",
              background: status === "open" ? "#4caf50" : COLORS.amber,
              animation: status === "open" ? "pulse 1.5s infinite" : "none",
            }} />
            <span style={{ color: COLORS.amber }}>{stepLabel}</span>
            <span style={{ color: COLORS.grey }}>· {cards.size} card{cards.size !== 1 ? "s" : ""} found</span>
          </>
        )}
        {error && (
          <>
            <span style={{ color: COLORS.redAccent }}>⚠ {error}</span>
            <button
              onClick={() => setScreen("home")}
              style={{ marginLeft: 12, background: "none", color: COLORS.grey, border: `1px solid ${COLORS.grey}`, padding: "2px 10px", cursor: "pointer", fontSize: 11, fontFamily: "monospace" }}
            >
              ← Back
            </button>
          </>
        )}
      </div>

      {/* Live board */}
      <div style={{ flex: 1, position: "relative" }}>
        <Board />
      </div>

      <style>{`
        @keyframes pulse { 0%,100% { opacity:1 } 50% { opacity:0.3 } }
      `}</style>
    </div>
  );
}
