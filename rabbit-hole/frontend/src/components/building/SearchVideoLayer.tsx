import { useState } from "react";
import { useReducedMotion } from "../../hooks/useReducedMotion";
import searchVideo from "../../../assets/search_video.mp4";

const LAYER_STYLE = {
  position: "absolute",
  inset: 0,
  width: "100%",
  height: "100%",
  pointerEvents: "none",
  zIndex: 1,
} as const;

/** Static loading visual used under reduced motion or when the video fails. */
function StaticVisual() {
  return (
    <div
      data-testid="search-loading-static"
      role="img"
      aria-label="Searching for sources"
      style={{ ...LAYER_STYLE, display: "flex", alignItems: "center", justifyContent: "center" }}
    >
      <svg width="120" height="120" viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="50" cy="50" r="30" fill="none" stroke="#e8dcc8" strokeWidth="6" opacity="0.5" />
        <line x1="72" y1="72" x2="104" y2="104" stroke="#e8dcc8" strokeWidth="8" strokeLinecap="round" opacity="0.5" />
      </svg>
    </div>
  );
}

/**
 * Bundled looping search video shown while the pipeline runs. Under reduced
 * motion the video is not mounted (so it cannot autoplay) and a static visual
 * is shown instead. A video error falls back to the same static visual.
 */
export function SearchVideoLayer() {
  const reduced = useReducedMotion();
  const [failed, setFailed] = useState(false);
  if (reduced || failed) return <StaticVisual />;
  return (
    <video
      data-testid="search-video"
      src={searchVideo}
      autoPlay
      loop
      muted
      playsInline
      preload="auto"
      aria-hidden="true"
      onError={() => setFailed(true)}
      style={{ ...LAYER_STYLE, objectFit: "cover" }}
    />
  );
}
