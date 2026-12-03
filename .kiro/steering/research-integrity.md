# Research Integrity — Rabbit Hole

This file governs the meaning and evidentiary quality of all research output.

## Claim classifications
Represent claims using explicit classifications where supported by the schema:
- `fact`: directly supported by a reliable source, with scope matching the evidence.
- `allegation`: a claim attributed to a person, organization, filing, or publication; not independently established by attribution alone.
- `hypothesis`: a possible explanation or relationship requiring further verification.
- `unknown`: information not established by the available material.
- `disputed`: credible sources materially disagree.

Do not collapse these categories into an unqualified statement. If the current schema cannot represent a necessary distinction, flag a schema change rather than hiding the distinction in prose.

## Source requirements
- Every factual card must reference at least one valid source.
- Store the source URL, publisher/name when available, publication date when available, retrieval time, and a concise excerpt.
- Preserve the distinction between publication date, event date, and retrieval time.
- Never fabricate a URL, quote, publication date, author, or source attribution.
- An excerpt must be traceable to retrieved source text.
- Treat search snippets as discovery aids, not sufficient evidence for substantive claims.
- Record source-fetch failures and paywall/empty-content limitations rather than inventing replacement content.

## Relationship requirements
- Co-appearance, shared location, common organization, temporal proximity, or repeated mentions do not by themselves establish a relationship.
- Emit a factual relationship only when a source explicitly supports the stated relationship.
- Store the supporting source ID and a verbatim supporting quotation or exact excerpt span.
- Keep the wording no stronger than the source.
- Distinguish direct evidence from inference.
- A user-created connection must remain visibly and semantically separate from a source-backed relationship.
- Do not turn a hypothesis into a factual link merely because an LLM assigns high confidence.

## Chronology
- Distinguish when an event occurred from when an article was published.
- Do not substitute publication date for event date.
- If the event date is uncertain, represent that uncertainty; do not invent precision.
- Order only dates that can be compared reliably. Preserve unknown or approximate dates explicitly.

## Turning points and causality
- Describe the selected item as a “possible turning point” unless causation is independently established and the product requirements support a stronger statement.
- Explain why it may matter and identify the source supporting that explanation.
- Do not infer guilt, criminality, culpability, intent, or responsibility from association.

## Conflicting evidence
- Do not silently merge contradictory claims.
- Preserve competing accounts with their source references.
- Identify what is agreed, what is disputed, and what remains unknown.
- Source count is not a substitute for source quality or independence.

## Model usage
LLMs may extract, classify, summarize, and propose candidate relationships. They do not create evidence. Validate model output against retrieved source material before presenting it as factual.