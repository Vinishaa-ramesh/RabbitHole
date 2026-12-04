# Requirements Document

## Introduction

This feature redesigns the Rabbit Hole investigation board as a cork board in a dark wooden frame, lit by a visibly flickering overhead light in an otherwise darker room. Cards are paper items (clippings, written notes, or printed text, chosen by context) fixed with realistic, decorative push pins and showing real images of the people, places, and organisations they name, with placeholders as a fallback. The board adds textured relationship-category threads and user-written sticky notes. The home screen shows the story input over a bundled background image, with no entry animation.

While the research pipeline runs, the building screen is completely dark and blank except for an accessible status area. A flashlight beam that appears to be pointed by the user at random places on the screen reveals decorative clues at those spots. When the pipeline has delivered all data, the lights switch on and the board is shown.

Cards are laid out with the original story card in the centre, people and organisations on a slightly uneven circular ring around it, and all other card types on an outer ring where limited, bounded overlap is allowed. Cards are derived from the submitted story and from the other sources that the pipeline discovers and retrieves, and each card cites a valid source. The pipeline's image resolver confirms an entity against the public Wikipedia reference source and accepts only an unambiguous match.

This change set also removes the decorative street-map backdrop and the user-placed location markers (the "Place on map" action) completely. Decorative push pins on cards remain, and the existing action of pinning ghost cards is a separate feature that remains unchanged.

The redesign is visual and organisational, plus the pipeline corrections in Requirements 14 and 15. It must not alter the evidentiary meaning of any card or thread. Card images, thread textures, the Home_Screen background image, the flashlight animation, and the ring placement of cards are illustrative only and never count as evidence. Colour means relationship type only. User-written content stays visibly separate from sourced content in the board, the investigation file screen, the JSON export, and the PDF export. Existing designs not named here remain unchanged.

## Glossary

- **Board**: The interactive investigation canvas that displays cards, threads, pins, and notes.
- **Board_Theme**: The visual treatment of the Board: cork surface, dark wooden frame, paper cards, push pins, Ambient_Dark_Layer, Overhead_Light, and haunted crime-movie palette.
- **Card**: A board item of type story, person, organization, event, quote, document, or question.
- **Thread**: A rendered line between two Cards representing one StringLink.
- **StringLink**: A relationship record between two Cards. A sourced StringLink has `is_user_guess` equal to false. A user-guess StringLink has `is_user_guess` equal to true.
- **Sourced_Thread**: A Thread for a sourced StringLink.
- **Guess_Thread**: A Thread for a user-guess StringLink.
- **Relationship_Category**: An optional enum field on StringLink with the values organisational, financial, communication, location, family, and other.
- **Neutral_Colour**: The single thread colour used when a StringLink has no Relationship_Category.
- **Colour_Legend**: A Board element that lists each Relationship_Category with its thread colour.
- **Removed_Map_Feature**: The former decorative street-map backdrop (Map_Backdrop), the user-placed location markers (Location_Marker), the "Place on map" action, the map caption, the map assets, and every store, persistence, import, export, and PDF handling of those items.
- **Sticky_Note**: A user-written note on the Board, either free-standing or attached to one Card.
- **Attached_Note**: A Sticky_Note linked to one specific Card.
- **Free_Note**: A Sticky_Note not linked to any Card.
- **Placeholder_Image**: A static bundled portrait, silhouette, logo, or generic picture asset shown on a Card when no Card_Image is available.
- **Push_Pin**: The decorative rendered pin that fixes a Card to the Board. A Push_Pin is not interactive.
- **Ghost_Card_Pinning**: The existing user action that pins a ghost Card, which keeps its current behaviour.
- **Session_Store**: The Zustand store that holds session state, history for undo and redo, and persisted session data.
- **File_Screen**: The investigation file screen of the frontend.
- **My_Notes_Section**: The section of the File_Screen, the JSON_Export, and the PDF_Export that lists Sticky_Notes.
- **JSON_Export**: The investigation file exported as JSON.
- **PDF_Export**: The investigation file exported as PDF.
- **Pipeline**: The backend research pipeline that produces Cards, StringLinks, and Sources. Its stages include SourceDiscoverer, SourceRetriever, EntityExtractor, the card builder, and ImageResolver.
- **Backend**: The Python service that defines the Pydantic models and runs the Pipeline.
- **Submitted_Story**: The story URL or story text that the user supplies on the Home_Screen.
- **Discovered_Source**: A Source that the Pipeline found by discovery (not the Submitted_Story itself) and that SourceRetriever retrieved with non-empty text.
- **Source_Text**: The text that SourceRetriever retrieved for one Source.
- **Card_Source_Diagnosis**: A written record, kept with the change, of every cause found in the Pipeline that limits Cards to the Submitted_Story, with the fix applied for each cause.
- **Auto_Layout**: The function that assigns initial Card positions in the ring arrangement defined by Requirement 2.
- **Centre_Card**: The story Card that was created from the Submitted_Story. If more than one story Card exists, the first story Card in input order is the Centre_Card.
- **Inner_Ring**: The slightly uneven circular arrangement of person and organization Cards around the Centre_Card.
- **Outer_Ring**: The arrangement farther from the Centre_Card than the Inner_Ring that holds every Card that is not the Centre_Card, a person Card, or an organization Card.
- **Layout_Jitter**: A deterministic offset of a Card's ring position, derived only from the Card identifier, that makes a ring slightly uneven.
- **Readable_Region**: The bounding box of a Card's rendered title and body text.
- **Overlap_Limit**: The bound on Card overlap defined in Requirement 2, criteria 6 to 8.
- **Drag_Session**: The interval from the start of a Card drag until the drag stops.
- **Reduced_Motion_Preference**: The user's operating-system setting that requests reduced motion.
- **Paper_Style**: The visual form of a Card's paper: clipping (newspaper-style cutting), written_note (handwritten-style note on ruled or aged paper), or printed_text (typed or printed sheet).
- **Ambient_Dark_Layer**: A steady-state darkening layer applied over the cork surface, the wooden frame, and the Board background, so that changes in Overhead_Light intensity are perceptible.
- **Overhead_Light**: A lamp-light effect at the top of the screen that lights the Board from above and can flicker.
- **Light_Pool**: The region of the cork surface lit by the Overhead_Light.
- **Card_Image**: A real photograph or logo that depicts the person, place, or organisation named on a Card, resolved by the Pipeline and served by the Backend.
- **Image_Credit**: The recorded image URL, source page URL, credit text, licence when available, and retrieval time of a Card_Image.
- **Reference_Image_Source**: The public Wikipedia and Wikimedia Commons interfaces, which require no user account.
- **Candidate_Page**: A Reference_Image_Source page returned by the Wikipedia search or opensearch interface for an entity name.
- **Normalised_Title**: A page title or entity name after case-folding, removal of diacritics and punctuation, and collapsing of whitespace.
- **Confirmed_Match**: The one Candidate_Page that satisfies every acceptance condition of Requirement 15, criterion 2.
- **Thread_Texture**: A twisted-fibre thread appearance applied to a Thread from a static bundled asset.
- **Home_Screen**: The screen where the user enters a story URL or story text.
- **Home_Background**: The bundled image `rabbit-hole/frontend/assets/input-background.png` shown as the page background of the Home_Screen.
- **Input_Panel**: The readable panel on the Home_Screen that holds the story input, its label, error messages, and submit button over the Home_Background.
- **Building_Screen**: The screen shown while the Pipeline runs.
- **Dark_Screen**: The completely dark, blank rendering of the Building_Screen display area in which no Card, Thread, Sticky_Note, Board_Theme surface, or Overhead_Light is visible.
- **Status_Layer**: The Building_Screen layer that holds the progress label, the card count, the error message, and the back button, and that stays readable while the Dark_Screen is shown.
- **Flashlight_Animation**: The Building_Screen animation of a flashlight beam that moves between random places on the screen as if the user were pointing the flashlight there.
- **Flashlight_Beam**: The circular lit area of the Flashlight_Animation. Only Decorative_Clues inside the Flashlight_Beam are visible.
- **Lights_On_Transition**: The change from the Dark_Screen to the visible Board, with the Overhead_Light on, when the Pipeline has delivered all data.
- **Decorative_Clue**: A footprint, date, or similar clue mark revealed by the Flashlight_Beam that carries no research meaning.

