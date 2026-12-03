/**
 * SearchFilter — text input + card type filter.
 */

import { useState } from "react";
import { COLORS } from "./board/cards/cardStyles";
import type { CardType } from "../types";

const CARD_TYPES: CardType[] = ["story", "person", "organization", "event", "quote", "document", "question"];

interface SearchFilterProps {
  onQueryChange: (query: string) => void;
  onTypeChange: (type: CardType | null) => void;
}

export function SearchFilter({ onQueryChange, onTypeChange }: SearchFilterProps) {
  const [query, setQuery] = useState("");
  const [type, setType] = useState<CardType | null>(null);

  return (
    <div style={{
      display: "flex", gap: 8, alignItems: "center",
      fontFamily: "sans-serif",
    }}>
      <input
        type="text"
        placeholder="Search cards…"
        value={query}
        onChange={(e) => { setQuery(e.target.value); onQueryChange(e.target.value); }}
        style={{
          background: "#2a2420", color: "#e8dcc8", border: `1px solid ${COLORS.grey}`,
          borderRadius: 2, padding: "6px 10px", fontSize: 12, width: 180, outline: "none",
          fontFamily: "sans-serif",
        }}
      />
      <select
        value={type ?? ""}
        onChange={(e) => {
          const v = e.target.value as CardType | "";
          const newType = v === "" ? null : v;
          setType(newType);
          onTypeChange(newType);
        }}
        style={{
          background: "#2a2420", color: "#e8dcc8", border: `1px solid ${COLORS.grey}`,
          borderRadius: 2, padding: "6px 8px", fontSize: 12, outline: "none",
          fontFamily: "sans-serif",
        }}
      >
        <option value="">All types</option>
        {CARD_TYPES.map((t) => (
          <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
        ))}
      </select>
    </div>
  );
}
