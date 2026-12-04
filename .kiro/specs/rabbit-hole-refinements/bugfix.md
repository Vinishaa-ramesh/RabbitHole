# Bugfix Requirements Document

## Introduction

This bugfix addresses eight reported issues in the existing Rabbit Hole app: the card search control does not produce selectable results, double-clicking a card opens the sidebar instead of only highlighting, the pipeline generates and analyses more cards than needed, fetching and LLM work is not sufficiently parallel or economical, pasted web articles carry advertising and boilerplate into processing, the loading screen uses the flashlight animation without sound feedback, cards can contain repeated content, and the investigation file is presented as a continuous dark page rather than a paper report. The corrections must preserve research integrity, source attribution, evidence separation, security, and existing investigation behaviour.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a user types a non-empty query into the card search field THEN the system does not display a selectable results dropdown, and selecting a result is impossible because the query state is not connected to the Board.

1.2 WHEN a user double-clicks a Card THEN the system opens the File Drawer through the preceding click events and also toggles spotlight, and there is no S+click gesture for highlighting one particular Card.

1.3 WHEN the Pipeline discovers many entities across the retrieved Sources THEN the system creates a Card for every merged entity without an importance limit, so the Board can exceed 35 Cards and include low-importance items.

1.4 WHEN multiple independent searches or LLM analyses are required THEN the system performs search requests sequentially and performs avoidable serial or repeated LLM work, increasing latency and token usage.

1.5 WHEN a user pastes article text copied from a web page with Ctrl+A THEN the system sends the raw clipboard text, including advertisements and boilerplate, directly into entity extraction and Card content without local cleaning.

1.6 WHEN the Pipeline is running on the Building Screen THEN the system shows the flashlight animation and plays no sound when Cards are found.

1.7 WHEN candidate Cards contain the same normalized entity or repeated text THEN the system can emit Cards with duplicate or repeated content because there is no content-level deduplication beyond merging identical normalized titles.

1.8 WHEN a user opens the Investigation File THEN the system shows a dark, continuously scrolling page instead of a report on paper with page turning.

### Expected Behavior (Correct)

2.1 WHEN a user types a non-empty query into the card search field THEN the system SHALL display a selectable dropdown of Cards whose title or body contains the query (case-insensitive) and that match the active type filter; WHEN the user selects a result by click or keyboard THEN the system SHALL centre the Board on that Card and apply the spotlight highlight to that Card and its related items; WHEN the query is empty or no Cards match THEN the system SHALL show no selectable results.

2.2 WHEN a user double-clicks a Card THEN the system SHALL toggle the spotlight highlight for that Card and its directly related Cards and SHALL NOT open the File Drawer; WHEN a user holds the S key and clicks a Card THEN the system SHALL toggle a single-Card highlight on that Card (visual emphasis on that Card only, without dimming other Cards) and SHALL NOT open the File Drawer.

2.3 WHEN the Pipeline produces candidate Cards THEN the system SHALL emit at most 35 Cards in total including the Story Card; WHEN at least 35 eligible source-supported candidates exist THEN the system SHALL emit exactly 35 Cards; WHEN fewer than 35 eligible source-supported candidates exist THEN the system SHALL emit only those supported candidates, with no padding, invented Cards, or fabricated evidence to reach the limit; the selection SHALL contain a deterministic mix of the available Card types so that it is not filled entirely with one type while other eligible types remain, retaining candidates in this order as far as possible: the Story Card, entities extracted from the submitted Story in extraction order, then remaining entities ranked by number of distinct supporting Sources (descending) and then discovery order; omitted Cards SHALL NOT be referenced by relationships, the Trail, or the Turning Point.

2.4 WHEN multiple independent search requests or LLM analyses are required THEN the system SHALL execute them concurrently with bounded concurrency, SHALL NOT issue duplicate requests or prompts for identical inputs, and SHALL limit prompt payloads to the fields and excerpts needed for the task, while preserving evidence validation and output semantics.

2.5 WHEN a user submits non-URL Story Text THEN the system SHALL first apply a deterministic local text filter that uses no LLM and no network request to remove common advertisement and boilerplate lines or blocks (including "Advertisement" markers, cookie/consent notices, subscription prompts, sharing/navigation lines, and excessive blank lines) before entity extraction and before creating the Story Source excerpt and Story Card; clean article text SHALL pass through unchanged; IF the filtered text is empty or shorter than 50 characters THEN the system SHALL show the existing minimum-length validation message and SHALL NOT start the Pipeline.