## Requirements

### Requirement 1: Cork board theme

**User Story:** As an investigator, I want the board to look like a cork board in a dark wooden frame with clippings, notes, and printed text under a visibly flickering light, so that the investigation feels like a detective's wall.

#### Acceptance Criteria

1. THE Board SHALL render a cork-textured surface inside a dark wooden frame using only static bundled assets or CSS.
2. THE Board SHALL render each Card as a paper item with a Push_Pin, using the Paper_Style assigned by criterion 3.
3. THE Board SHALL assign the Paper_Style by Card type: clipping for story, event, and quote Cards; written_note for question Cards; and printed_text for person, organization, and document Cards.
4. THE Board SHALL render the written_note Paper_Style with a shape, colour, and typeface treatment that differ from a Sticky_Note, and SHALL keep the Card's type label and source indicator visible on it.
5. THE Board_Theme SHALL use a dark, low-key palette with a haunted crime-movie mood.
6. THE Board_Theme SHALL render an Overhead_Light at the top of the Board screen, and on the Building_Screen once the Lights_On_Transition has completed, that lights the Board from above.
7. THE Overhead_Light SHALL flicker slightly at irregular intervals, with each slight flicker lasting no more than 300 milliseconds and changing the rendered luminance of the Light_Pool by at least 8 percent and no more than 20 percent of its steady value.
8. THE Overhead_Light SHALL flicker to dark only occasionally, on average no more than once every 15 seconds, with each dark flicker lasting no more than 400 milliseconds, reducing the rendered luminance of the Light_Pool by at least 35 percent of its steady value, and occurring no more than 3 times in any one second.
9. WHILE the Overhead_Light flickers, THE Board_Theme SHALL keep every Card's text at a contrast ratio of at least 3:1 against the Card's paper background, measured on rendered colours at the strongest dim, and SHALL keep all Cards and controls visible.
10. THE Board_Theme SHALL keep each Card's title, body, type label, and source indicator at a text contrast ratio of at least 4.5:1 against the paper background, measured on rendered colours, when the Overhead_Light is at steady intensity.
11. THE Board SHALL render each Card type with its existing type label and existing data fields.
12. WHEN the Reduced_Motion_Preference is set, THE Board SHALL disable decorative animations and THE Overhead_Light SHALL render at steady intensity without flicker.
13. THE Board_Theme SHALL leave the layout and visual design of the File_Screen unchanged except for the My_Notes_Section and SHALL change the Home_Screen and the Building_Screen only as specified in Requirements 12 and 13.
14. THE Board_Theme SHALL render the Ambient_Dark_Layer so that the rendered luminance of the Light_Pool at steady intensity is at least 1.5 times the rendered luminance of the cork surface outside the Light_Pool.
15. THE Board_Theme SHALL apply the Ambient_Dark_Layer beneath the Cards' text and paper, so that the Ambient_Dark_Layer does not lower the contrast ratios required by criteria 9 and 10.
16. WHEN the Reduced_Motion_Preference is set, THE Board_Theme SHALL keep the Ambient_Dark_Layer at its steady-state darkness.

