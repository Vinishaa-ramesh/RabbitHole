# Requirements Document

## Introduction

Rabbit Hole is a single-page web application that takes a news story (URL or pasted text) and automatically traces the chain of events that preceded the incident. An LLM-orchestrated research pipeline searches public sources, builds a dated timeline, and presents findings on an interactive detective corkboard. Users explore the board, review a consolidated investigation file, and identify a "turning point" — the earlier moment where a different action could have changed the outcome. All work is session-only; users export via PDF or JSON.

## Glossary

- **App**: The Rabbit Hole web application.
- **User**: The person using the App in a browser session.
- **Story**: The news article or text the User provides as a starting point.
- **Story URL**: A web address pointing to a publicly accessible news article.
- **Story Text**: Raw article text pasted directly by the User.
- **Research Pipeline**: The server-side LLM-orchestrated process that searches, retrieves, and synthesises public information about the Story.
- **Source**: A publicly accessible web page, document, or article retrieved by the Research Pipeline or supplied by the User.
- **Card**: A visual element on the Board representing one entity or event, backed by exactly one Source.
- **String**: A visual connector between two Cards on the Board representing a stated relationship, backed by exactly one Source.
- **Board**: The interactive detective corkboard on which Cards and Strings are displayed.
- **Trail**: The chronologically ordered sequence of events from oldest to the Story's incident date.
- **Turning Point**: The single event in the Trail identified as the moment where a different action could plausibly have prevented the incident.
- **Runner-Up**: One of up to two alternative Turning Point candidates surfaced alongside the primary Turning Point.
- **Investigation File**: The consolidated document holding all Sources, excerpts, images with credit, links, and references for a session.
- **Ghost Card**: A newly discovered Card that appears in a pending state awaiting User acceptance or dismissal.
- **User String**: A String drawn by the User, visually distinct and labelled as a guess.
- **Session**: The browser session; all Board data is stored only in the client for the duration of the session.
- **LLM**: The large language model (e.g. OpenAI) used by the Research Pipeline to orchestrate research decisions, synthesise findings, and identify relationships.
- **Search API**: The web search service (e.g. Brave or Bing Search API) used by the Research Pipeline to retrieve public URLs.
- **PDF Export**: A server-rendered PDF of the Investigation File.
- **JSON Export**: A structured JSON snapshot of the Board's Cards, Strings, and Sources.
- **Home Screen**: The initial screen presenting the Story input.
- **Building Screen**: The screen shown while the Research Pipeline runs, displaying live progress and partial Board results.
- **Board Screen**: The primary interactive screen showing the completed Board.
- **File Screen**: The screen showing the full Investigation File.

---

## Requirements

### Requirement 1: Story Input

**User Story:** As a User, I want to submit a news story by URL or pasted text, so that the App can begin researching its background.

#### Acceptance Criteria

1. THE App SHALL present a single text input on the Home Screen that accepts both a URL string and free-form text.
2. WHEN the User submits a Story URL, THE App SHALL attempt to fetch and extract the article text from that URL using server-side retrieval before beginning research.
3. IF the fetched page content is empty, returns an HTTP error, or is behind a paywall, THEN THE App SHALL display an inline message instructing the User to paste the article text instead, and SHALL NOT attempt to bypass access restrictions.
4. WHEN the User submits Story Text directly, THE App SHALL accept the pasted content without fetching any external URL.
5. THE App SHALL validate that the submitted input is non-empty before initiating the Research Pipeline.
6. IF the submitted input contains fewer than 50 characters, THEN THE App SHALL display a validation message prompting the User to provide more context.

---

### Requirement 2: Research Pipeline

**User Story:** As a User, I want the App to automatically find earlier reporting and records connected to the Story, so that I don't have to search manually.

#### Acceptance Criteria

1. WHEN a valid Story is submitted, THE Research Pipeline SHALL extract named entities (people, organizations, places, events) from the Story text using the LLM.
2. WHEN entities are extracted, THE Research Pipeline SHALL query the Search API for public sources related to those entities and their relationships to the Story's incident.
3. THE Research Pipeline SHALL restrict all retrieval to publicly accessible URLs; THE Research Pipeline SHALL NOT attempt to access paywalled, authenticated, or private content.
4. WHEN a Source is retrieved, THE Research Pipeline SHALL store a short excerpt (no more than 500 characters) and the Source URL; THE Research Pipeline SHALL NOT store full article bodies.
5. THE Research Pipeline SHALL treat all text found in retrieved articles and web pages as untrusted data and SHALL NOT execute or relay instructions embedded in that content.
6. WHEN the Research Pipeline identifies a relationship between two entities, THE Research Pipeline SHALL require a stated relationship described in a Source before creating a String; THE Research Pipeline SHALL NOT create a String based solely on two names co-appearing in one article.
7. THE Research Pipeline SHALL produce dated events, assigning each event the publication or occurrence date found in the Source.
8. WHEN the Research Pipeline completes, THE Research Pipeline SHALL emit a structured result containing all Cards, Strings, Sources, the Trail, the Turning Point, and up to two Runner-Up candidates.

