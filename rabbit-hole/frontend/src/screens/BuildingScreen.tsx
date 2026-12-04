import { useEffect, useRef } from "react";
import { useSessionStore } from "../store/sessionStore";
import { useSSE } from "../hooks/useSSE";
import { Board } from "../components/board/Board";
import { SearchVideoLayer } from "../components/building/SearchVideoLayer";
import { playPop } from "../lib/popSound";
import { COLORS } from "../components/board/cards/cardStyles";
import { useReducedMotion } from "../hooks/useReducedMotion";

/** Total length of the Lights_On_Transition (Requirement 13.7). */
export const LIGHTS_ON_MS = 600;

// Status_Layer colours, each at least 4.5:1 on the near-black Dark_Screen.
const DARK_BG = "#050505";
const STATUS_ERROR = "#ff8a80";

/** Human-readable labels for each pipeline step identifier. */
export const STEP_LABELS: Record<string, string> = {
  // Identifiers emitted by backend/app/pipeline/orchestrator.py
  ArticleFetcher: "Fetching article",
  EntityExtractor: "Extracting entities",
  SearchAgent: "Searching sources",
  SourceRetriever: "Retrieving sources",
  ImageResolver: "Finding pictures",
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
  const pipelineMessage = useSessionStore((s) => s.pipelineMessage);
  const setScreen = useSessionStore((s) => s.setScreen);
  const cards = useSessionStore((s) => s.cards);
  const screen = useSessionStore((s) => s.screen);
  const reduced = useReducedMotion();

  const { status } = useSSE(sessionId ?? "");

  // The store has switched to the board: App keeps this screen mounted for the
  // Lights_On_Transition, then swaps to the board screen.
  const lit = screen === "board" && !error;

  // Pop once per strict increase of the found-card count (watermark never lowers).
  const maxFoundRef = useRef(cards.size);
  const active = !error && !lit;
  useEffect(() => {
    if (cards.size > maxFoundRef.current) {
      maxFoundRef.current = cards.size;
      if (active) {
        try {
          playPop();
        } catch {
          /* audio failure must never affect the pipeline */
        }
      }
    }
  }, [cards.size, active]);
  const stepLabel =
    pipelineStep
      ? getStepLabel(pipelineStep)
      : status === "connecting"
        ? "Connecting…"
        : "Processing…";

  return (
    <div
      data-testid="building-screen"
      data-lit={lit ? "true" : "false"}
      style={{
        height: "100vh", overflow: "hidden", background: DARK_BG,
        display: "flex", flexDirection: "column", color: "#e8dcc8", position: "relative",
      }}
    >
      {/* Search video only while the pipeline runs. */}
      {!error && !lit && <SearchVideoLayer />}

      {/* Status_Layer, above the dark layer */}
      <div
        data-testid="status-layer"
        style={{
          height: 48, background: DARK_BG, borderBottom: `1px solid ${COLORS.grey}`,
          display: "flex", alignItems: "center", padding: "0 20px", gap: 12,
          fontFamily: "monospace", fontSize: 12, flexShrink: 0,
          position: "relative", zIndex: 10,
        }}
      >
        {!error && (
          <>
            <div style={{
              width: 8, height: 8, borderRadius: "50%",
              background: status === "open" ? "#4caf50" : COLORS.amber,
              animation: status === "open" ? "pulse 1.5s infinite" : "none",
            }} />
            <span role="status" aria-live="polite" style={{ color: COLORS.amber }}>{stepLabel}</span>
            <span style={{ color: COLORS.grey }}>· {cards.size} card{cards.size !== 1 ? "s" : ""} found</span>
            {pipelineMessage && (
              <span data-testid="pipeline-message" role="status" style={{ color: COLORS.grey }}>
                · {pipelineMessage.message}
                {pipelineMessage.failedOrEmptyCount > 0 ? ` (${pipelineMessage.failedOrEmptyCount} failed or empty)` : ""}
              </span>
            )}
          </>
        )}
        {error && (
          <>
            <span role="alert" style={{ color: STATUS_ERROR }}>⚠ {error}</span>
            <button
              onClick={() => setScreen("home")}
              style={{ marginLeft: 12, background: "none", color: COLORS.grey, border: `1px solid ${COLORS.grey}`, padding: "2px 10px", cursor: "pointer", fontSize: 11, fontFamily: "monospace" }}
            >
              ← Back
            </button>
          </>
        )}
      </div>

      {/* Board appears only after the pipeline completes (Board mounts its own
          AmbientDarkLayer and OverheadLight, so no extra dark layer here). */}
      <div style={{ flex: 1, position: "relative", minHeight: 0 }}>
        {lit && <Board />}
        {lit && !reduced && (
          <div
            data-testid="lights-on-overlay"
            aria-hidden="true"
            style={{
              position: "absolute", inset: 0, background: DARK_BG, pointerEvents: "none",
              zIndex: 5, animation: `rh-lights-on ${LIGHTS_ON_MS}ms linear forwards`,
            }}
          />
        )}
      </div>

      <style>{`
        @keyframes pulse { 0%,100% { opacity:1 } 50% { opacity:0.3 } }
        /* Two flashes, at least 350 ms apart, finished within ${LIGHTS_ON_MS} ms. */
        @keyframes rh-lights-on {
          0% { opacity: 1 }
          8% { opacity: 0.45 }
          25% { opacity: 0.85 }
          68% { opacity: 0.35 }
          84% { opacity: 0.6 }
          100% { opacity: 0 }
        }
      `}</style>
    </div>
  );
}