### Requirement 2: Circular card layout

**User Story:** As an investigator, I want the original story in the centre with people and organisations ringed around it and other cards further out, so that I can see the shape of the investigation at a glance without cards hiding each other's text.

#### Acceptance Criteria

1. WHEN the Pipeline adds a Card without a stored position, THE Auto_Layout SHALL assign the Card a position by Card type: the Centre_Card at the centre of the layout, each person and organization Card on the Inner_Ring, and every other Card on the Outer_Ring.
2. THE Auto_Layout SHALL place Inner_Ring Cards in a circular arrangement around the Centre_Card and SHALL apply Layout_Jitter that varies each Card's radius by no more than 12 percent and each Card's angle by no more than 25 percent of the angular spacing between adjacent ring slots.
3. THE Auto_Layout SHALL derive Layout_Jitter only from the Card identifier, so that the same Card identifier always receives the same Layout_Jitter.
4. THE Auto_Layout SHALL keep a minimum gap of 24 pixels between the bounding boxes of the Centre_Card and every Inner_Ring Card, and between the bounding boxes of any two Inner_Ring Cards.
5. THE Auto_Layout SHALL place every Outer_Ring Card so that its bounding box does not overlap the bounding box of the Centre_Card or of any Inner_Ring Card.
6. WHERE two Outer_Ring Cards overlap, THE Auto_Layout SHALL keep the overlapping area at no more than 15 percent of the bounding box area of the smaller of the two Cards.
7. THE Auto_Layout SHALL keep every Readable_Region of an Outer_Ring Card free of overlap with any other Card's bounding box.
8. THE Auto_Layout SHALL allow each Outer_Ring Card to overlap no more than 2 other Cards.
9. WHERE a Card has a stored position from a previous drag, a restored session, or an imported file, THE Auto_Layout SHALL keep that stored position unchanged.
10. WHEN the Auto_Layout assigns a position to a later Card, THE Auto_Layout SHALL keep the positions already assigned to earlier Cards unchanged.
11. WHEN the Inner_Ring has no free slot that satisfies criterion 4, THE Auto_Layout SHALL start a further concentric ring for person and organization Cards beyond the existing Inner_Ring slots.
12. IF no Centre_Card exists, THEN THE Auto_Layout SHALL place the ring arrangement around the centre point of the layout area.
13. THE Board SHALL limit Card rotation to a maximum of 3 degrees in either direction.
14. THE Auto_Layout SHALL produce the same positions for the same ordered input of Cards.
15. THE Board SHALL present ring placement and proximity of Cards as layout only, and SHALL create no StringLink from placement.

### Requirement 3: Placeholder images

**User Story:** As an investigator, I want each card to show a real image of the person, place, or organisation it names, with a clearly labelled placeholder when no verified image exists, so that the board feels like a real evidence wall without showing a wrong or unrelated picture.

#### Acceptance Criteria

1. WHERE a Card type supports an image, THE Pipeline SHALL attempt to resolve one Card_Image that depicts the entity named on the Card: a photograph for a person, a photograph for a place, and a logo for an organization.
2. THE Pipeline SHALL resolve a Card_Image only from a source page already retrieved by the Pipeline or from the Reference_Image_Source.
3. THE Pipeline SHALL assign a Card_Image only when the entity name matches exactly one subject, as defined by Requirement 15, criterion 2.
4. IF the entity name matches more than one subject or the match cannot be confirmed, THEN THE Pipeline SHALL assign no Card_Image and THE Board SHALL display a Placeholder_Image.
5. WHERE a Card is a person Card, THE Pipeline SHALL assign a photograph only when the Reference_Image_Source holds an entry for that person, and otherwise THE Board SHALL display a silhouette Placeholder_Image; place and organization Cards SHALL follow criteria 3 and 4 only.
6. THE Pipeline SHALL record an Image_Credit for each Card_Image.
7. THE Pipeline SHALL reject an image URL that is not HTTPS, resolves to a private, loopback, or link-local address, follows an unsafe redirect, returns a non-image content type, or exceeds 5 megabytes.
8. IF image retrieval fails or an image URL is rejected, THEN THE Pipeline SHALL assign no Card_Image and log the event with the request identifier, session identifier, pipeline stage, and error category, with credentials and query parameters redacted.
9. THE Backend SHALL serve each validated Card_Image to the frontend from the Backend's own origin, so that the Board contacts no third-party image host.
10. THE Board SHALL send no network request to search for or generate an image, and SHALL request only Card_Images served by the Backend and Placeholder_Images bundled with the frontend.
11. THE Board SHALL label each Card_Image with alternative text that names the depicted entity and states that the image is illustrative.
12. THE Board SHALL label each Placeholder_Image with alternative text that identifies the image as a placeholder.
13. THE Board SHALL show the Image_Credit and source page link for a Card_Image on the Card's file view.
14. IF an image fails to load, THEN THE Board SHALL render the Card without the image and keep the Card's text visible.
15. THE JSON_Export SHALL include the Image_Credit of each Card_Image, and WHEN a JSON_Export is imported, THE Session_Store SHALL restore each Image_Credit unchanged.

