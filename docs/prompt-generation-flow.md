# ssgen Prompt and Generation Flow

This document describes the prompt assembly and image reference flow as of the provider/settings/export pass on `master`.

## Route Map

- Character candidates: `app/api/generate-character/route.ts`
- Sprite sheets and sprite regens: `app/api/generate-sprite-sheet/route.ts`
- Background/map generation: `app/api/generate-background/route.ts`
- Browser orchestration, cache writes, and pipeline sequencing: `app/page.tsx`
- Provider execution: `app/lib/generate-image.ts`
- Visual style presets: `app/lib/visual-styles.ts`

## Provider Execution

Every generation route normalizes provider and model through `normalizeProviderSelection`.

- `provider: "fal"` calls fal.ai endpoints in `app/lib/generate-image.ts`.
- `provider: "openai"` calls the direct OpenAI Image API in `app/lib/generate-image.ts`.
- If image references are present, OpenAI uses `images.edit`; otherwise it uses `images.generate`.
- fal uses the edit endpoint when image references are present and the generate endpoint when they are not.

Provider keys are resolved from the runtime credential store first, then environment variables:

- FAL: runtime `fal`, then `FAL_KEY`
- OpenAI: runtime `openai`, then `OPENAI_API_KEY`

## Visual Style Prompts

Visual style text comes from `getVisualStylePrompt(styleId, customVisualStyle)` in `app/lib/visual-styles.ts`.

Current presets are:

- `pixel-32`: `Detailed 32-bit pixel art game style, crisp sprite silhouettes, clean readable animation frames, rich colors, polished shading and highlights.`
- `pixel-16`: `16-bit pixel art game style inspired by SNES and Genesis era games, crisp limited-palette sprites, clean outlines, readable animation silhouettes.`
- `pixel-8`: `8-bit pixel art game style inspired by NES era games, chunky pixels, very limited palette, simple iconic shapes, readable animation silhouettes.`
- `cartoon`: `Clean cartoon game art style, bold appealing shapes, expressive features, smooth shaded colors, clear outlines, animation-friendly readable silhouettes.`
- `anime`: `Anime-inspired game character art, clean linework, cel shading, expressive pose language, polished colors, readable game animation silhouettes.`
- `3d-game-asset`: `Stylized 3D game asset render, game-ready character concept, clean materials, orthographic presentation, strong readable silhouette, consistent lighting.`
- `low-poly`: `Low-poly stylized 3D game art, simple geometric forms, flat colors, clean material separation, readable shape language, game-ready presentation.`
- `comic-book`: `Comic-book game art style, inked outlines, bold colors, dynamic graphic shading, clear action poses, readable animation silhouettes.`
- `storybook`: `Illustrated storybook game art style, soft hand-painted shapes, warm colors, gentle texture, clear character silhouette, cohesive fantasy illustration.`
- `custom`: the current custom style text, or the `pixel-32` prompt as fallback.

## Style Steering Injection

Character and sprite routes merge style steering into the visual style prompt with this exact suffix:

```text
Style steering (separate control): {styleSteering}
```

So the style prompt becomes:

```text
{selected visual style prompt}

Style steering (separate control): {styleSteering}
```

Style steering is currently passed into:

- Character candidate generation.
- Sprite sheet generation.
- Sprite sheet regeneration.

Style steering is not currently merged into background/map prompt text. Backgrounds do receive style reference image URLs, and they receive separate background prompt guidance.

## Character Candidate Prompts

Text-to-image character candidates use:

```text
{user concept prompt}. Generate a single character only, centered in the frame on a plain white background.
Visual style: {style prompt, with optional style steering}
Include proper shading, highlights, and polished readable detail for the chosen style.
The character should have well-defined features, expressive details, and rich colors.
Show in a front-facing or 3/4 view pose, standing idle, suitable for sprite sheet animation.
```

Image-to-image character candidates use:

```text
{optional source note}. Transform this character into the chosen visual style.
Visual style: {style prompt, with optional style steering}
IMPORTANT: Must be a FULL BODY shot showing the entire character from head to feet.
Keep the character centered in the frame on a plain white background.
Include proper shading, highlights, and polished readable detail for the chosen style.
The character should have well-defined features, expressive details, and rich colors.
Show in a front-facing or 3/4 view pose, standing idle, suitable for sprite sheet animation.
Maintain the character's key features, colors, and identity while converting the style.
```

Character image references:

- Text mode: style reference image URL/upload only, when provided.
- Image mode: uploaded/source character image first, then style reference images.

After generation, the browser caches each result as `character-{styleId}` in the generated cache. Locking a candidate stores both the cached display URL and the original provider URL for later sprite reference.

## Sprite Prompt Assembly

The sprite route chooses a base prompt in this order:

