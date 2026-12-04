import { useEffect, useRef, useState } from "react";
import { useSessionStore } from "../store/sessionStore";
import { isValidStoryInput } from "../lib/validators";
import { filterStoryText, isUrlInput } from "../lib/textFilter";
import { COLORS } from "../lib/designTokens";
import inputBackground from "../../assets/input-background.png";
import { apiUrl } from "../lib/api";

// Input_Panel colours. Each text colour is at least 4.5:1 against PANEL_BG.
export const PANEL_BG = "#155fca";
export const PANEL_TEXT = "#f2e9d8";
export const PANEL_MUTED = "#e8e2d6";
export const PANEL_ERROR = "#ffe0dd";
const PAGE_FALLBACK = "#171615";

export function HomeScreen() {
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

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

    if (!isUrlInput(input) && filterStoryText(input).trim().length < 50) {
      setError("Please enter at least 50 characters");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(apiUrl("/story/submit"), {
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
      data-testid="home-screen"
      style={{
        minHeight: "100vh",
        backgroundColor: PAGE_FALLBACK,
        backgroundImage: `url(${inputBackground})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "serif",
        color: PANEL_TEXT,
        padding: "24px 0",
        boxSizing: "border-box",
      }}
    >
      <div
        data-testid="input-panel"
        style={{
          maxWidth: 400,
          width: "calc(100% - 48px)",
          maxHeight: 280,
          padding: "28px 24px",
          background: PANEL_BG,
          color: PANEL_TEXT,
          border: `1px solid ${COLORS.screenblue}`,
          borderRadius: 4,
          boxShadow: "0 8px 32px rgba(0,0,0,0.6)",
          boxSizing: "border-box",
          position: "fixed",
          top: "40.5%",
          left: "51%",
          transform: "translate(-50%, -50%)",
        }}
      >
        {/* Logo / title */}
        <div style={{ marginBottom: 28, textAlign: "center" }}>
          <div
            style={{
              fontSize: 28,
              fontWeight: 700,
              letterSpacing: 2,
              color: PANEL_TEXT,
              lineHeight: 1,
            }}
          >
            🐇 Rabbit Hole
          </div>
          <div
            style={{
              fontSize: 12,
              color: PANEL_MUTED,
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
              background: "rgba(255,255,255,0.05)",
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
          ref={inputRef}
          aria-label="Story or article URL"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Paste a news article URL or the article text here…"
          rows={6}
          style={{
            display: "block",
            width: "100%",
            background: "#0f0e0d",
            color: PANEL_TEXT,
            border: `1px solid ${error ? PANEL_ERROR : COLORS.grey}`,
            borderRadius: 2,
            padding: "8px 10px",
            fontSize: 14,
            fontFamily: "monospace",
            resize: "vertical",
            boxSizing: "border-box",
            lineHeight: 1.6,
            caretColor: PANEL_TEXT,
            marginTop: -10
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleSubmit();
          }}
        />
        <style>{`textarea::placeholder { color: ${PANEL_MUTED}; opacity: 1; }`}</style>

        {/* Inline validation message */}
        {error && (
          <div
            role="alert"
            style={{
              color: PANEL_ERROR,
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
            marginTop: 12,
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
            marginTop: 2,
            textAlign: "center",
            fontSize: 11,
            color: PANEL_MUTED,
            fontFamily: "sans-serif",
          }}
        >
          ⌘ + Enter to submit
        </div>
      </div>
    </div>
  );
}
