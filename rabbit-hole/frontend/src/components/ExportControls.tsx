/**
 * ExportControls — PDF and JSON export buttons.
 */

import { useState } from "react";
import { useSessionStore } from "../store/sessionStore";
import { COLORS } from "./board/cards/cardStyles";

export function ExportControls() {
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const exportJson = useSessionStore((s) => s.exportJSON);

  const handlePdfExport = async () => {
    setPdfLoading(true);
    setPdfError(null);
    try {
      // Build a minimal PipelineResult from current store state.
      const state = useSessionStore.getState();
      const body = {
        session_id: state.sessionId ?? "unknown",
        cards: Array.from(state.cards.values()),
        links: Array.from(state.links.values()),
        sources: Array.from(state.sources.values()),
        trail: state.trail,
        turning_point: state.turningPoint ?? { card_id: "", explanation: "", source_id: "" },
        runner_ups: state.runnerUps,
      };

      const response = await fetch("/export/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(31_000),
      });

      if (response.status === 504) {
        setPdfError("Export timed out, try again.");
        return;
      }
      if (!response.ok) {
        setPdfError("Export failed.");
        return;
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "investigation-file.pdf";
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setPdfError("Export timed out, try again.");
    } finally {
      setPdfLoading(false);
    }
  };

  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center", fontFamily: "sans-serif" }}>
      <button
        onClick={handlePdfExport}
        disabled={pdfLoading}
        style={{
          background: COLORS.redAccent, color: "#fff", border: "none",
          padding: "6px 14px", borderRadius: 2, cursor: "pointer",
          fontSize: 12, fontFamily: "monospace",
          opacity: pdfLoading ? 0.6 : 1,
        }}
      >
        {pdfLoading ? "Exporting…" : "Export PDF"}
      </button>
      <button
        onClick={() => exportJson()}
        style={{
          background: "#2a2420", color: "#e8dcc8", border: `1px solid ${COLORS.grey}`,
          padding: "6px 14px", borderRadius: 2, cursor: "pointer",
          fontSize: 12, fontFamily: "monospace",
        }}
      >
        Export JSON
      </button>
      {pdfError && <span style={{ color: COLORS.amber, fontSize: 11 }}>{pdfError}</span>}
    </div>
  );
}
