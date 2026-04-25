# Migration Log

Last updated: 2026-04-24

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
- character-size/export-scaling redesign beyond the current sandbox-only player scale
- full QA cleanup pass

## 0.4.24 Provider/Settings Pass

Completed in this pass:

- provider-scoped generation selector with fal.ai and direct OpenAI Image API support
- server-memory runtime API key setup from Settings, with masked configured status
- centered Settings and About modals
- primary and muted text color controls plus broader font-size application
- default save location manual/default controls and cache path controls in Settings
- cached character candidate browsing/import into the candidate gallery
- saved custom style rename/edit flow
- outline icon use for style preview and topbar actions
- topbar chevron process timeline
- sandbox-only player scale applied to side-scroller and isometric play modes
- provider-aware budget labels with OpenAI/GPT estimate fallback
- modal-driven export stage and shared export settings flow
- normalized 512x512 transparent frame export with alpha trimming and sandbox scale application
- compact generated-sheet tabs, placeholder-only empty sheet states, and regen-selected highlighting
- non-modal completion alerts with optional sound controls
- dockable pipeline console
- sandbox viewport presets, shared background controls, and expanded shadow controls
- prompt/generation flow documentation in `docs/prompt-generation-flow.md`
- recent uploaded source-image picker for character image-to-style generation
- provider key test actions in Settings
- explicit Settings cancel/save-close controls
- right-inspector ordering with Generation, mode selector/options, Motion guidance, Style/Sheet config, then Session

Still deferred:

- deeper extraction editor tools, erase tools, drag-drop reorder, and flipped-order correction
- sandbox jump travel/arc tuning and dedicated attack offset controls
- full visual QA pass across all responsive breakpoints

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
