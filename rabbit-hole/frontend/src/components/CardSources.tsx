/**
 * CardSources — lists every source of a card (source_id plus
 * additional_source_ids). A disputed card shows each competing account
 * separately with its own source link and verbatim quote; accounts are never
 * merged. Source ids that do not resolve are skipped.
 */
import type { Card, Source } from "../types";
import { COLORS } from "./board/cards/cardStyles";

const SAFE_URL = /^https?:\/\//i;

function SourceLink({ source }: { source: Source }) {
  return SAFE_URL.test(source.url) ? (
    <a href={source.url} target="_blank" rel="noopener noreferrer"
      style={{ fontSize: 11, color: COLORS.redAccent, display: "block", marginBottom: 4, wordBreak: "break-all" }}>
      {source.url}
    </a>
  ) : (
    <span style={{ fontSize: 11, color: COLORS.grey, display: "block", marginBottom: 4, wordBreak: "break-all" }}>
      {source.url}
    </span>
  );
}

const quoteStyle = {
  borderLeft: `2px solid ${COLORS.redAccent}`, marginLeft: 0, marginTop: 0, marginBottom: 8, paddingLeft: 10,
  fontSize: 12, fontStyle: "italic", color: "#a89880", lineHeight: 1.5,
} as const;

export function CardSources({ card, sources }: { card: Card; sources: Map<string, Source> }) {
  const ids = Array.from(new Set([card.source_id, ...(card.additional_source_ids ?? [])]));
  const resolved = ids.map((id) => sources.get(id)).filter((s): s is Source => !!s);
  const accounts = (card.competing_accounts ?? []).filter((a) => sources.has(a.source_id));
  const disputed = card.claim_classification === "disputed";
  return (
    <div data-testid="card-sources">
      {disputed && (
        <div data-testid="disputed-accounts" style={{ border: `1px dashed ${COLORS.amber}`, padding: "8px 10px", marginBottom: 8 }}>
          <div style={{ fontFamily: "monospace", fontSize: 10, color: COLORS.amber, textTransform: "uppercase", marginBottom: 6 }}>
            Disputed: sources disagree. Accounts are shown separately and not merged.
          </div>
          {accounts.length === 0 && (
            <div style={{ fontSize: 12, color: COLORS.grey }}>No competing accounts were recorded.</div>
          )}
          {accounts.map((a) => (
            <div key={a.source_id} data-testid="competing-account" data-source-id={a.source_id}>
              <SourceLink source={sources.get(a.source_id)!} />
              <blockquote style={quoteStyle}>{a.quote}</blockquote>
            </div>
          ))}
        </div>
      )}
      {resolved.length > 1 && (
        <div style={{ fontFamily: "monospace", fontSize: 10, color: COLORS.grey, textTransform: "uppercase", marginBottom: 4 }}>
          Sources ({resolved.length})
        </div>
      )}
      {resolved.map((s) => (
        <div key={s.id} data-testid="card-source" data-source-id={s.id}>
          <SourceLink source={s} />
          {s.publication_date && (
            <div style={{ fontFamily: "monospace", fontSize: 10, color: COLORS.grey, marginBottom: 4 }}>{s.publication_date}</div>
          )}
          <blockquote style={quoteStyle}>{s.excerpt}</blockquote>
        </div>
      ))}
    </div>
  );
}