### Requirement 4: Push pins and clippings

**User Story:** As an investigator, I want realistic decorative push pins and paper clippings, so that cards look physically attached to the board.

#### Acceptance Criteria

1. THE Push_Pin SHALL render with a shaded head and a cast shadow on the Card.
2. WHEN a Card is in a Drag_Session, THE Board SHALL keep the Push_Pin visually attached to the Card.
3. WHERE a Card is a user-pinned ghost Card, THE Board SHALL render the Card with the same Push_Pin as other pinned Cards.
4. WHERE a Card is an unpinned ghost Card, THE Board SHALL render the Card without a Push_Pin and with its existing ghost styling.
5. WHERE a Card is the possible turning point, THE Board SHALL retain the existing "possible turning point" indicator and wording.
6. THE Board SHALL render each Push_Pin as non-interactive, so that the Push_Pin does not receive pointer events, keyboard focus, or a button role.
7. THE Board SHALL provide no user action that places, moves, or removes a Push_Pin on the Board surface.
8. THE Board SHALL keep Ghost_Card_Pinning unchanged in behaviour and in the undo history it records.

### Requirement 5: Smooth dragging

**User Story:** As an investigator, I want smooth card dragging, so that moving cards feels responsive.

#### Acceptance Criteria

1. WHILE a Card is in a Drag_Session, THE Board SHALL keep the Card position in local component state.
2. WHILE a Card is in a Drag_Session, THE Board SHALL send no position update to the Session_Store.
3. WHEN a Drag_Session stops, THE Board SHALL commit the final Card position to the Session_Store in one action.
4. WHEN a Drag_Session stops, THE Session_Store SHALL add exactly one entry to the undo history for that drag.
5. WHILE a Card is in a Drag_Session, THE Board SHALL update the connected Threads to follow the Card position.
6. IF a Drag_Session is cancelled, THEN THE Board SHALL restore the Card to its position from before the Drag_Session and add no undo history entry.
7. WHILE a Card is in a Drag_Session, THE Board SHALL re-render only the dragged Card and its connected Threads.

### Requirement 6: Relationship category thread colours

**User Story:** As an investigator, I want threads that look like real thread and whose colours show relationship type, so that I can scan the kinds of relationships on the board.

#### Acceptance Criteria

1. THE Backend SHALL define Relationship_Category as an enum with the values organisational, financial, communication, location, family, and other.
2. THE Backend SHALL define the StringLink `category` field as optional with a default of null.
3. THE frontend StringLink type SHALL include an optional `category` field using the same six values.
4. WHEN the Pipeline creates a sourced StringLink, THE Pipeline SHALL set the `category` field to one Relationship_Category value.
5. IF the Pipeline cannot determine a Relationship_Category for a sourced StringLink, THEN THE Pipeline SHALL set the `category` field to other.
6. IF the Pipeline output contains a `category` value outside the six defined values, THEN THE Backend SHALL set the `category` field to other and log the event with the error category "invalid_category".
7. WHEN the user draws a Guess_Thread, THE Board SHALL prompt the user to choose a Relationship_Category from the six values.
8. WHEN the user confirms a Guess_Thread without choosing a Relationship_Category, THE Session_Store SHALL create the StringLink with `category` set to null.
9. WHEN a StringLink has a `category` value, THE Board SHALL render the Thread in the colour assigned to that Relationship_Category.
10. IF a StringLink has no `category` value, THEN THE Board SHALL render the Thread in the Neutral_Colour.
11. WHEN a session saved before this feature is loaded, THE Session_Store SHALL load every StringLink without a `category` value and render each Thread in the Neutral_Colour.
12. THE Board SHALL assign each of the six Relationship_Category values and the Neutral_Colour a distinct colour.
13. THE Board SHALL show each Relationship_Category name as text in the Colour_Legend and in the Thread's accessible label, so that colour is not the only indicator.
14. THE Colour_Legend SHALL state that colour indicates relationship type only and does not imply causation, coordination, or wrongdoing.
15. THE Board SHALL render a Guess_Thread with a line style, a "guess" label, and a visual treatment that differ from every Sourced_Thread, regardless of Relationship_Category colour.
16. THE Colour_Legend SHALL include an entry for the Guess_Thread style labelled as the user's guess.
17. THE JSON_Export SHALL include the `category` value of each StringLink.
18. WHEN a JSON_Export is imported, THE Session_Store SHALL restore each StringLink's `category` value unchanged.
19. THE Board SHALL render each Thread with a Thread_Texture of twisted fibres, using a static asset bundled with the frontend, tinted to the Thread's colour.
20. THE Board SHALL keep every Relationship_Category colour and the Neutral_Colour distinguishable from one another when the Thread_Texture is applied.
21. THE Board SHALL render a Guess_Thread with a Thread_Texture and line style that differ from every Sourced_Thread.
22. THE Board SHALL send no network request for a Thread_Texture.
23. IF a Thread_Texture asset fails to load, THEN THE Board SHALL render the Thread as a solid line in its colour and SHALL keep a Guess_Thread's distinct line style and "guess" label.

### Requirement 7: Removal of the map and user-placed pins

**User Story:** As an investigator, I want the board to have no street-map backdrop and no user-placed location pins, so that the board shows only cards, threads, and notes.

