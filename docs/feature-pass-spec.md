# ssgen Feature Pass Spec

Last updated: 2026-04-24
Baseline commit before implementation: `844373f`

## Goals

This pass improves ssgen after full-app testing by making generation options more explicit, preserving user prompts and settings, fixing isometric sheet routing, improving sandbox playtesting, and leaving durable implementation notes for later teams.

## Captured User Asks

- Save and load custom style prompts with title, description, and prompt fields.
- Add an `add to style list` option so saved custom styles appear above built-in user presets.
- Research supported generation sizes and expose useful image size/resolution controls for character generation and, where useful, sprite sheet generation.
- Rename `Isometric rig prompt note` to `Motion guidance`, make it available to side-scroller and isometric workflows, document examples such as spiders and other non-bipedal movement, and inject it into sprite sheet prompts.
- Fix isometric sprite preview/workspace routing so directional walk, jump, attack, and idle tabs load the correct sheet/frame data and flipped generated directions render properly.
- Improve sandbox camera focus, panning, and dead zones so the side-scroller character can continue moving through the play area instead of hitting the visible edge.
- Fix attack-frame anchoring so non-square attack frames keep the character planted while the attack effect appears in front.
- Add sandbox shadow controls: width, height, opacity, and vertical offset from the character.
- Add a day/night toggle near background color options; night darkens the play area.
- Add a sandbox-only player scale slider that uniformly scales play-area rendering without changing export frame scale sliders.
- Review scale/export behavior so exported settings include scale configuration needed downstream.
- Review character and sprite prompt workflows, references, steering injection, wording, and make improvements where needed.
- In sprite sheet generation thumbnails, swap interactions: thumbnail/card loads the sheet into the workspace, and an eye icon opens the large preview.
- Add generation timing tracking by model, quality/resolution, and stage, then show estimates/averages in the generation pane. Empty history should show a pending-estimates message.
- Add a clear prompt input for motion guidance with examples, enabled by a toggle, and omit it if enabled but empty.
- Replace the `/ studio` top-left text with a hamburger/menu button. Add menu items for session save/load, theme/settings/help/about, cache/settings, and useful app commands.
- Add a settings area with default save/cache locations, API key entry guidance, fal admin-vs-normal key note, theme/font controls, font size, and font color.
- In sandbox, allow uploading and using a custom background.
- In background generation, add a prompt guidance field with examples and inject it into backend background prompts.
- Add sandbox background color palette and a slider to darken/lighten/contrast the current background for testing animation readability.
- Generate sprite sheets sequentially: generate, cache/download, show preview, then proceed to the next generation.
- Rename `Generation queue` to `Sprite Sheet Generations`.
- Add multi-select toggles on generation thumbnails.
- Add `Regenerate selected` with an additional guidance prompt for selected regeneration.
- Add style prompt image support for character text generation and image alteration; research fal/OpenAI support and wire calls/prompting where supported.

## Provider Findings

OpenAI GPT Image models support `size` values `1024x1024`, `1536x1024`, `1024x1536`, or `auto` in the direct Image API. The official guide notes square standard quality is fastest and that larger images/higher quality increase image-token output and latency.

fal `openai/gpt-image-2` supports `image_size` presets (`square_hd`, `square`, `portrait_4_3`, `portrait_16_9`, `landscape_4_3`, `landscape_16_9`) and custom `{ width, height }` sizes, with dimensions divisible by 16, max edge 3840, aspect ratio <= 3:1, and total pixels between 655,360 and 8,294,400.

fal `fal-ai/nano-banana-pro` supports `aspect_ratio` (`auto`, `21:9`, `16:9`, `3:2`, `4:3`, `5:4`, `1:1`, `4:5`, `3:4`, `2:3`, `9:16`) and `resolution` (`1K`, `2K`, `4K`). Edit mode supports up to 14 reference images, which is suitable for a style prompt image plus the character/source image.

Implementation choice for this pass:

- Character generation: expose 512, 768, and 1024 square controls as user-facing options. Map GPT Image/fal minimums safely by sending custom `image_size` objects for GPT Image 2 and `resolution: "1K"` for Nano Banana Pro while preserving UI intent in prompts/metadata. Use 1024 as the default.
- Sprite sheet generation: expose practical resolution controls as `standard` and `large`, but keep default at 1024/1K because sprite sheets are sliced and downstream scaling depends more on frame extraction than raw generation size. Larger sheets can improve detail at higher latency/cost.
- Style image support: pass style image URLs as additional edit references when a model is using an edit-capable endpoint. For text-only character generation with a style image, force edit/reference mode with the style image and prompt the model to use it only as visual style reference.

Sources:

