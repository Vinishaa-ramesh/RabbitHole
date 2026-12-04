import { useId } from "react";

/**
 * Push pin with a shaded head and a cast shadow on the card (Requirement 4.1).
 * Positioned at the top centre of its (relatively positioned) parent so it
 * moves with the card while dragging (Requirement 4.2). Decorative only.
 */
export function PushPin({ size = 18 }: { size?: number }) {
  const gid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const headId = `pin-head-${gid}`;
  return (
    <svg
      data-testid="push-pin"
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size + 6}
      viewBox="0 0 18 24"
      style={{
        position: "absolute",
        top: -8,
        left: "50%",
        transform: "translateX(-50%)",
        pointerEvents: "none",
        overflow: "visible",
        zIndex: 1,
      }}
    >
      <defs>
        <radialGradient id={headId} cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#e05a4f" />
          <stop offset="80%" stopColor="#7a2420" />
        </radialGradient>
      </defs>
      {/* cast shadow on the paper */}
      <ellipse cx="12" cy="16" rx="6" ry="3" fill="rgba(0,0,0,0.38)" />
      {/* needle */}
      <rect x="8.2" y="10" width="1.6" height="8" fill="#9a9a9a" />
      {/* shaded head */}
      <circle cx="9" cy="8" r="7" fill={`url(#${headId})`} stroke="#5a1b18" strokeWidth="0.6" />
      <ellipse cx="6.8" cy="5.6" rx="2" ry="1.3" fill="rgba(255,255,255,0.45)" />
    </svg>
  );
}
