# ssgen Implementation Notes

Last updated: 2026-04-24

## Current Architecture

The app is a Next.js app with most orchestration in `app/page.tsx`.

- `app/page.tsx`: stage state, generation queue, local persistence, extraction, export, inspector, topbar, sandbox controls.
- `app/lib/generate-image.ts`: fal/OpenAI image-generation adapter.
- `app/api/generate-character/route.ts`: character generation and image-to-style conversion.
- `app/api/generate-sprite-sheet/route.ts`: sprite prompt templates, reference routing, movement guidance injection.
- `app/api/generate-background/route.ts`: side-scroller parallax and isometric map generation.
- `app/components/PixiSandbox.tsx`: side-scroller canvas runtime.
- `app/components/IsometricSandbox.tsx`: isometric canvas runtime.

## Known High-Risk Areas

- `app/page.tsx` is very large and tightly coupled. Prefer small helper functions and locally scoped state additions.
- Isometric actions use generated sprite specs plus side-scroller sheet slots. Do not rely on side-scroller slots for isometric directional identity.
- Queue cancellation/resume is in-memory. Hard refresh loses the active queue state.
- Frame extraction depends on the currently active sheet and grid state. Directional isometric sheets need explicit selected-sprite routing.

## Isometric Routing Bug

At baseline, `commitIsoSprites` maps:

- `walk-S` into `walkSpriteSheetUrl`
- `walk-N` into `jumpSpriteSheetUrl`
- `walk-E` into `attackSpriteSheetUrl`
- `walk-E` into `idleSpriteSheetUrl`

That causes all walk/jump/attack/idle workspace views to show unrelated direction sheets. Fix by treating `isoSprites` as the source of truth for isometric previews and extraction.

## Generation Timing

Timing should be recorded around each frontend fetch/generation call. Store a bounded history in `localStorage` under a versioned key. Recommended dimensions:

- `stage`: `character` or `sprite`
- `model`: `nano-banana-pro` or `gpt-image-2`
- `quality`: GPT quality or `standard`
- `size`: UI image size/resolution key
- `type`: sprite type or character style id
- `durationMs`
- `createdAt`

Estimates should use average duration per `stage + model + quality + size`, with fallback to broader `stage + model` average. If no rows exist, show pending text.

## Prompt Routing

Use these prompt categories:

- Visual style prompt: built-in or saved custom style.
- Style steering: character identity/style-candidate note. Keep this separate from motion guidance.
- Motion guidance: animation/body mechanics guidance for sprite sheets only. Inject after the base sprite prompt and before attack-specific guidance.
- Background guidance: scene/background generation only. Inject into side-scroller and isometric map prompts.
- Regeneration guidance: selected retry only; append to motion guidance for sprite regenerations.

## Export Settings

Export should include both export-relevant scale controls and sandbox-only controls with clear names:

- `sideScrollerScales` and `isometricScales`: frame/playback scale values that downstream engines may need.
- `sandboxPlayerScale`: play-area-only multiplier, not intended to alter exported frame pixel data.
- `shadowSettings`, `sandboxLighting`, `backgroundTestSettings`: playtest metadata only.

