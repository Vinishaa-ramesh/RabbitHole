/**
 * SearchFilter — text input with a results dropdown + card type filter.
 * Controlled by BoardScreen; selecting a result focuses the Board on that card.
 */

import { useEffect, useState } from "react";
import { COLORS } from "./board/cards/cardStyles";
import type { Card, CardType } from "../types";

const CARD_TYPES: CardType[] = ["story", "person", "organization", "event", "quote", "document", "question"];
const LISTBOX_ID = "card-search-results";

interface SearchFilterProps {
  query: string;
  type: CardType | null;
  results: Card[];
  onQueryChange: (query: string) => void;
  onTypeChange: (type: CardType | null) => void;
  onSelectResult: (cardId: string) => void;
}

export function SearchFilter({ query, type, results, onQueryChange, onTypeChange, onSelectResult }: SearchFilterProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  useEffect(() => { setActive(-1); }, [query, type]);

  const showList = open && query.length > 0;
  const optionId = (i: number) => `${LISTBOX_ID}-opt-${i}`;

  const select = (card: Card) => {
    onSelectResult(card.id);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (results.length === 0) return;
      e.preventDefault();
      setOpen(true);
      const delta = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i < 0 ? (delta > 0 ? 0 : results.length - 1) : (i + delta + results.length) % results.length));
    } else if (e.key === "Enter") {
      if (showList && active >= 0 && results[active]) {
        e.preventDefault();
        select(results[active]);
      }
    } else if (e.key === "Escape") {
      setOpen(false);
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  };

  const fieldStyle: React.CSSProperties = {
    background: "#2a2420", color: "#e8dcc8", border: `1px solid ${COLORS.grey}`,
    borderRadius: 2, fontSize: 12, fontFamily: "sans-serif",
  };

  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center", fontFamily: "sans-serif" }}>
      <div style={{ position: "relative" }}>
        <input
          type="text"
          placeholder="Search cards…"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showList && results.length > 0}
          aria-controls={LISTBOX_ID}
          aria-activedescendant={showList && active >= 0 ? optionId(active) : undefined}
          value={query}
          onChange={(e) => { onQueryChange(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          style={{ ...fieldStyle, padding: "6px 10px", width: 180 }}
        />
        {showList && (
          results.length > 0 ? (
            <ul
              id={LISTBOX_ID}
              role="listbox"
              aria-label="Matching cards"
              style={{
                position: "absolute", top: "100%", left: 0, marginTop: 2, padding: 0, listStyle: "none",
                minWidth: 260, maxHeight: 280, overflowY: "auto", zIndex: 100,
                background: "#2a2420", border: `1px solid ${COLORS.grey}`, boxShadow: "0 4px 12px rgba(0,0,0,0.5)",
              }}
            >
              {results.map((c, i) => (
                <li
                  key={c.id}
                  id={optionId(i)}
                  role="option"
                  aria-selected={i === active}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => select(c)}
                  style={{
                    padding: "6px 10px", cursor: "pointer", fontSize: 12, color: "#e8dcc8",
                    background: i === active ? "#3a3228" : "transparent",
                    outline: i === active ? `2px solid ${COLORS.redAccent}` : "none", outlineOffset: -2,
                  }}
                >
                  <span>{c.title}</span>
                  <span style={{ marginLeft: 8, opacity: 0.6, fontSize: 10 }}>{c.type}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div
              id={LISTBOX_ID}
              role="status"
              style={{
                position: "absolute", top: "100%", left: 0, marginTop: 2, padding: "6px 10px", minWidth: 180,
                zIndex: 100, background: "#2a2420", border: `1px solid ${COLORS.grey}`, color: "#e8dcc8", fontSize: 12,
              }}
            >
              No matching cards
            </div>
          )
        )}
      </div>
      <select
        value={type ?? ""}
        onChange={(e) => {
          const v = e.target.value as CardType | "";
          onTypeChange(v === "" ? null : v);
        }}
        style={{ ...fieldStyle, padding: "6px 8px", outline: "none" }}
      >
        <option value="">All types</option>
        {CARD_TYPES.map((t) => (
          <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
        ))}
      </select>
    </div>
  );
}