#### Acceptance Criteria

1. THE Board SHALL render no Removed_Map_Feature element, including no map backdrop, no location marker, and no map caption.
2. THE Board SHALL provide no "Place on map" action and no other control that places a location marker.
3. THE frontend SHALL contain no map backdrop component, no location marker node type, no map asset, and no map asset generation step.
4. THE Session_Store SHALL hold no location marker state, no location marker action, and no location marker entry in an undo or redo history snapshot.
5. WHEN a session saved before this change that contains location marker data is loaded, THE Session_Store SHALL discard the location marker data, load every other part of the session unchanged, and raise no error.
6. THE JSON_Export SHALL contain no location marker collection.
7. WHEN a JSON_Export that contains a location marker collection is imported, THE Session_Store SHALL ignore the location marker collection, import every other part of the file unchanged, and raise no error.
8. THE PDF_Export SHALL contain no map image, no location marker, and no location marker section.
9. THE File_Screen SHALL display no location marker and no location marker section.
10. THE Board SHALL send no network request for map data.
11. THE Board SHALL keep Ghost_Card_Pinning, Sticky_Notes, Threads, and the decorative Push_Pins of Requirement 4 unchanged by the removal.

### Requirement 8: Sticky notes

**User Story:** As an investigator, I want to add sticky notes in several ways, so that I can record my own thoughts while I work.

#### Acceptance Criteria

1. WHEN the user activates the "Add note" toolbar button, THE Board SHALL create a Free_Note at a free position inside the visible Board area.
2. WHEN the user double-clicks empty Board space, THE Board SHALL create a Free_Note at the clicked position.
3. WHEN the user double-clicks a Card, THE Board SHALL not create a Free_Note.
4. WHEN the user activates the "Add note" control on a Card, THE Board SHALL create an Attached_Note linked to that Card.
5. WHEN a Sticky_Note is created, THE Session_Store SHALL add the note through a Session_Store action as one undoable action.
6. WHEN the user edits Sticky_Note text, THE Session_Store SHALL update the note through a Session_Store action as one undoable action per committed edit.
7. WHEN the user deletes a Sticky_Note, THE Session_Store SHALL remove the note through a Session_Store action as one undoable action.
8. WHEN the user performs undo or redo, THE Session_Store SHALL restore the Sticky_Note set recorded in the history entry.
9. THE Session_Store SHALL persist Sticky_Notes with the session and restore them after a page refresh.
10. THE Session_Store SHALL give each Sticky_Note a unique identifier, text, position, creation time, optional Card identifier, and a user-written marker.
11. WHEN the user drags a Sticky_Note, THE Board SHALL keep the note position local during the Drag_Session and commit the final position to the Session_Store on drag stop.
12. WHILE an Attached_Note's Card is moved, THE Board SHALL display the Attached_Note offset from the Card by its stored offset.
13. WHEN a Card with Attached_Notes is removed from the Board, THE Session_Store SHALL convert each Attached_Note to a Free_Note at its last displayed position as part of the same undoable action as the Card removal.
14. IF the user submits a Sticky_Note with empty or whitespace-only text, THEN THE Session_Store SHALL discard the new note and keep the Sticky_Note set unchanged.
15. IF Sticky_Note text exceeds 2000 characters, THEN THE Board SHALL reject the additional characters and display the remaining character limit.
16. THE Board SHALL render Sticky_Note text as plain text with no interpretation of markup or scripts.
17. THE Board SHALL label each Sticky_Note as user-written.
18. THE Board SHALL render Sticky_Notes with a visual style distinct from Cards, so that a Sticky_Note is not mistaken for sourced content.
19. THE Board SHALL allow keyboard users to create, edit, move, and delete a Sticky_Note.

### Requirement 9: Notes in file and exports

**User Story:** As an investigator, I want my notes included in the investigation file and exports, so that my written reasoning is auditable and separate from sourced content.

#### Acceptance Criteria

1. THE File_Screen SHALL display a "My notes" section that lists every Sticky_Note.
2. THE File_Screen SHALL label the My_Notes_Section as user-written and separate from sourced content.
3. THE File_Screen SHALL display, for each Attached_Note, the title of the Card to which the note is attached.
4. WHEN the session contains no Sticky_Notes, THE File_Screen SHALL display an empty-state message in the My_Notes_Section.
5. THE JSON_Export SHALL include Sticky_Notes in a separate top-level `notes` collection labelled user-written.
6. THE JSON_Export SHALL exclude Sticky_Note content from the Cards, StringLinks, and Sources collections.
7. THE PDF_Export SHALL include a "My notes" section labelled user-written, placed after the sourced sections.
8. WHEN a JSON_Export is imported, THE Session_Store SHALL restore each Sticky_Note with its text, position, creation time, and Card association unchanged.
9. IF an imported Sticky_Note references a Card identifier that does not exist, THEN THE Session_Store SHALL import the note as a Free_Note and THE Board SHALL display an inline notice at import time that lists each converted note.
10. WHEN a JSON_Export without a `notes` collection is imported, THE Session_Store SHALL import the session with no Sticky_Notes.
11. THE PDF_Export SHALL render Sticky_Note text as plain text.

### Requirement 10: Research integrity preservation

**User Story:** As an investigator, I want the redesign to preserve research integrity, so that the new visuals never imply more than the evidence supports.

#### Acceptance Criteria

