# Observability Steering — Rabbit Hole

## Goals
Make failures diagnosable without exposing private investigation content, secrets, or personal data.

## Logging
- Use structured logs with consistent fields such as request ID, session ID, pipeline stage, and error category.
- Include useful error context while redacting credentials, tokens, and sensitive query parameters.
- Avoid logging full source text, full user submissions, or complete LLM prompts by default.

## Metrics
Where operational infrastructure supports them, track:
- Pipeline duration by stage.
- Source discovery, fetch success, and fetch failure counts.
- LLM/search request counts, latency, and error rates.
- Rate-limit events and resource-limit rejections.