1. `customPrompt`, if provided.
2. A model-specific prompt override, currently only `gpt-image-2` side-scroller `walk`.
3. The route prompt for the sprite type.
4. The side-scroller `walk` prompt fallback.

The route then appends this exact visual style block:

```text
Visual style requirements: {style prompt, with optional style steering}
If any earlier wording conflicts with this selected visual style, the selected visual style wins. Keep all frames in this same style.
```

If motion guidance is enabled and non-empty, the route appends:

```text
Motion guidance to apply across all frames: {motionGuidance}
```

If the sprite type starts with `attack` and the attack modifier is non-empty, the route appends:

```text
Attack-specific guidance: Make the attack read clearly as {attackPromptModifier}. Keep that attack idea consistent across all 4 frames and preserve the character's design.
```

## Side-Scroller Base Sprite Prompts

`walk` normally uses:

```text
Create a 4-frame pixel art walk cycle sprite sheet of this character.

Arrange the 4 frames in a 2x2 grid on white background. The character is walking to the right.

Top row (frames 1-2):
Frame 1 (top-left): Right leg forward, left leg back - stride position
Frame 2 (top-right): Legs close together, passing/crossing - transition

Bottom row (frames 3-4):
Frame 3 (bottom-left): Left leg forward, right leg back - opposite stride
Frame 4 (bottom-right): Legs close together, passing/crossing - transition back

Each frame shows a different phase of the walking motion. This creates a smooth looping walk cycle.

Use detailed 32-bit pixel art style with proper shading and highlights. Same character design in all frames. Character facing right.
```

`gpt-image-2` overrides side-scroller `walk` with a side-profile prompt:

```text
Create a 4-frame pixel art walk cycle sprite sheet of this character.

Character orientation (critical): The character is shown in SIDE PROFILE, with their face, chest, and front foot pointing toward the RIGHT edge of the image. The character's back is on the LEFT side of the image. This is the same side-profile orientation used in classic 2D platformers like Super Mario Bros or Mega Man moving rightward across the screen.

Arrange the 4 frames in a 2x2 grid on white background.

Top row (frames 1-2):
Frame 1 (top-left): Front leg (right leg) extended forward toward the right edge of the image, back leg extended behind toward the left edge
Frame 2 (top-right): Legs close together, passing pose

Bottom row (frames 3-4):
Frame 3 (bottom-left): Opposite stride - back leg (left leg) now forward toward the right edge
Frame 4 (bottom-right): Legs close together, passing pose

Use detailed 32-bit pixel art style with proper shading and highlights. Same character design in all frames. All 4 frames must show the character from the SAME side profile angle, facing the RIGHT edge of the image.
```

`jump`, `attack`, and `idle` follow the same 2x2 white-background sheet format:

- `jump`: crouch/anticipation, rising, apex/peak, landing.
- `attack`: wind-up/anticipation, attack in motion, impact/peak, recovery.
- `idle`: neutral, slight inhale, full breath, exhale, with subtle movement.

The exact long text lives in `app/api/generate-sprite-sheet/route.ts` as `JUMP_SPRITE_PROMPT`, `ATTACK_SPRITE_PROMPT`, and `IDLE_SPRITE_PROMPT`.

## Isometric Base Sprite Prompts

Isometric prompt constants are in `app/api/generate-sprite-sheet/route.ts`.

- Walk prompts: `WALK_DOWN_SPRITE_PROMPT`, `WALK_UP_SPRITE_PROMPT`, `WALK_SIDE_SPRITE_PROMPT`, `WALK_DOWN_RIGHT_SPRITE_PROMPT`, `WALK_UP_RIGHT_SPRITE_PROMPT`.
- Jump prompts: generated by `directionalJumpPrompt(directionLabel, cameraLabel)` for down, up, side, down-right, and up-right.
- Attack prompts: `ATTACK_DOWN_SPRITE_PROMPT`, `ATTACK_UP_SPRITE_PROMPT`, `ATTACK_SIDE_SPRITE_PROMPT`, `ATTACK_DOWN_RIGHT_SPRITE_PROMPT`, `ATTACK_UP_RIGHT_SPRITE_PROMPT`.
- Idle prompt: `IDLE_ISO_SPRITE_PROMPT`.

All isometric prompts require a 2x2 white-background sheet, consistent 3/4 overhead camera angle, and same character design in all frames. Directional attack prompts ask later directions to reuse the same attack type, weapon, and effects as the south/front attack reference when available.

## Full Sprite Generation Reference Flow

Side-scroller full generation order:

1. `walk`: locked character image.
2. `jump`: locked character image plus generated walk sheet.
3. `attack`: locked character image plus generated walk and jump sheets.
4. `idle`: locked character image plus generated walk and jump sheets.

