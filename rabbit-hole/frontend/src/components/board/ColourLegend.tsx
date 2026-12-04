/**
 * ColourLegend — key for thread colours and the guess style.
 */
import { CATEGORY_COLOURS, NEUTRAL_COLOUR } from "../../lib/colourLegend";
import type { RelationshipCategory } from "../../types";
import { GUESS_STROKE } from "./UserStringEdge";

export const LEGEND_DISCLAIMER =
  "Colour indicates relationship type only. It does not imply causation, coordination, or wrongdoing.";

export const LEGEND_CATEGORIES = Object.keys(CATEGORY_COLOURS) as RelationshipCategory[];

const swatch = (colour: string, dashed = false): React.CSSProperties => ({
  display: "inline-block",
  width: 28,
  height: 0,
  borderTop: `3px ${dashed ? "dashed" : "solid"} ${colour}`,
  marginRight: 8,
  verticalAlign: "middle",
});

export function ColourLegend() {
  return (
    <aside
      aria-label="Thread colour legend"
      style={{
        position: "absolute",
        right: 12,
        top: 12,
        zIndex: 5,
        maxWidth: 240,
        padding: "8px 10px",
        background: "rgba(30,24,18,0.85)",
        color: "#E8E0D0",
        fontSize: 12,
        fontFamily: "sans-serif",
        borderRadius: 4,
      }}
    >
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {LEGEND_CATEGORIES.map((c) => (
          <li key={c} data-legend={c}>
            <span style={swatch(CATEGORY_COLOURS[c])} />
            {c}
          </li>
        ))}
        <li data-legend="neutral">
          <span style={swatch(NEUTRAL_COLOUR)} />
          Neutral (no category)
        </li>
        <li data-legend="guess">
          <span style={swatch(GUESS_STROKE, true)} />
          Guess (user-drawn)
        </li>
      </ul>
      <p style={{ margin: "6px 0 0", fontSize: 11 }}>{LEGEND_DISCLAIMER}</p>
    </aside>
  );
}
