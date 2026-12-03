import { useState } from "react";
import { useSessionStore } from "../store/sessionStore";
import { isValidStoryInput } from "../lib/validators";
import { COLORS } from "../lib/designTokens";

export function HomeScreen() {
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const setSessionId = useSessionStore((s) => s.setSessionId);
  const setScreen = useSessionStore((s) => s.setScreen);
  const sessionId = useSessionStore((s) => s.sessionId);
  const currentScreen = useSessionStore((s) => s.screen);

  const handleSubmit = async () => {
    setError(null);
    const validation = isValidStoryInput(input);
    if (!validation.valid) {
      setError(
        validation.error === "empty"
          ? "Please enter a story or URL"
          : "Please enter at least 50 characters"
      );
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/story/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ story: input }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.detail ?? "Submission failed.");
        return;
      }
      const data = await res.json();
      setSessionId(data.session_id);
      setScreen("building");
    } catch {
      setError("Could not connect to the server.");
    } finally {
      setLoading(false);
    }
  };

  const handleResume = () => {
    // Route to building or board based on what screen is currently active in the store.
    const dest = currentScreen === "building" ? "building" : "board";
    setScreen(dest);
  };

  const handleNew = () => {
    useSessionStore.getState().reset();
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        background: COLORS.corkSurface,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "serif",
        color: "#e8dcc8",
      }}
    >
      <div style={{ maxWidth: 600, width: "100%", padding: "0 24px" }}>
        {/* Logo / title */}
        <div style={{ marginBottom: 40, textAlign: "center" }}>
          <div
            style={{
              fontSize: 48,
              fontWeight: 700,
              letterSpacing: 2,
              color: "#e8dcc8",
              lineHeight: 1,
            }}
          >
            🐇 Rabbit Hole
          </div>
          <div
            style={{
              fontSize: 15,
              color: COLORS.grey,
              marginTop: 8,
              fontFamily: "sans-serif",
            }}
          >
            Trace the trail of events that led to the incident.
          </div>
        </div>

        {/* Resume / New options when a session is already active */}
        {sessionId !== null && (
          <div
            style={{
              marginBottom: 24,
              padding: "12px 16px",
              border: `1px solid ${COLORS.grey}`,
              borderRadius: 2,
              fontSize: 13,
              fontFamily: "sans-serif",
              background: "rgba(0,0,0,0.25)",
            }}
          >
            <span style={{ color: COLORS.amber }}>
              You have an active investigation.
            </span>
            <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
              <button
                onClick={handleResume}
                style={{
                  background: COLORS.redAccent,
                  color: "#fff",
                  border: "none",
                  padding: "6px 14px",
                  cursor: "pointer",
                  fontSize: 12,
                  fontFamily: "monospace",
                  borderRadius: 2,
                }}
              >
                Resume
              </button>
              <button
                onClick={handleNew}
                style={{
                  background: "none",
                  color: COLORS.grey,
                  border: `1px solid ${COLORS.grey}`,
                  padding: "6px 14px",
                  cursor: "pointer",
                  fontSize: 12,
                  fontFamily: "monospace",
                  borderRadius: 2,
                }}
              >
                New
              </button>
            </div>
          </div>
        )}

        {/* Story input */}
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Paste a news article URL or the article text here…"
          rows={6}
          style={{
            width: "100%",
            background: COLORS.agedPaper,
            color: "#1a1510",
            border: `1px solid ${error ? COLORS.redAccent : COLORS.grey}`,
            borderRadius: 2,
            padding: "12px 14px",
            fontSize: 14,
            fontFamily: "serif",
            resize: "vertical",
            outline: "none",
            boxSizing: "border-box",
            lineHeight: 1.6,
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleSubmit();
          }}
        />

        {/* Inline validation message */}
        {error && (
          <div
            style={{
              color: COLORS.redAccent,
              fontSize: 12,
              marginTop: 8,
              fontFamily: "sans-serif",
            }}
          >
            {error}
          </div>
        )}

        <button
          onClick={handleSubmit}
          disabled={loading}
          style={{
            marginTop: 16,
            width: "100%",
            background: COLORS.redAccent,
            color: "#fff",
            border: "none",
            padding: "14px",
            borderRadius: 2,
            fontSize: 15,
            fontFamily: "monospace",
            letterSpacing: 1,
            cursor: loading ? "not-allowed" : "pointer",
            opacity: loading ? 0.7 : 1,
          }}
        >
          {loading ? "Starting investigation…" : "START INVESTIGATION"}
        </button>

        <div
          style={{
            marginTop: 12,
            textAlign: "center",
            fontSize: 11,
            color: COLORS.grey,
            fontFamily: "sans-serif",
          }}
        >
          ⌘ + Enter to submit
        </div>
      </div>
    </div>
  );
}
