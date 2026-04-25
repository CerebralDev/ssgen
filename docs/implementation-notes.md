# ssgen Implementation Notes

Last updated: 2026-04-24

## Current Architecture

The app is a Next.js app with most orchestration in `app/page.tsx`.

- `app/page.tsx`: stage state, generation queue, local persistence, extraction, export, inspector, topbar, sandbox controls.
- `app/lib/generate-image.ts`: fal/OpenAI image-generation adapter.
- `app/lib/provider-config.ts`: provider/model registry and selection normalization.
- `app/lib/runtime-credentials.ts`: server-memory runtime API key store with environment fallback.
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

See `docs/prompt-generation-flow.md` for the current exact route prompts, style-steering injection points, image-reference ordering, and full versus selected-regeneration flow.

## Provider Routing

Generation requests should send both `provider` and `imageModel`. Routes normalize old `imageModel`-only payloads to `provider: "fal"` for compatibility.

- `provider: "fal"` uses `@fal-ai/client` with either a runtime FAL key from Settings or `FAL_KEY`.
- `provider: "openai"` uses the direct OpenAI Image API with either a runtime OpenAI key from Settings or `OPENAI_API_KEY`.
- Cached local image references may be sent back through generation routes. The shared adapter converts local cache references to provider-usable image inputs.
- Background removal remains FAL/Bria-owned and therefore requires a FAL key even when generation provider is OpenAI.

Runtime keys are intentionally not persisted to browser storage or repo files. Settings can show masked key status, but secrets live only in the running server process.

## Export Settings

Export should include both export-relevant scale controls and sandbox-only controls with clear names:

- `sideScrollerScales` and `isometricScales`: frame/playback scale values that downstream engines may need.
- `sandboxPlayerScale`: play-area-only multiplier, and also the multiplier used by the normalized frame export pass so exported frames match the accepted sandbox size.
- `shadowSettings`, `sandboxLighting`, `backgroundTestSettings`: playtest metadata only.

Export is modal-driven. Topbar Export, sandbox Export buttons, and the Export process chevron should call the same modal and then package selected frames, source sheets, cut-outs, and settings into a client-side ZIP when requested.

Frame files are normalized during export. The client trims each extracted frame to its alpha/content bounds, applies action-specific scale settings plus `sandboxPlayerScale`, uses one shared base scale so the largest effective frame fits within a 448px safe area, and centers every result on a 512x512 transparent canvas.

## Annotation Polish

- Budget labels must follow the active provider. FAL may show live credit data; OpenAI should show GPT estimates/manual budget unless a supported billing endpoint is added.
- Sprite editor placeholders must not use sample asset art. Real generated URLs should be the only images rendered in sheet editing and fallback preview areas.
- Sprite generation progress carries a run kind (`initial`, `regen`, `resume`) so the console can distinguish first batches from selected regeneration.
- Completion alerts are non-modal, locally persisted, and optional; sound is generated with Web Audio rather than shipped as a binary asset.
- The sandbox canvas should preserve its logical aspect ratio inside user-selected viewport presets. Scale sliders affect playtest rendering only unless explicitly exported as metadata.
- Settings provider cards expose a lightweight key test. OpenAI validates against the public models endpoint; FAL validates authentication by checking a queue status endpoint and treating auth failures as bad keys.
- Recent uploaded character source images are browser-local convenience history only. They are stored in `localStorage`, capped, and can be reloaded into image-to-style character generation.
- The right inspector order is Generation, Motion guidance, Style/Sheet config, then session tools. Generation owns provider/model, sprite mode, mode-specific action toggles, and attack modifier.