The route always prepends the locked character image to `referenceImageUrls`, then appends style reference images.

Isometric full generation order:

1. All generated walk directions.
2. All generated jump directions.
3. `attack-S` first.
4. Other generated attack directions.
5. Idle, when enabled.

Isometric references:

- `jump`: same-direction generated walk sheet when available.
- `attack`: same-direction generated walk sheet; non-south attacks also get `attack-S` when available.
- `idle`: `walk-S` when available.
- Every request also includes the locked character image and any style reference images.

## Sprite Regeneration Reference Flow

Selected side-scroller regen:

- `walk`: locked character image only, plus style references.
- `jump`: locked character image plus current walk sheet, plus style references.
- `attack`: locked character image plus current walk and jump sheets, plus style references.
- `idle`: locked character image plus current walk and jump sheets, plus style references.

Selected isometric regen:

- Uses the same `getIsoReferenceUrls` rules as full generation, based on currently generated sheets.
- Each completed regenerated sheet is pushed back into the preview state before the next request starts.
- Regenerated sheets clear prior cut-outs and extracted frames for that sheet.

Regen prompt guidance:

- The global motion guidance is merged with the selected-regeneration guidance field.
- That merged text is sent as `motionGuidance`.
- The route appends it with `Motion guidance to apply across all frames: ...`.

## Background and Map Prompts

Side-scroller layer 1:

```text
Create the SKY/BACKDROP layer for a side-scrolling game parallax background.

This is for a character: "{characterPrompt}"

Create an environment that fits this character's world. This is the FURTHEST layer - only sky and very distant elements (distant mountains, clouds, horizon).

Visual style: {stylePrompt}
Match the character's selected style and keep the scene game-ready.
This is a wide panoramic scene.
```

Side-scroller layer 2:

```text
Create the MIDDLE layer of a 3-layer parallax background for a side-scrolling game.

I've sent you images of: 1) the character, 2) the background/sky layer already created.

Create the character's ICONIC/CANONICAL location from their story. Use their most recognizable setting - home village, famous landmarks, signature battlegrounds.
Examples: Naruto -> Hidden Leaf Village with Hokage monument, Goku -> World Tournament arena, Link -> Hyrule castle.

Elements should fill the frame from middle down to bottom.

Visual style: {stylePrompt}
Match the other images and keep the scene game-ready.
IMPORTANT: Use a transparent background (checkerboard pattern) so this layer can overlay the others.
```

Side-scroller layer 3:

```text
Create the FOREGROUND layer of a 3-layer parallax background for a side-scrolling game.

I've sent you images of: 1) the character, 2) the background/sky layer, 3) the middle layer.

Create the closest foreground elements (ground, grass, rocks, platforms - whatever fits the character's world) that complete the scene.

Visual style: {stylePrompt}
Match the other images and keep the scene game-ready.
IMPORTANT: Use a transparent background (checkerboard pattern) so this layer can overlay the others.
```

Isometric map:

```text
Create a large, detailed top-down isometric game world map for a character: "{characterPrompt}". Do not place the character themselves on the map.

Style: Classic RPG top-down map, 3/4 overhead perspective.
Visual style: {stylePrompt}

The map should include a cohesive world with:
- Winding dirt/stone paths connecting areas
- A small body of water (pond, river, or stream)
- A few small buildings or structures that fit the character's world
- Rocky areas or hills
- Various terrain types for visual interest

This is a single large continuous map image (NOT tiled, NOT a tileset). It should look like a complete, explorable game world viewed from above.

Make it colorful and inviting. Fill the entire image with map content - no empty borders.
```

If background guidance is set, all background/map prompts append:

```text
Background guidance: {backgroundPromptGuidance}
```

Background references:

- Isometric map: locked character image plus style references.
- Layer 1: locked character image plus style references.
- Layer 2: locked character image, layer 1, plus style references.
- Layer 3: locked character image, layer 1, layer 2, plus style references.
- Layer regeneration uses the existing neighboring layer images needed for that layer.

Layer 2 and layer 3 then run through fal Bria background removal.

## Cut-Out, Frame, Sandbox, and Export Flow

After sprite sheets are ready:

1. Cut-outs remove sprite sheet backgrounds with `/api/remove-background`, using fal Bria.
2. Frame extraction slices cut-out sheets by the current grid/divider settings.
3. Sandbox preview uses extracted frames, playtest scale settings, viewport presets, background/map settings, and shadow controls without changing source image pixels.
4. Export frame processing normalizes frames by trimming visible pixels, applying sandbox playtest scale metadata, then centering on 512x512 transparent PNGs.

The export settings JSON records provider, model, style, grid, sandbox scale, shadow, color/background, and selected export options.
