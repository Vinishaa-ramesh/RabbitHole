import { useOverheadLight } from "../hooks/useOverheadLight";

// Sits above the board, below the toolbar (z 50), timeline (80) and drawers.
const LAYER_Z = 10;

const base = {
  position: "absolute",
  inset: 0,
  pointerEvents: "none",
  zIndex: LAYER_Z,
} as const;

export default function OverheadLight() {
  const { intensity, dim } = useOverheadLight();
  return (
    <>
      <div
        aria-hidden="true"
        data-testid="overhead-glow"
        style={{
          ...base,
          background:
            "radial-gradient(ellipse 70% 60% at 50% 0%, rgba(255,214,140,0.5) 0%, rgba(255,200,120,0.18) 50%, rgba(255,200,120,0) 100%)",
          opacity: intensity,
        }}
      />
      <div
        aria-hidden="true"
        data-testid="overhead-dim"
        style={{ ...base, background: "#000", opacity: dim }}
      />
    </>
  );
}
