# Card source diagnosis (Requirement 14.13)

| Cause | Fix |
|---|---|
| Story-only extraction: `ResearchPipeline.run` called `EntityExtractor.extract` once, on the Submitted_Story. Retrieved Discovered_Sources were used only to pick a source for story-derived entities, so no card could exist for an entity found only in a discovered source. | `orchestrator.py` now extracts from each retrieved source excerpt (bounded concurrency of 4, a failure skips that source and is logged via `_log_stage_failure`), merges entities by `normalise_title`, and builds one card per entity. `source_id` is the first citing source (the story when it names the entity); the rest go in `additional_source_ids`. Entities whose name is not in the cited source's retained text are discarded and logged as `unsupported_citation`. Links citing an unknown source or an evidence quote not in the retained text are discarded the same way. |
| Excerpt limit: `SourceRetriever` keeps only the first 500 characters of each page, so entities named later in a page are not found. | Accepted limitation, unchanged. Extraction and citation validation use only the retained excerpt, so nothing unverifiable is cited. |
| Image title equality: images were matched by exact title equality, so near-identical names found no picture (see task 15.1 for the cause and fix). | Handled in 15.1/15.2 (`image_resolver.py`), not in this task. |

When no source with non-empty text is retrieved, the board is story-only and a `pipeline.message` event ("No further sources were retrieved.", with `failed_or_empty_count`) is emitted. One `pipeline_sourcing_summary` log line per run records discovered, retrieved and failed counts and cards per source, with no source text.
