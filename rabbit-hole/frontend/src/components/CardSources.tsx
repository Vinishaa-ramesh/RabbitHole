/**
 * CardSources — lists every source of a card (source_id plus
 * additional_source_ids). A disputed card shows each competing account
 * separately with its own source link and verbatim quote; accounts are never
 * merged. Source ids that do not resolve are skipped.
 */
import type { Card, Source } from "../types";
import { COLORS } from "./board/cards/cardStyles";

const SAFE_URL = /^https?:\/\//i;

export type CardSourcesVariant = "dark" | "paper";

const PAPER = { link: "#862420", ink: "#3d352b", label: "#4a4034", amber: "#7a5a12" } as const;

function SourceLink({ source, variant = "dark" }: { source: Source; variant?: CardSourcesVariant }) {
  const paper = variant === "paper";
  return SAFE_URL.test(source.url) ? (
    <a href={source.url} target="_blank" rel="noopener noreferrer"
      style={{ fontSize: 11, color: paper ? PAPER.link : COLORS.redAccent, display: "block", marginBottom: 4, wordBreak: "break-all" }}>
      {source.url}
    </a>
  ) : (
    <span style={{ fontSize: 11, color: paper ? PAPER.label : COLORS.grey, display: "block", marginBottom: 4, wordBreak: "break-all" }}>
      {source.url}
    </span>
  );
}

const quoteStyle = {
  borderLeft: `2px solid ${COLORS.redAccent}`, marginLeft: 0, marginTop: 0, marginBottom: 8, paddingLeft: 10,
  fontSize: 12, fontStyle: "italic", color: "#a89880", lineHeight: 1.5,
} as const;
const paperQuoteStyle = { ...quoteStyle, borderLeft: `2px solid ${PAPER.link}`, color: PAPER.ink } as const;

export function CardSources({ card, sources, variant = "dark" }: {
  card: Card; sources: Map<string, Source>; variant?: CardSourcesVariant;
}) {
  const paper = variant === "paper";
  const qStyle = paper ? paperQuoteStyle : quoteStyle;
  const labelColor = paper ? PAPER.label : COLORS.grey;
  const amber = paper ? PAPER.amber : COLORS.amber;
  const ids = Array.from(new Set([card.source_id, ...(card.additional_source_ids ?? [])]));
  const resolved = ids.map((id) => sources.get(id)).filter((s): s is Source => !!s);
  const accounts = (card.competing_accounts ?? []).filter((a) => sources.has(a.source_id));
  const disputed = card.claim_classification === "disputed";
  return (
    <div data-testid="card-sources">
      {disputed && (
        <div data-testid="disputed-accounts" style={{ border: `1px dashed ${amber}`, padding: "8px 10px", marginBottom: 8 }}>
          <div style={{ fontFamily: "monospace", fontSize: 10, color: amber, textTransform: "uppercase", marginBottom: 6 }}>
            Disputed: sources disagree. Accounts are shown separately and not merged.
          </div>
          {accounts.length === 0 && (
            <div style={{ fontSize: 12, color: labelColor }}>No competing accounts were recorded.</div>
          )}
          {accounts.map((a) => (
            <div key={a.source_id} data-testid="competing-account" data-source-id={a.source_id}>
              <SourceLink source={sources.get(a.source_id)!} variant={variant} />
              <blockquote style={qStyle}>{a.quote}</blockquote>
            </div>
          ))}
        </div>
      )}
      {resolved.length > 1 && (
        <div style={{ fontFamily: "monospace", fontSize: 10, color: labelColor, textTransform: "uppercase", marginBottom: 4 }}>
          Sources ({resolved.length})
        </div>
      )}
      {resolved.map((s) => (
        <div key={s.id} data-testid="card-source" data-source-id={s.id}>
          <SourceLink source={s} variant={variant} />
          {s.publication_date && (
            <div style={{ fontFamily: "monospace", fontSize: 10, color: labelColor, marginBottom: 4 }}>{s.publication_date}</div>
          )}
          <blockquote style={qStyle}>{s.excerpt}</blockquote>
        </div>
      ))}
    </div>
  );
}