1. THE Board SHALL render user-created content (Guess_Threads and Sticky_Notes) with a visible user-created label, separate from sourced content.
2. THE Board SHALL not alter any Card's claim classification, source reference, or event date through the Board_Theme or the Auto_Layout.
3. THE Board SHALL keep the source indicator and source access on each factual Card.
4. THE Board SHALL not display a Relationship_Category for a Guess_Thread as a sourced relationship.
5. THE Backend SHALL assign a Relationship_Category to a sourced StringLink only when the StringLink already has a supporting source.
6. THE Backend SHALL leave the supporting source, label, and evidence of each StringLink unchanged when assigning a Relationship_Category.
7. THE Colour_Legend SHALL not describe any colour with the words cause, guilt, culprit, or wrongdoing except in the disclaimer sentence required by Requirement 6.
8. THE Board SHALL not present a Card_Image as evidence of the claim on its Card, and SHALL keep its Image_Credit and source page link accessible.
9. THE Board SHALL not present the Paper_Style, Ambient_Dark_Layer, Overhead_Light, Home_Background, Flashlight_Animation, or ring placement as sourced content or as a statement about the evidence.
10. THE Building_Screen SHALL not present a Decorative_Clue as a finding, event date, or sourced content.
11. THE Pipeline SHALL keep claim classifications fact, allegation, hypothesis, unknown, and disputed separate on every Card derived from a Discovered_Source, and SHALL not merge them into an unqualified statement.

### Requirement 11: Testing and observability

**User Story:** As a maintainer, I want the redesign covered by tests and observable failures, so that regressions are caught and failures are diagnosable.

#### Acceptance Criteria

1. THE Backend test suite SHALL include tests for the StringLink `category` field covering valid values, a missing value, and an invalid value.
2. THE Frontend test suite SHALL include tests for thread colour selection covering each Relationship_Category, the missing `category` fallback, and Guess_Thread differentiation.
3. THE Frontend test suite SHALL include tests for Sticky_Note creation by toolbar button, empty-space double-click, and Card attachment.
4. THE Frontend test suite SHALL include tests for undo, redo, and session restoration of Sticky_Notes.
5. THE Frontend test suite SHALL include a test that verifies no Session_Store update occurs during a Drag_Session and exactly one occurs on drag stop.
6. THE Frontend test suite SHALL include JSON_Export and import round-trip tests for `category` and Sticky_Notes.
7. THE Frontend test suite SHALL include a test that verifies the Board makes no network request for Thread_Textures or any image other than Backend-served Card_Images and bundled assets.
8. WHEN a Card snapshot changes because of the Board_Theme, THE maintainers SHALL update the affected snapshot files in the same change and review each snapshot diff.
9. THE Frontend test suite SHALL keep all existing snapshot assertions and add no snapshot-ignoring or weakening changes.
10. IF the Backend rewrites an invalid `category` value to other, THEN THE Backend SHALL log the event with the request identifier, session identifier, pipeline stage, and error category, and omit the invalid value's source text from the log.
11. THE Frontend test suite SHALL include tests for the Paper_Style assigned to each Card type and for the written_note Paper_Style differing from a Sticky_Note.
12. THE Frontend test suite SHALL include tests, using fake timers, that verify the Overhead_Light flicker durations, luminance changes, dark-flicker frequency, and flash rate stay within the limits of Requirement 1, and that Reduced_Motion_Preference disables flicker.
13. THE Frontend test suite SHALL include tests for the Thread_Texture fallback to a solid line, for Guess_Thread differentiation with the texture applied, and for the absence of network requests.
14. THE Backend test suite SHALL include tests for Card_Image resolution covering an unambiguous match, an ambiguous match, no match, a person without a public reference entry, Image_Credit recording, and rejection of non-HTTPS, private-address, oversized, and non-image URLs.
15. THE Frontend test suite SHALL include tests for the Home_Screen covering the Home_Background, the Input_Panel, the story input being enabled and keeping typed text from first render, the absence of any entry animation, skip control, blinking pointer, desk scene, and `sessionStorage` flag, and the unchanged validation, error messages, submit button, and keyboard submit shortcut.
16. THE Frontend test suite SHALL include tests that verify the Dark_Screen shows no Card while the Pipeline runs, the Flashlight_Beam moves between positions while the Pipeline runs and stops on completion or error, the Lights_On_Transition shows the Board and Overhead_Light only after completion, the Status_Layer stays readable, and Decorative_Clues are hidden from assistive technology and absent from the Session_Store and exports.
17. THE Frontend test suite SHALL include tests for the Reduced_Motion_Preference on the Building_Screen covering a stationary Flashlight_Beam, an identical set of Decorative_Clues at identical positions on every render, and an instant Lights_On_Transition.
18. THE Frontend test suite SHALL include tests of the Auto_Layout covering the Centre_Card position, Inner_Ring placement of person and organization Cards, Outer_Ring placement of other Cards, determinism, Layout_Jitter bounds, unchanged stored positions, unchanged earlier positions when a later Card is added, the 24-pixel gap, and the Overlap_Limit including the Readable_Region, the 15-percent area bound, and the limit of 2 overlapped Cards.
19. THE Frontend test suite SHALL include tests for the Ambient_Dark_Layer covering the Light_Pool to cork luminance ratio of at least 1.5, the contrast ratios of Requirement 1 criteria 9 and 10, and the perceptible luminance change of each flicker type.
20. THE Frontend test suite SHALL include tests that verify the absence of the Removed_Map_Feature, the discarding of location marker data when a legacy saved session is loaded, the ignoring of a location marker collection when a legacy JSON_Export is imported, the absence of location markers in the JSON_Export and PDF_Export, and the unchanged behaviour of Ghost_Card_Pinning.
21. THE Frontend test suite SHALL include tests that verify each Push_Pin is non-interactive.
22. THE Backend test suite SHALL include tests of Card sourcing covering Cards derived from a Discovered_Source, a valid Source on every Card, an excerpt traceable to Source_Text, conflicting Sources preserved as a disputed Card, separate claim classifications, and the case where no Discovered_Source is retrieved.
23. THE Backend test suite SHALL include tests of image resolution covering Normalised_Title matching, redirect handling, a disambiguation page, entity-type mismatch, more than one Candidate_Page satisfying the conditions, one aggregated no_unique_match log entry per run at info or debug level, and a retrieval failure logged as a failure.
24. THE Backend SHALL log, for each Pipeline run, one summary entry that records the request identifier, session identifier, pipeline stage, and the counts of discovered, retrieved, and failed Sources and of Cards derived from each Source, without Source_Text, full user submissions, or credentials.