2.6 WHEN the Building Screen is shown while the Pipeline runs THEN the system SHALL render the bundled `search_video.mp4` video as the loading visual instead of the flashlight animation and SHALL play a short pop sound each time the found-card count increases; duplicate or replayed Card events SHALL NOT play additional sounds; IF audio is blocked or fails THEN the Pipeline and visual loading SHALL continue without error; WHILE Reduced_Motion_Preference is set the video SHALL NOT autoplay and a static loading visual SHALL be shown.

2.7 WHEN candidate Cards contain duplicate content THEN the system SHALL NOT emit two Cards with the same normalized title and SHALL NOT emit two Cards whose normalized body text is identical when that body is at least 40 characters long, where normalization case-folds text and collapses whitespace and punctuation; the lower-ranked duplicate SHALL be omitted without merging Source references between distinct entities, and distinct entities that merely share a Source SHALL both be retained.

2.8 WHEN a user opens the Investigation File THEN the system SHALL present it as a paginated report on a paper-styled surface with page-turning controls (previous/next and a page indicator) instead of a continuous dark scroll; all existing sections (Turning Point, Cards, Sources, My Notes) and their source attribution SHALL remain available across the pages; JSON and PDF exports SHALL still include the complete investigation regardless of the visible page.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN the search query is empty and no type filter is active THEN the system SHALL CONTINUE TO show the full Board with no Cards dimmed or filtered by search.

3.2 WHEN a user single-clicks a Card or String THEN the system SHALL CONTINUE TO open the File Drawer showing the associated Source URL, excerpt, and publication date; WHEN a user double-clicks empty canvas THEN the system SHALL CONTINUE TO create a free Sticky Note.

3.3 WHEN a user drags a Card, draws a User String, pins or dismisses a Ghost Card, uses undo/redo, or uses the timeline strip THEN the system SHALL CONTINUE TO perform the existing behaviour, including updating attached Strings, preserving the user-guess style, and restoring prior state.

3.4 WHEN the Pipeline emits a factual Card or String THEN the system SHALL CONTINUE TO require a valid Source with URL and excerpt, require a verbatim supporting quotation for relationships, preserve claim classifications and competing accounts, and avoid guilt or blame language.

3.5 WHEN the Pipeline completes THEN the system SHALL CONTINUE TO emit a PipelineResult containing cards, links, sources, trail, turning_point, and runner_ups, with all references resolving to retained Cards and Sources, and SSE event types and progress semantics SHALL remain unchanged.

3.6 WHEN Sources are retrieved THEN the system SHALL CONTINUE TO use only public URLs, skip blocked, paywalled, error, or empty pages, truncate excerpts to 500 characters, treat retrieved text as untrusted data, and report fetch failures rather than fabricating content.

3.7 WHEN a URL is submitted THEN the system SHALL CONTINUE TO use ArticleFetcher; WHEN clean non-URL text is submitted THEN the system SHALL CONTINUE TO bypass ArticleFetcher and preserve the text exactly when no boilerplate is present; empty and under-50-character submissions SHALL CONTINUE TO be rejected before the Pipeline starts.

3.8 WHEN the Pipeline runs THEN the system SHALL CONTINUE TO show honest step labels, the found-card count, pipeline messages, and an error message with a working Back action on failure, and SHALL NOT show Board content until the Pipeline completes.

3.9 WHEN Reduced_Motion_Preference is set THEN the system SHALL CONTINUE TO suppress decorative animation and keep status text readable; the new search-result and page-turning controls SHALL be keyboard operable with visible focus.

3.10 WHEN a user exports JSON or PDF or imports JSON THEN the system SHALL CONTINUE TO include all Cards, Strings, Sources, and notes with user-written notes labelled as not evidence, independent of any pagination or filtering.

3.11 WHEN the user navigates between screens or refreshes within the session THEN the system SHALL CONTINUE TO keep Board state in the browser session only, with no server-side Board persistence and no account requirement.

3.12 WHEN the same entity is found in multiple Sources THEN the system SHALL CONTINUE TO produce one Card that references every supporting Source; distinct entities SHALL NOT be merged solely because they appear in the same Source.
