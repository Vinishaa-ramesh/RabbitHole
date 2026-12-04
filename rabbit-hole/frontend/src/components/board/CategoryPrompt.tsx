/**
 * CategoryPrompt — replaces window.prompt when the user draws a connection.
 * Collects a label and an optional category. Skipping stores category null.
 */
import { useState } from "react";
import { CATEGORY_COLOURS } from "../../lib/colourLegend";
import type { RelationshipCategory } from "../../types";

const CATEGORIES = Object.keys(CATEGORY_COLOURS) as RelationshipCategory[];

export interface CategoryPromptProps {
  onSubmit(label: string, category: RelationshipCategory | null): void;
  onCancel(): void;
}

export function CategoryPrompt({ onSubmit, onCancel }: CategoryPromptProps) {
  const [label, setLabel] = useState("");
  const [category, setCategory] = useState<RelationshipCategory | null>(null);
  const finalLabel = () => label.trim() || "related to";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Describe this connection"
      style={{
        position: "absolute", inset: 0, zIndex: 20, display: "flex",
        alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.5)",
      }}
    >
      <form
        onSubmit={(e) => { e.preventDefault(); onSubmit(finalLabel(), category); }}
        style={{ background: "#2a2118", color: "#E8E0D0", padding: 16, borderRadius: 6, width: 320, fontFamily: "sans-serif" }}
      >
        <p style={{ marginTop: 0 }}>Your guess: describe this connection. It will be marked as a guess.</p>
        <label>
          Description
          <input
            autoFocus
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="related to"
            style={{ display: "block", width: "100%", marginBottom: 8 }}
          />
        </label>
        <fieldset style={{ border: "none", padding: 0, margin: "0 0 8px" }}>
          <legend>Category (optional)</legend>
          {CATEGORIES.map((c) => (
            <label key={c} style={{ display: "block" }}>
              <input
                type="radio"
                name="category"
                value={c}
                checked={category === c}
                onChange={() => setCategory(c)}
              />{" "}
              {c}
            </label>
          ))}
        </fieldset>
        <button type="submit">Add</button>{" "}
        <button type="button" onClick={() => onSubmit(finalLabel(), null)}>Skip category</button>{" "}
        <button type="button" onClick={onCancel}>Cancel</button>
      </form>
    </div>
  );
}