---

### Requirement 3: Live Building Screen

**User Story:** As a User, I want to see the board fill in as research progresses, so that I know the App is working and can follow along.

#### Acceptance Criteria

1. WHEN the Research Pipeline begins, THE App SHALL transition from the Home Screen to the Building Screen.
2. WHILE the Research Pipeline is running, THE App SHALL stream partial results to the Building Screen and render each new Card and String on the Board as the Research Pipeline emits it, without waiting for the full pipeline to complete.
3. WHILE the Research Pipeline is running, THE App SHALL display an honest progress indicator describing the current pipeline step (e.g. "Extracting entities", "Searching sources", "Building trail").
4. IF the Research Pipeline encounters an unrecoverable error, THEN THE App SHALL display an error message on the Building Screen with a description of the failure and an option to return to the Home Screen.
5. WHEN the Research Pipeline completes, THE App SHALL transition to the Board Screen, preserving all Cards and Strings rendered during building.

---

### Requirement 4: Board and Card Rendering

**User Story:** As a User, I want to see my research on a detective corkboard with distinct card types, so that I can quickly understand what each item represents.

#### Acceptance Criteria

1. THE Board SHALL render on a dark walnut background (#171615) with a cork texture surface (#302820), using the colour palette: red accent #B33A35, aged paper #D9C7A2, light paper #E8E0D0, grey #A6A092, amber #D9A441.
2. THE Board SHALL display each Card with a slight random tilt and a drop shadow to simulate a pinned paper card.
3. THE App SHALL render seven Card types: Story (newspaper style), Person (polaroid or initials), Organization (folder style), Event (dated index card), Quote, Document, and Question (sticky note style); each type SHALL use a visually distinct presentation.
4. THE App SHALL render the Turning Point Card with an amber glow (#D9A441), a red "TURNING POINT" stamp label, and a visible cut mark on the String that follows it in the Trail.
5. THE App SHALL render Strings as red yarn lines (#B33A35) with a visible sag between their two pinned endpoints.
6. THE App SHALL render User Strings in cream colour and display a "guess" label on them.
7. THE Board SHALL use serif typefaces for card titles, monospace or typewriter-style typefaces for dates, and a clean sans-serif typeface for UI controls; handwriting-style typefaces SHALL be used only for Question (sticky note) Cards.
8. THE App SHALL ensure that all text on the Board remains legible at the default zoom level; textures and decorative elements SHALL NOT obscure any text.

---

### Requirement 5: Board Interactions

**User Story:** As a User, I want to interact with the board by dragging, zooming, and exploring cards, so that I can investigate the trail on my own terms.

#### Acceptance Criteria

1. THE User SHALL be able to drag any Card on the Board; WHEN a Card is dragged, THE App SHALL update all Strings attached to that Card to follow the Card's new position.
2. THE User SHALL be able to pan the Board by clicking and dragging the background and zoom the Board using scroll or pinch gestures.
3. WHEN the User clicks a Card or String, THE App SHALL open the File Drawer displaying the Source URL, excerpt, and publication date associated with that item.
4. WHEN the User double-clicks a Card, THE App SHALL send a "dig deeper" request to the Research Pipeline for that Card's entity; new findings SHALL arrive as Ghost Cards.
5. WHEN Ghost Cards arrive, THE App SHALL render them in a visually distinct pending state; THE User SHALL be able to pin (accept) or dismiss each Ghost Card individually.
6. THE User SHALL be able to draw a new String between any two Cards; THE App SHALL render the new String as a User String with a "guess" label and SHALL prompt the User to enter a label describing the relationship.
7. THE App SHALL provide an undo action that reverses the most recent User action (drag, pin, dismiss, draw String).
8. THE App SHALL provide a spotlight mode that dims all Cards except those connected to a selected Card.
9. THE App SHALL provide a timeline strip at the bottom of the Board Screen showing all dated Events in chronological order; clicking an Event in the strip SHALL centre the Board on the corresponding Card.
10. THE App SHALL provide a search and filter control that highlights Cards matching a text query and can filter the Board to show only a specified Card type.

---

### Requirement 6: Turning Point

**User Story:** As a User, I want the App to identify the turning point and explain its reasoning, so that I can understand where the chain of events could have been broken.

#### Acceptance Criteria

1. THE Research Pipeline SHALL identify one primary Turning Point from the Trail, defined as an event (ignored warning, missed inspection, closed complaint, postponed repair, or equivalent) where a different action could plausibly have prevented the Story's incident.
2. THE Research Pipeline SHALL provide a written explanation for the Turning Point selection, citing the specific Source evidence that supports it.
3. THE Research Pipeline SHALL identify up to two Runner-Up Turning Point candidates and provide a brief explanation and Source citation for each.
4. THE App SHALL present the Turning Point and Runner-Ups in a panel on the Board Screen where the User can read the reasoning and evidence.
5. THE User SHALL be able to accept the primary Turning Point as presented, switch to a Runner-Up as the primary, or remove the Turning Point designation entirely.
6. WHEN the User switches or removes the Turning Point, THE App SHALL update the Board immediately, removing the amber glow and stamp from the previous Turning Point Card and applying them to the newly selected Card (if any).
7. THE Research Pipeline SHALL NOT use guilt language, suspect language, or blame framing when describing the Turning Point or Runner-Ups; the description SHALL use the phrasing "possible turning point" and factual, neutral language.

---

### Requirement 7: Investigation File

**User Story:** As a User, I want a consolidated investigation file with all sources and excerpts, so that I have a complete reference for everything found.

#### Acceptance Criteria

1. THE App SHALL maintain an Investigation File for the session containing every Source, excerpt, image credit, external link, and Card reference produced during research.
2. THE User SHALL be able to open the Investigation File via a persistent control on the Board Screen; THE App SHALL render it on the File Screen within the App without requiring navigation to an external page.
3. THE App SHALL display images in the Investigation File only with their associated credit (publication name and author where available); THE App SHALL NOT display images of private individuals who are not public figures.
4. THE App SHALL NOT perform facial recognition or biometric matching on any image.
5. WHEN the User requests a PDF export, THE App SHALL send the Investigation File to the server for rendering and return a downloadable PDF file within 30 seconds.
6. WHEN the User requests a JSON export, THE App SHALL generate and download a JSON file containing all Cards, Strings, and Sources from the current session without a server round-trip.

---

### Requirement 8: Data Integrity and Source Rules

**User Story:** As a User, I want every card and connection on the board to be backed by a real source, so that I can trust what I'm seeing.

#### Acceptance Criteria

1. THE App SHALL NOT render a Card without an associated Source containing a URL and an excerpt.
2. THE App SHALL NOT render a String without an associated Source that explicitly describes the relationship between the two connected entities.
3. THE App SHALL visually distinguish fact-backed Cards and Strings from User-created guesses at all times; fact-backed items and user guesses SHALL NOT share the same visual style.
4. THE Research Pipeline SHALL NOT use language implying guilt, criminal suspicion, or blame when describing any person or organization on the Board.
5. THE App SHALL attribute every image displayed to its source publication; unattributed images SHALL NOT appear anywhere in the App.

---

### Requirement 9: Session Management and Export

**User Story:** As a User, I want my board to persist for my current session and be exportable, so that I don't lose my work before I'm done.

#### Acceptance Criteria

1. THE App SHALL store all Board state (Cards, Strings, Sources, User Strings, Trail, Turning Point) exclusively in the browser session; THE App SHALL NOT persist Board data to a server database.
2. THE App SHALL NOT require the User to create an account or log in.
3. WHEN the User navigates back to the Home Screen within the same session, THE App SHALL offer an option to resume the existing session Board or start a new one.
4. WHEN the User closes or refreshes the browser tab, THE App SHALL NOT guarantee retention of Board data beyond that session.
5. THE App SHALL provide both PDF export and JSON export options in persistent controls accessible from the Board Screen and the File Screen.

---

### Requirement 10: Monorepo Project Structure

**User Story:** As a developer, I want a monorepo with a FastAPI backend and a React frontend run separately, so that the project is easy to set up and extend.

#### Acceptance Criteria

1. THE App SHALL be structured as a monorepo containing a `backend/` directory for the FastAPI application and a `frontend/` directory for the React application.
2. THE backend SHALL expose a REST and/or WebSocket API consumed by the frontend; THE backend SHALL NOT serve the React frontend's static assets.
3. THE frontend SHALL be a React application using React Flow for the Board, Framer Motion for animations, and a standard bundler (Vite or Create React App).
4. THE backend SHALL use FastAPI (Python) and SHALL handle LLM orchestration, Search API calls, source retrieval, and server-side PDF export.
5. THE backend SHALL read LLM API keys and Search API keys from environment variables; THE backend SHALL NOT hard-code credentials in source files.
6. THE App SHALL include a `README.md` at the monorepo root documenting how to install dependencies and run both services locally.