### Requirement 12: Home screen background image

**User Story:** As an investigator, I want the story input page to sit over a themed background image without intro animations, so that I can start typing straight away.

#### Acceptance Criteria

1. THE Home_Screen SHALL use the Home_Background as its full-page background, scaled to cover the viewport without distortion.
2. THE Home_Screen SHALL load the Home_Background only from the bundled frontend assets and SHALL make no network request for it other than serving the frontend bundle.
3. IF the Home_Background fails to load, THEN THE Home_Screen SHALL show a solid dark background colour and SHALL keep every control and text on the Home_Screen usable and readable.
4. THE Home_Screen SHALL place the story input, its label, validation and error messages, and the submit button inside the Input_Panel, so that text over the Home_Background keeps a contrast ratio of at least 4.5:1 against whatever part of the image lies behind the Input_Panel.
5. THE Home_Screen SHALL keep the story input a real text field with an accessible name, mounted and enabled from the first render, and SHALL keep every character the user types.
6. THE Home_Screen SHALL keep the existing input validation, error messages, submit button, and keyboard submit shortcut unchanged.
7. THE Home_Screen SHALL NOT play an entry animation, render a desk scene, door, or computer illustration, show a blinking text pointer, provide a "Skip intro" control, or read or write a `sessionStorage` seated-view flag.
8. THE Home_Screen SHALL mark the Home_Background as decorative to assistive technology.
9. THE Building_Screen Flashlight_Animation and the Board Overhead_Light flicker SHALL remain unchanged by this requirement.

### Requirement 13: Flashlight loading screen

**User Story:** As an investigator, I want the screen to stay dark while the research runs, with a flashlight beam sweeping random places, and the lights to come on when the board is ready, so that waiting feels like searching a dark room and the board appears only when the data is complete.

#### Acceptance Criteria

1. WHILE the Pipeline runs, THE Building_Screen SHALL render the Dark_Screen, so that no Card, Thread, Sticky_Note, cork surface, wooden frame, or Overhead_Light is visible.
2. WHILE the Pipeline runs, THE Building_Screen SHALL display the Flashlight_Animation, in which the Flashlight_Beam moves to a new random position on the screen at intervals of at least 1 second and at most 3 seconds.
3. WHILE the Flashlight_Animation plays, THE Building_Screen SHALL reveal each Decorative_Clue, including footprints, random dates, and similar clue marks, only while the Decorative_Clue lies inside the Flashlight_Beam.
4. THE Building_Screen SHALL keep the Dark_Screen and the Flashlight_Animation until the Pipeline reports that all data has been received.
5. WHEN the Pipeline reports that all data has been received, THE Building_Screen SHALL perform the Lights_On_Transition within 600 milliseconds, with no more than 3 flashes in any one second, and SHALL remove the Flashlight_Animation and the Decorative_Clues.
6. WHEN the Lights_On_Transition completes, THE Building_Screen SHALL show the Board with the Overhead_Light and all Cards received.
7. IF the Pipeline reports an error, THEN THE Building_Screen SHALL stop the Flashlight_Animation, keep the Dark_Screen, and keep the error message and the back button readable and operable in the Status_Layer.
8. THE Building_Screen SHALL render the progress label, the card count, the error message, and the back button in the Status_Layer, above the Dark_Screen, at a text contrast ratio of at least 4.5:1 against the Dark_Screen.
9. THE Building_Screen SHALL render the Flashlight_Animation and the Decorative_Clues in a non-interactive layer that does not hide, block, or receive pointer events intended for the Status_Layer.
10. THE Building_Screen SHALL mark the Flashlight_Animation, the Flashlight_Beam, and the Decorative_Clues as decorative to assistive technology with `aria-hidden`.
11. THE Building_Screen SHALL generate Decorative_Clues and Flashlight_Beam positions independently of the story text and Pipeline output, and SHALL not store them in the Session_Store or include them in any export.
12. THE Building_Screen SHALL render the Decorative_Clues in an old-comic-book style, using only static assets or CSS bundled with the frontend.
13. WHEN the Reduced_Motion_Preference is set, THE Building_Screen SHALL keep the Dark_Screen, show the Flashlight_Beam at one fixed position with the same fixed set of Decorative_Clues inside the Flashlight_Beam at the same positions every time, and perform the Lights_On_Transition instantly.
14. THE Building_Screen SHALL keep its existing progress labels and error messages unchanged.
15. WHILE the Dark_Screen is shown, THE Building_Screen SHALL keep the progress label available to assistive technology through its existing status announcement.

