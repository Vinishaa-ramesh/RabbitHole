# Product Specification — Rabbit Hole

## Product purpose
Rabbit Hole helps a user investigate a supplied story by discovering relevant entities and sources, organizing evidence into a visual board, exploring supported relationships, examining a chronology, and exporting an auditable investigation file.

## Product principles
- The product is an investigation aid, not an authority that declares what happened.
- Make the evidence behind a claim inspectable.
- Separate sourced information from user hypotheses and model-generated interpretation.
- Make uncertainty, disagreement, missing information, and source limitations visible.
- The user remains in control of pinning, dismissing, connecting, and selecting a possible turning point.

## User-facing behaviour
- Explain why input cannot be processed; do not fail silently.
- Show meaningful pipeline progress and actionable errors.
- Preserve work across refreshes and recoverable interruptions when persistence is implemented.
- Distinguish automatically generated content from user-created content.
- Clearly label user-drawn connections as guesses or hypotheses.
- Do not imply that a graph connection proves causation, coordination, endorsement, or wrongdoing.

## Scope discipline
Use the project requirements and implementation plan for feature scope. Do not add features, external services, analytics, or user accounts without a requirement or explicit approval.