- OpenAI image generation guide: https://developers.openai.com/api/docs/guides/image-generation
- OpenAI image API reference: https://platform.openai.com/docs/api-reference/images/createimage_api_params
- fal GPT Image 2 API: https://fal.ai/models/openai/gpt-image-2/edit/api
- fal Nano Banana Pro API: https://fal.ai/models/fal-ai/nano-banana-pro/api
- fal Nano Banana Pro edit API: https://fal.ai/models/fal-ai/nano-banana-pro/edit/api

## Implementation Phases

1. Planning docs and provider model update.
   - Add these docs.
   - Extend generation helper types to accept resolution/image-size choices and extra reference images.

2. Generation workflow and prompt improvements.
   - Add timing stats stored in `localStorage`.
   - Add character/sprite size controls.
   - Rename and rewire motion guidance.
   - Add custom style prompt save/load.
   - Add style reference image support.
   - Add selected regeneration flow.

3. Sprite preview and isometric routing fixes.
   - Keep generated isometric sprite data in `isoSprites`.
   - Make preview cards load workspace state directly.
   - Stop mapping isometric directional sheets into side-scroller slots incorrectly.
   - Update sandbox props to consume frames from `isoSprites` once extracted.

4. Sandbox UX and rendering.
   - Add play-area-only scale and shadow controls.
   - Add day/night overlay and background color/tone controls.
   - Add custom background upload.
   - Improve camera dead-zone behavior in side-scroller.
   - Anchor attack frames by the character content bounds, not whole frame center.

5. App menu/settings/session.
   - Replace `/ studio` text with a menu button.
   - Add settings panel for cache/save paths, API key guidance, theme/font/font-size/font-color.
   - Add session save/load to local JSON.

6. Verify and ship.
   - Run `npm run build`.
   - Restart local production server on port 3005 after rebuild.
   - Commit and push implementation.

## Provider, Settings, and Workflow Polish Update

Established for the 0.4.24 pass:

- Generation now needs an explicit provider selector above the model selector. `fal.ai` remains the default provider; `OpenAI` selects the direct OpenAI Image API.
- Provider models are scoped by provider. fal keeps `fal-ai/nano-banana-pro` and fal-hosted `openai/gpt-image-2`; OpenAI exposes `gpt-image-2`, `gpt-image-1.5`, `gpt-image-1`, and `gpt-image-1-mini`.
- API keys are configured from Settings and stored only in server memory for the current running Next.js process. `.env` keys remain supported as fallback defaults, but changing keys no longer requires reload when using Settings.
- Settings and About should be centered modals. Settings owns provider keys, cache/default save paths, theme/font, and primary/muted text colors. About shows the ssgen logo, version `0.4.24`, fork attribution, repo links, and a concise app description.
- Remaining previous-spec items folded into this pass: isometric sandbox-only player scale, cached character candidate browsing/import, saved custom style rename/edit, outline icon replacement for preview actions, topbar process chevrons, and removal of Mac shortcut labels from top-right buttons.

## Annotation Follow-Up Update

Established for the browser annotation cleanup:

- Budget UI is provider-aware: FAL keeps credit lookup, while OpenAI/GPT uses visible cost estimates with manual budget fallback because no app-local live OpenAI credit feed is available.
- Export is a first-class workflow stage after Sandbox. The top chevron and all Export buttons open one export modal for frames, source sheets, cut-outs, settings JSON, zip bundling, tweak metadata, and preferred save-location display.
- Exported frames are processed rather than raw-downloaded: each frame is alpha-trimmed, scaled with sandbox action/player scale adjustments, fit within a safe 448px content area, and centered on a 512x512 transparent PNG for consistent anchors.
- Sprite sheet review uses generated placeholders instead of sample fallback art, compact action/direction tabs, selected-regen highlighting, and clearer initial-batch versus regen progress labels.
- Completion alerts are non-modal overlays with optional Web Audio feedback and persistent alert/sound toggles in Settings.
- Pipeline console can dock to the bottom strip and restore without losing log state.
- Sandbox controls own viewport presets, map scale, player scale, shadow controls, background upload/color/day-night controls, and generate-background placement.

## Prompt Flow and Inspector Follow-Up

Established for the prompt-flow/right-inspector pass:

- `docs/prompt-generation-flow.md` is the canonical developer write-up for exact prompt templates, style steering, motion guidance, attack modifier injection, background guidance, and generation/regeneration reference image ordering.
- The character stage keeps a browser-local Recent Images picker for uploaded source images so previous image-to-style inputs can be reused without hunting through the filesystem.
- Provider settings include a gray `test key` action per provider, with untested/pending/pass/fail status indicators.
- Settings has explicit Cancel and Save-and-close controls; Cancel reverts unsaved modal edits while provider key Set/Clear/Test remain explicit runtime actions.
- The right inspector is ordered Generation, Motion guidance, Style/Sheet config, then Session. Generation includes the side-scroller/isometric selector, mode-specific action toggles, and the attack modifier beneath those toggles.
