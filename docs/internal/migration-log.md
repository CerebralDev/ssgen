# Migration Log

Last updated: 2026-04-23

## Ported Into This Fork

The clean migration currently covers:

- visual-style presets and style-aware prompt plumbing
- multi-style character candidate generation
- style example previews and enlarged preview modal
- generation cost estimates
- local cache routes and cache management panel
- sprite generation progress UI
- cancel, resume, proceed-as-is, and fresh-start generation recovery
- expanded isometric generation flow
- generalized isometric sandbox playback for walk, jump, attack, and idle

## Deferred On Purpose

The following items from the old handoff remain intentionally unported or incomplete:

- selected-sheet regen/export actions
- background-removal pricing, progress, settings, and redo-per-sheet controls
- extraction editor, erase tools, drag-drop reorder, flipped-order correction
- sandbox jump travel/arc tuning
- attack offset controls
- shadow controls
- character-size/export-scaling redesign
- map guidance prompt UI
- session save/load
- full QA cleanup pass

## Commit Map

The migration history is intentionally split so future PRs can be carved out cleanly:

1. `fix: avoid Set spread iteration in page state updates`
   - Compatibility fix needed to restore a clean build baseline.

2. `refactor: centralize visual style presets and prompt plumbing`
   - Shared visual-style definitions and backend route plumbing.

3. `feat: add visual style candidates and example previews`
   - Step 1 candidate UI, style selection, and example preview assets/route.

4. `feat: add generation estimates and local cache tooling`
   - Estimate route, cache routes/helpers, `.gitignore` updates, and page-level tooling.

5. `feat: add sprite generation progress and cancellation recovery`
   - Progressive generation flow, cancel confirmation, resume path, partial-result handling.

6. `feat: expand isometric generation and sandbox playback`
   - Expanded sprite route types, page orchestration for 4-way/8-way and optional actions, and generalized isometric sandbox playback.

## Suggested Future PR Grouping

If upstream contribution becomes possible later, the current history should map reasonably to PR-sized chunks:

- PR 1: visual-style prompt plumbing
- PR 2: style candidate UX and style examples
- PR 3: sprite generation progress/cancellation UX
- PR 4: expanded isometric generation and sandbox playback

The cache/estimate tooling should be evaluated separately because some of it is likely private-workflow-oriented rather than universally upstream-friendly.

## Old Clone Status

The older working copy at `P:\_WIP\2026\sprite-sheet-creator` should now be treated as a historical reference only:

- use it to inspect intent or recover unfinished ideas
- do not continue new feature work there
- if more work needs migrating later, port it into this repo in new scoped commits rather than copying files wholesale
