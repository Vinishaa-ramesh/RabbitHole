# Rabbit Hole

An LLM-powered detective board that traces the trail of events leading up to a news incident.

## Project Structure

```
rabbit-hole/
├── backend/    FastAPI service — pipeline, LLM orchestration, PDF export
└── frontend/   React SPA — corkboard UI, SSE consumer, exports
```

## Prerequisites

- Python 3.11+
- Node.js 20+
- API keys for an LLM provider (e.g. OpenAI) and a web search service (e.g. Brave Search)

## Backend

```bash
cd backend
cp .env.example .env          # fill in LLM_API_KEY and SEARCH_API_KEY
pip install -e ".[dev]"
uvicorn app.main:app --reload --port 8000
```

Run tests:

```bash
cd backend
pytest
```

## Frontend

```bash
cd frontend
npm install
npm run dev                   # starts Vite dev server on http://localhost:5173
```

Run tests:

```bash
cd frontend
npx vitest --run
```

## Environment Variables

| Variable | Description |
|---|---|
| `LLM_API_KEY` | API key for the LLM provider (OpenAI-compatible) |
| `SEARCH_API_KEY` | API key for the web search service |

Both services run independently. The frontend proxies API calls to `http://localhost:8000` during development (configured in `vite.config.ts`).