### Requirement 14: Cards derived from discovered sources

**User Story:** As an investigator, I want the board's cards to come from the other sources the pipeline finds as well as from my story, each with a valid source, so that I can investigate beyond what my story says.

#### Acceptance Criteria

1. WHEN SourceRetriever retrieves one or more Discovered_Sources, THE Pipeline SHALL extract entities and claims from the Source_Text of each Discovered_Source, in addition to the Submitted_Story.
2. WHEN a Discovered_Source supports a person, organization, event, quote, document, or question Card, THE Pipeline SHALL create that Card with a reference to that Discovered_Source.
3. WHEN at least one Discovered_Source is retrieved with Source_Text that names an entity, THE Pipeline SHALL produce at least one Card whose only supporting Source is a Discovered_Source.
4. THE Pipeline SHALL attach to every Card at least one reference to a Source that exists in the session's Source collection.
5. THE Pipeline SHALL attach to every factual Card an excerpt that is a verbatim substring of the Source_Text of the Source that the Card references.
6. THE Pipeline SHALL create no Source, URL, quotation, publication date, or author that is absent from retrieved material.
7. WHEN more than one Source names the same entity, THE Pipeline SHALL produce one Card for the entity that references each of those Sources.
8. WHEN two Sources make materially conflicting claims about the same matter, THE Pipeline SHALL produce a Card with the claim classification disputed that references both Sources and states the competing accounts separately.
9. THE Pipeline SHALL assign to each Card derived from a Discovered_Source the claim classification fact, allegation, hypothesis, unknown, or disputed that the Source_Text supports, and SHALL keep the publication date, event date, and retrieval time distinct.
10. THE Pipeline SHALL not create a Card whose only support is a search snippet.
11. IF SourceRetriever retrieves no Discovered_Source with non-empty Source_Text, THEN THE Pipeline SHALL produce Cards from the Submitted_Story only and SHALL send the user a message that states that no further sources were retrieved and gives the number of Sources that failed or were empty.
12. WHEN SourceRetriever fails to retrieve a Discovered_Source, THE Pipeline SHALL record the failure with its error category and SHALL continue with the remaining Sources.
13. THE maintainers SHALL investigate every stage from SourceDiscoverer through the card builder for causes that limit Cards to the Submitted_Story, SHALL record each cause and its fix in the Card_Source_Diagnosis, and SHALL fix each cause found.
14. THE Pipeline SHALL log per stage, with the request identifier and session identifier, the number of Sources discovered, retrieved, and failed, and the number of Cards created from each Source, without Source_Text.
15. IF an LLM-proposed Card or relationship cites a Source that is absent from the session's Source collection or an excerpt that is absent from the Source_Text, THEN THE Pipeline SHALL discard the proposed Card or relationship and log the event with the error category "unsupported_citation".

### Requirement 15: Reliable image resolution

**User Story:** As an investigator, I want images to resolve for ordinary people, places, and organisations, so that the board shows real pictures wherever a match is unambiguous.

#### Acceptance Criteria

1. WHEN the Pipeline resolves an image for an entity, THE Pipeline SHALL query the Wikipedia search or opensearch interface with the entity name to obtain Candidate_Pages.
2. THE Pipeline SHALL accept a Candidate_Page as the Confirmed_Match only when the Candidate_Page satisfies all of the following: the Normalised_Title of the Candidate_Page, or of the page to which the Candidate_Page redirects, equals the Normalised_Title of the entity name; the page's description or structured metadata is consistent with the entity type (person, place, or organization); and the page is not a disambiguation page.
3. WHEN a Candidate_Page is a redirect, THE Pipeline SHALL follow the redirect to its target page and evaluate the target page against criterion 2, and SHALL not treat the redirect as a failed match.
4. WHEN exactly one Candidate_Page satisfies criterion 2, THE Pipeline SHALL use the Confirmed_Match to obtain the Card_Image and the Image_Credit.
5. IF no Candidate_Page satisfies criterion 2, or more than one distinct target page satisfies criterion 2, THEN THE Pipeline SHALL assign no Card_Image and THE Board SHALL display a Placeholder_Image.
6. THE Pipeline SHALL pass each image URL through the existing image safety checks of Requirement 3, criterion 7, before assigning the Card_Image.
7. THE Pipeline SHALL fabricate no image, image URL, or Image_Credit.
8. WHEN an entity has no Confirmed_Match, THE Pipeline SHALL record the outcome with the error category no_unique_match at info or debug level, and SHALL not record the outcome as a failure or at warning or error level.
9. WHEN an image resolution run for a session completes, THE Pipeline SHALL log one aggregated entry that records the request identifier, session identifier, pipeline stage, the number of entities resolved, the number with no_unique_match, and the number that failed, without entity names or query parameters.
10. IF a network error, timeout, rejected image URL, or oversized response occurs during image resolution, THEN THE Pipeline SHALL record the event at warning level with its error category, assign no Card_Image, and continue with the remaining entities.
11. WHEN the Pipeline resolves images for an ordinary, unambiguous person, place, or organization that has a Wikipedia page with an image, THE Pipeline SHALL assign a Card_Image with an Image_Credit.
12. THE maintainers SHALL identify and fix the cause that produces no_unique_match for every entity in the current implementation, and SHALL record the cause and fix with the Card_Source_Diagnosis.
