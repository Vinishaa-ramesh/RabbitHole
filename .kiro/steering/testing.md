# Testing Guidelines

## General Rules
- Write tests for every new feature and bug fix.
- Test expected behaviour, edge cases, and failures.
- Keep tests independent and repeatable.
- Never delete or weaken tests just to make them pass.
- Use mocks for external APIs and services.

## Test Organization
- Backend: `tests/`
- Frontend: `src/__tests__/`
- End-to-end: `e2e/`

Follow existing project naming conventions.

## Backend Testing
Test:
- API endpoints and response validation.
- Data models and invalid inputs.
- Research pipeline stages.
- Error handling and timeouts.
- Source retrieval and export functionality.

## Frontend Testing
Test:
- Component rendering.
- Loading, empty, and error states.
- Zustand state updates.
- Card interactions and relationships.
- Undo/redo and session restoration.

## Research Integrity
- Every factual card must have a valid source.
- Every factual relationship must have supporting evidence.
- Keep facts, allegations, and hypotheses separate.
- Preserve conflicting sources.
- Do not confuse event dates with publication dates.
- Never fabricate evidence.

## Security Testing
Test malformed URLs, private IP access, unsafe redirects, oversized responses, prompt injection, and invalid payloads.

## Browser Testing
- Use Playwright MCP to test Rabbit Hole in a real browser.
- Verify evidence cards, investigation boards, relationships, timelines, undo/redo and exports.
- Check browser console errors and failed network requests.
- Verify changes after implementation.
- Never claim tests passed unless they were actually executed.
- Use Playwright only after all the current tasks are completely executed. Don't circle back multiple times.

## SSE and Data Integrity
- Test connection failures and reconnections.
- Prevent duplicate event processing.
- Prevent broken card, source, and link references.
- Verify export/import consistency.

## Before Completing a Task
1. Run relevant tests.
2. Run linting and type checks where applicable.
3. Fix discovered regressions.
4. Report passed, failed, and unrun tests honestly.

**Never claim a test passes unless it was actually executed.**