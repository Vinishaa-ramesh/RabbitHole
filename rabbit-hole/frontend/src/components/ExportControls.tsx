/**
 * ExportControls — PDF and JSON export buttons.
 */

import { useRef, useState } from "react";
import { useSessionStore } from "../store/sessionStore";
import { COLORS } from "./board/cards/cardStyles";
import { apiUrl } from "../lib/api";

export function ExportControls() {
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const exportJson = useSessionStore((s) => s.exportJSON);
  const importSession = useSessionStore((s) => s.importSession);
  const [importError, setImportError] = useState<string | null>(null);
  const [conversions, setConversions] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Read the chosen file locally (no network) and hand the text to the store.
  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImportError(null);
    setConversions([]);
    const reader = new FileReader();
    reader.onerror = () => setImportError("Could not read the file.");
    reader.onload = () => {
      try {
        const result = importSession(String(reader.result ?? ""));
        setConversions(result.noteConversions);
      } catch (err) {
        setImportError(err instanceof Error ? err.message : "Import failed.");
      }
    };
    reader.readAsText(file);
  };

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
        notes: Array.from(state.notes.values()),
      };

      const response = await fetch(apiUrl("/export/pdf"), {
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
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        style={{
          background: "#2a2420", color: "#e8dcc8", border: `1px solid ${COLORS.grey}`,
          padding: "6px 14px", borderRadius: 2, cursor: "pointer",
          fontSize: 12, fontFamily: "monospace",
        }}
      >
        Import JSON
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        aria-label="Import JSON file"
        data-testid="import-json-input"
        onChange={handleImportFile}
        style={{ display: "none" }}
      />
      {pdfError && <span style={{ color: COLORS.amber, fontSize: 11 }}>{pdfError}</span>}
      {importError && (
        <span role="alert" data-testid="import-error" style={{ color: COLORS.amber, fontSize: 11 }}>
          Import failed: {importError}
        </span>
      )}
      {conversions.length > 0 && (
        <div role="status" data-testid="import-notice" style={{ color: "#e8dcc8", fontSize: 11, border: `1px solid ${COLORS.amber}`, padding: "4px 8px", maxWidth: 360 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
            <strong>Import notice</strong>
            <button type="button" aria-label="Dismiss import notice" onClick={() => setConversions([])}
              style={{ background: "none", border: "none", color: "#e8dcc8", cursor: "pointer" }}>×</button>
          </div>
          <ul style={{ margin: "4px 0 0", paddingLeft: 16 }}>
            {conversions.map((m, i) => <li key={i}>{m}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
