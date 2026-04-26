# GPT-5.5 Codex Implementation Spec: Parallax Background Creation Area for `ssgen`

## Mission

Implement a new **Parallax Background Creation** feature area in `ssgen` for generating layered 2D game backgrounds.

This feature should feel related to the existing sprite-sheet creator, but it should not force sprite-sheet assumptions onto background generation. Treat parallax backgrounds as a separate asset type with its own pipeline, prompt builder, controls, preview/playground, layer manifest, and export flow.

The implementation should be clean, incremental, and easy to expand later for additional image backends, local inference, layer editing, alpha cleanup, and game-engine export formats.

---

## High-level product goal

Add a new user-facing area where the user can:

1. Choose **Parallax Background** as an asset generation mode.
2. Configure scene, style, layer count, resolution/aspect ratio, tileability, and output constraints.
3. Generate either:
   - a full composed background concept,
   - a layer plan,
   - individual parallax layers,
   - a complete layer set,
   - a seamless-fix pass,
   - a variant pass.
4. Preview the result in a simple parallax playground using a placeholder player object, such as a cube SVG or small sprite.
5. Export the generated layers and a JSON manifest describing layer order, scroll speeds, opacity, dimensions, and filenames.

The first implementation does **not** need perfect production editing tools. It should establish the architecture and UX foundation.

---

## Existing app assumption

This repo is a fork/private continuation of:

- Upstream: `blendi-remade/sprite-sheet-creator`
- Private fork: `CerebralDev/ssgen`
- Local path likely used by the human: `P:\_WIP\2026\ssgen`

Codex should inspect the current local project structure before implementing. Do not assume exact file paths from this document. Adapt naming and placement to the existing conventions.

Before coding, inspect:

```bash
pwd
find . -maxdepth 3 -type f | sed 's#^\./##' | sort | head -250
cat package.json
```

Then identify:

- routing/page structure,
- existing generation pipeline,
- existing prompt builder,
- existing toolbar/sidebar components,
- existing image backend abstraction,
- existing state management approach,
- existing playground/test area,
- existing asset/export code,
- current styling system.

---

## Feature routing / placement decision

Prefer one of these two implementation paths, in this order.

### Option A — New page/route, preferred for first implementation

Create a distinct feature area, for example:

```txt
/parallax
/parallax-backgrounds
/backgrounds
```

Use this when the current app is mostly sprite-sheet-specific. This avoids contaminating sprite logic with background-specific state and keeps the new feature easier to reason about.

The route should have its own:

- prompt/config sidebar,
- mode selector,
- generation controls,
- preview/playground area,
- layer list,
- export panel.

The existing sprite sheet area should remain unchanged except for adding a navigation entry/button to enter the parallax area.

### Option B — Dynamic asset-mode switcher

Use a top-level asset mode switcher only if the current app already has a flexible layout and state model.

Possible modes:

```ts
type AssetMode = "sprite-sheet" | "parallax-background";
```

Dynamic switching is acceptable if components can be separated cleanly and the sprite pipeline does not become overloaded with conditionals.

### Avoid

Do not cram parallax controls into the existing sprite-sheet prompt form if that form assumes:

- frame counts,
- animation rows,
- animation directions,
- character references,
- sprite grid slicing,
- action names,
- idle/walk/attack/jump states.

Parallax backgrounds need their own mental model.

---

## Suggested UX structure

### App navigation

Add a clear new entry point:

```txt
[Sprite Sheets] [Parallax Backgrounds]
```

or, if the UI has a creation launcher:

```txt
Create:
- Character Sprite Sheet
- Parallax Background
```

The new button should visually match the app style but should clearly indicate that this is a different asset type.

Suggested labels:

- `Parallax Backgrounds`
- `Background Layers`
- `Create Background`
- `Layered Scene`

---

## Main parallax page layout

Use a three-zone layout similar to the existing app if practical:

```txt
┌──────────────────────────────────────────────────────────────┐
│ Top Bar: Asset Mode / Project Name / Generate / Export        │
├───────────────┬──────────────────────────────┬───────────────┤
│ Left Sidebar  │ Main Preview / Playground     │ Right Sidebar │
│ Scene/Style   │ Concept or parallax preview   │ Layers/Output │
│ Controls      │ Test cube/sprite movement     │ Manifest      │
└───────────────┴──────────────────────────────┴───────────────┘
```

If the current app uses only one sidebar, keep one sidebar and use tabs:

```txt
Scene | Style | Layers | Output | Prompt
```

---

## Core user flows

### Flow 1 — Generate concept

User configures:

- biome/location,
- mood,
- art style,
- palette,
- game genre,
- aspect ratio,
- layer count,
- optional style reference image.

Then clicks:

```txt
Generate Concept
```

Output:

- one composed wide scene,
- saved prompt,
- suggested layer breakdown,
- optional generated layer-plan text.

### Flow 2 — Generate layer plan

User clicks:

```txt
Create Layer Plan
```

Output:

- list of suggested layers,
- each layer has:
  - name,
  - contents,
  - exclusions,
  - transparency requirement,
  - seamless requirement,
  - parallax speed,
  - z-index,
  - notes.

### Flow 3 — Generate individual layer

User selects one layer and clicks:

```txt
Generate Selected Layer
```

Output:

- transparent PNG-style layer,
- associated prompt,
- status,
- preview toggle.

### Flow 4 — Generate full set

User clicks:

```txt
Generate All Layers
```

Output:

- sequential generation jobs for each layer,
- progress/status per layer,
- all layers visible in preview when ready.

Do not parallelize all image jobs unless the current backend supports it safely.

### Flow 5 — Test parallax

User clicks:

```txt
Play/Test
```

The main preview animates horizontal scrolling with:

- a placeholder cube SVG or simple sprite,
- keyboard or auto-scroll test mode,
- layer scroll speeds applied,
- optional viewport size controls.

### Flow 6 — Export

User clicks:

```txt
Export
```

Output should include:

- layer images,
- manifest JSON,
- optionally prompt metadata.

First implementation can generate/download files individually if zip export is not already supported.

---

## Prompt modes

Do not use one universal prompt shape. Implement prompt generation by mode.

```ts
type ParallaxPromptMode =
  | "concept"
  | "layerPlan"
  | "singleLayer"
  | "seamlessFix"
  | "variant"
  | "styleMatch";
```

### Mode behavior

| Mode | Purpose | Output |
|---|---|---|
| `concept` | Create full composed scene | One complete background |
| `layerPlan` | Ask model or local logic to define layers | Text/JSON layer plan |
| `singleLayer` | Generate one independent layer | One layer image |
| `seamlessFix` | Repair horizontal tiling | Edited layer image |
| `variant` | Create matching alternate scene | New concept or layers |
| `styleMatch` | Adapt scene/layer to reference style | Concept or layer |

---

## Reference image handling

Make reference image sections conditional.

### Possible reference roles

```ts
type ParallaxReferenceRole =
  | "styleReference"
  | "conceptReference"
  | "layerReference"
  | "paletteReference";
```

Only include image role text when the user actually supplied that reference.

Examples:

If only a style reference exists:

```txt
REFERENCE IMAGE ROLES
Image 1: style reference. Match the visual style, palette, outline treatment, texture density, and mood.
```

If concept image and style reference exist:

```txt
REFERENCE IMAGE ROLES
Image 1: composed scene reference. Preserve scene identity, major composition, lighting, mood, and depth structure.
Image 2: style reference. Match palette, texture density, outline treatment, and rendering style.
```

If no references exist:

Do not include a reference image section.

---

## Data model

Add a parallax-specific state model. Adapt names to current conventions.

```ts
export type ParallaxArtStyle =
  | "pixel_art"
  | "hand_painted_2d"
  | "vector"
  | "storybook"
  | "anime_background"
  | "dark_fantasy_pixel"
  | "custom";

export type ParallaxPromptMode =
  | "concept"
  | "layerPlan"
  | "singleLayer"
  | "seamlessFix"
  | "variant"
  | "styleMatch";

export type ParallaxLayerKind =
  | "sky"
  | "far_background"
  | "distant_background"
  | "midground"
  | "near_background"
  | "foreground"
  | "atmosphere_overlay"
  | "animated_accent"
  | "custom";

export interface ParallaxLayerSpec {
  id: string;
  name: string;
  kind: ParallaxLayerKind;
  order: number;
  zIndex: number;
  parallaxSpeed: number;
  opacity: number;
  visible: boolean;
  locked?: boolean;

  contents: string[];
  exclusions: string[];

  transparent: boolean;
  seamlessHorizontal: boolean;
  seamlessVertical?: boolean;

  prompt?: string;
  negativePrompt?: string;

  imageUrl?: string;
  localPath?: string;
  width?: number;
  height?: number;

  status?: "idle" | "queued" | "generating" | "complete" | "error";
  error?: string;
}

export interface ParallaxProjectConfig {
  assetType: "parallax_background";

  title: string;
  sceneDescription: string;
  biome: string;
  mood: string;
  gameGenre: string;

  artStyle: ParallaxArtStyle;
  customStyleText?: string;
  palette: string;
  lighting: string;
  textureDensity: "low" | "medium" | "high";
  outlineStyle: "none" | "soft" | "clean" | "bold" | "pixel";

  aspectRatio: "16:9" | "3:1" | "4:1" | "custom";
  width: number;
  height: number;

  layerCount: number;
  layers: ParallaxLayerSpec[];

  noText: boolean;
  noCharacters: boolean;
  noUi: boolean;
  noWatermark: boolean;
  gameplayReadability: boolean;
  transparentLayers: boolean;
  seamlessHorizontal: boolean;

  references: {
    styleReferenceUrl?: string;
    conceptReferenceUrl?: string;
    paletteReferenceUrl?: string;
  };

  backend?: string;
  model?: string;
}
```

---

## Default layer presets

Add default presets for common parallax layouts.

### Six-layer default

```ts
const DEFAULT_PARALLAX_LAYERS: ParallaxLayerSpec[] = [
  {
    id: "sky",
    name: "Sky",
    kind: "sky",
    order: 0,
    zIndex: 0,
    parallaxSpeed: 0.05,
    opacity: 1,
    visible: true,
    contents: ["sky gradient", "moon or sun", "distant soft clouds"],
    exclusions: ["trees", "mountains", "ground", "characters", "UI", "text"],
    transparent: false,
    seamlessHorizontal: true
  },
  {
    id: "far-mountains",
    name: "Far Mountains / Skyline",
    kind: "far_background",
    order: 1,
    zIndex: 10,
    parallaxSpeed: 0.15,
    opacity: 1,
    visible: true,
    contents: ["far mountains", "distant skyline", "faint silhouettes"],
    exclusions: ["sky fill", "foreground objects", "playable ground", "characters"],
    transparent: true,
    seamlessHorizontal: true
  },
  {
    id: "distant-forest",
    name: "Distant Forest / Structures",
    kind: "distant_background",
    order: 2,
    zIndex: 20,
    parallaxSpeed: 0.3,
    opacity: 1,
    visible: true,
    contents: ["distant trees", "small ruins", "misty silhouettes"],
    exclusions: ["sky", "foreground", "large close objects", "characters"],
    transparent: true,
    seamlessHorizontal: true
  },
  {
    id: "midground",
    name: "Midground Landmarks",
    kind: "midground",
    order: 3,
    zIndex: 30,
    parallaxSpeed: 0.55,
    opacity: 1,
    visible: true,
    contents: ["large trees", "ruins", "boulders", "vines"],
    exclusions: ["sky", "foreground silhouettes", "characters", "UI"],
    transparent: true,
    seamlessHorizontal: true
  },
  {
    id: "near-background",
    name: "Near Background Terrain",
    kind: "near_background",
    order: 4,
    zIndex: 40,
    parallaxSpeed: 0.8,
    opacity: 1,
    visible: true,
    contents: ["bushes", "rocks", "roots", "mushrooms"],
    exclusions: ["playable collision tiles", "sky", "distant mountains", "characters"],
    transparent: true,
    seamlessHorizontal: true
  },
  {
    id: "foreground",
    name: "Foreground Occlusion",
    kind: "foreground",
    order: 5,
    zIndex: 50,
    parallaxSpeed: 1.15,
    opacity: 1,
    visible: true,
    contents: ["dark grass silhouettes", "hanging vines", "large leaves"],
    exclusions: ["sky", "background trees", "characters", "UI", "text"],
    transparent: true,
    seamlessHorizontal: true
  }
];
```

### Optional atmosphere layer

Allow the user to add:

```ts
{
  id: "atmosphere",
  name: "Fog / Particles Overlay",
  kind: "atmosphere_overlay",
  order: 6,
  zIndex: 60,
  parallaxSpeed: 0.2,
  opacity: 0.6,
  visible: true,
  contents: ["fog bands", "dust motes", "subtle light rays", "magical particles"],
  exclusions: ["trees", "rocks", "sky gradient", "characters", "text"],
  transparent: true,
  seamlessHorizontal: true
}
```

---

## Controls to expose

### Scene controls

- Scene description textarea
- Biome/location dropdown or text field
- Mood dropdown
- Time of day
- Weather/atmosphere
- Game genre/use case
- Gameplay readability toggle

Suggested biome presets:

```txt
Dark fantasy forest
Crystal cave
Desert ruins
Snowy mountain pass
Haunted swamp
Cyberpunk city
Cozy village outskirts
Ancient temple
Alien jungle
Ocean cliffs
```

Suggested moods:

```txt
Ethereal
Cozy
Ominous
Dreamlike
Mystical
Bright adventure
Gloomy
Twilight
Moonlit
Stormy
```

### Style controls

- Art style
- Custom style text
- Palette
- Lighting direction
- Outline style
- Texture density
- Pixel-art strictness toggle
- Reference image upload

Suggested style presets:

```txt
Crisp pixel art
Dark ethereal pixel art
Painterly pixel art
Hand-painted 2D
Vector storybook
Anime background
Gothic fantasy
Cozy RPG
```

### Technical controls

- Aspect ratio
- Width
- Height
- Layer count
- Horizontal seamless toggle
- Transparent layers toggle
- No text toggle
- No characters toggle
- No UI toggle
- No watermark toggle
- Avoid center focal object toggle
- Leave gameplay corridor toggle

### Layer controls

For each layer:

- visible toggle
- lock toggle
- name
- kind
- parallax speed slider
- opacity slider
- contents
- exclusions
- transparent toggle
- seamless toggle
- regenerate button
- edit prompt button
- download button

---

## Prompt builder requirements

Implement a parallax prompt builder separate from the sprite-sheet prompt builder.

Suggested file names, adapted to project structure:

```txt
src/features/parallax/prompts/buildParallaxPrompt.ts
src/features/parallax/prompts/parallaxPromptTemplates.ts
src/features/parallax/types.ts
src/features/parallax/defaults.ts
```

### Prompt builder signature

```ts
export interface BuildParallaxPromptInput {
  mode: ParallaxPromptMode;
  config: ParallaxProjectConfig;
  selectedLayerId?: string;
  variantInstructions?: string;
}

export interface BuiltParallaxPrompt {
  prompt: string;
  negativePrompt?: string;
  expectedOutput:
    | "concept_image"
    | "layer_plan_text"
    | "single_layer_image"
    | "seamless_layer_image"
    | "variant_image";
  wantsTransparency: boolean;
  wantsSeamlessHorizontal: boolean;
  suggestedOutputFormat: "png" | "webp" | "jpg";
}
```

### Global prompt rules

For all image modes, include:

```txt
No text, no labels, no watermark, no logos, no UI.
```

When `noCharacters` is true, include:

```txt
No characters, no player sprite, no enemies, no NPCs, no creatures.
```

For pixel art styles, include:

```txt
Crisp pixel art only. Clean silhouettes. Limited cohesive palette. No blur. No painterly smearing. No photorealistic texture. No anti-aliased soft edges.
```

For layer modes, include:

```txt
Objects must belong clearly to one depth plane.
Do not connect foreground objects to background objects.
Leave transparent gaps where other layers should show through.
Keep this layer independently usable.
```

### Concept prompt template

```txt
TASK
Create a wide 2D game background concept for a side-scrolling parallax scene.

SCENE
{sceneDescription}

VISUAL STYLE
{artStyleText}
Palette: {palette}
Lighting: {lighting}
Mood: {mood}

COMPOSITION
Ultra-wide horizontal composition.
Clear depth from foreground to far background.
No characters.
No UI.
No text.
No logo.
Leave a readable gameplay corridor in the lower third.
Keep important silhouettes away from the exact center.

PARALLAX DESIGN
Design the scene so it can be separated into these layers:
{layerList}

TECHNICAL CONSTRAINTS
Game-ready background concept.
Aspect ratio: {aspectRatio}
Crisp readable shapes.
Strong silhouette separation.
No merged foreground/background objects that would be impossible to separate.
No painterly blur unless explicitly part of atmospheric depth.
```

### Layer-plan prompt template

```txt
TASK
Analyze or design this scene as a layered parallax game background.

SCENE
{sceneDescription}

STYLE
{artStyleText}
Palette: {palette}
Mood: {mood}

OUTPUT FORMAT
Return a JSON layer plan only.
No markdown fences.

Each layer must include:
- id
- name
- kind
- order
- zIndex
- parallaxSpeed
- opacity
- contents
- exclusions
- transparent
- seamlessHorizontal
- notes

TARGET LAYER COUNT
{layerCount}

REQUIREMENTS
Use clear independent depth planes.
The sky layer may be opaque.
All non-sky layers should usually be transparent.
Most layers should be horizontally seamless for side-scrolling.
Do not include characters, UI, text, labels, logos, or watermarks.
```

### Single-layer prompt template

```txt
TASK
Create ONLY layer {order}: {name} from the parallax scene.

LAYER ROLE
This layer contains only:
{contents}

This layer must exclude:
{exclusions}

STYLE LOCK
Match the configured style:
{artStyleText}
Palette: {palette}
Lighting: {lighting}
Mood: {mood}

TRANSPARENCY / BACKGROUND
{transparentInstruction}

TILEABILITY
{seamlessInstruction}

GAME CONSTRAINTS
This must be usable as an independent 2D side-scrolling parallax PNG layer.
Keep edges clean.
Avoid anti-aliased halos.
Avoid cropped objects unless they intentionally continue offscreen.
Do not add text, labels, borders, watermark, UI, characters, enemies, or unrelated props.
```

### Seamless-fix prompt template

```txt
TASK
Make this parallax layer horizontally seamless for side-scrolling use.

PRESERVE
Preserve the exact art style, palette, lighting direction, object types, scale, transparency, and mood.

CHANGE ONLY
Change only the left and right edge continuity so the image can loop horizontally.

DO NOT CHANGE
Do not redesign the layer.
Do not add characters, enemies, UI, text, labels, logos, borders, or new focal landmarks.
Do not change the layer role.
Do not add background fill if this is a transparent layer.
```

### Variant prompt template

```txt
TASK
Create a matching parallax background variant.

BASE SCENE
{sceneDescription}

VARIANT INSTRUCTIONS
{variantInstructions}

PRESERVE
Preserve layer structure, approximate composition, gameplay readability, art style, palette family, and parallax usability.

CONSTRAINTS
No text, no labels, no watermark, no UI, no characters unless explicitly requested.
Keep the result suitable for the same layer pipeline and export format.
```

---

## Backend integration

Use the current app's image generation abstraction if one exists.

If the app has a provider concept, add parallax as a new request type rather than a separate hardcoded backend.

Suggested request shape:

```ts
export interface ImageGenerationRequest {
  assetType: "sprite_sheet" | "parallax_background";
  prompt: string;
  negativePrompt?: string;
  outputFormat?: "png" | "webp" | "jpg";
  background?: "transparent" | "opaque" | "auto";
  width?: number;
  height?: number;
  aspectRatio?: string;
  referenceImages?: Array<{
    url: string;
    role: string;
  }>;
  metadata?: Record<string, unknown>;
}
```

For transparent layers, where the backend supports it, set:

```ts
outputFormat: "png"
background: "transparent"
```

Do not rely on prompt text alone for transparency if the backend exposes a background/alpha option.

---

## Preview / playground

Add a simple preview component that visually stacks layers and simulates parallax movement.

Suggested component:

```txt
ParallaxPlayground
```

Behavior:

- Render layers in order.
- Each layer is absolutely positioned.
- On scroll simulation, offset each layer by `cameraX * parallaxSpeed`.
- Repeat horizontally if seamless.
- Show placeholder cube/player sprite in the gameplay corridor.
- Support play/pause auto-scroll.
- Support keyboard left/right movement if easy.
- Allow toggling layer visibility.

### Placeholder player

Use a simple inline SVG cube or small sprite.

Example concept:

```tsx
function PlaceholderPlayer() {
  return (
    <svg width="48" height="48" viewBox="0 0 48 48" aria-label="placeholder player">
      <rect x="10" y="10" width="28" height="28" rx="4" />
    </svg>
  );
}
```

Style it to be readable but non-final. This is only for testing background readability.

### Preview rendering note

If layers are generated at wide resolutions, use CSS background repeat for seamless test:

```css
.parallax-layer {
  position: absolute;
  inset: 0;
  background-repeat: repeat-x;
  background-size: auto 100%;
  will-change: transform;
}
```

If using `<img>`, duplicate the image side-by-side for repeat-x testing.

---

## Layer manifest

Add exportable metadata.

```ts
export interface ParallaxManifest {
  version: 1;
  assetType: "parallax_background";
  title: string;
  width: number;
  height: number;
  aspectRatio: string;
  createdAt: string;
  generator?: {
    provider?: string;
    model?: string;
  };
  scene: {
    description: string;
    biome: string;
    mood: string;
    artStyle: string;
    palette: string;
  };
  layers: Array<{
    id: string;
    name: string;
    file: string;
    kind: ParallaxLayerKind;
    order: number;
    zIndex: number;
    parallaxSpeed: number;
    opacity: number;
    width?: number;
    height?: number;
    transparent: boolean;
    seamlessHorizontal: boolean;
  }>;
  prompts?: Array<{
    layerId?: string;
    mode: ParallaxPromptMode;
    prompt: string;
    negativePrompt?: string;
  }>;
}
```

Example manifest:

```json
{
  "version": 1,
  "assetType": "parallax_background",
  "title": "dark_ethereal_forest",
  "width": 3072,
  "height": 1024,
  "aspectRatio": "3:1",
  "createdAt": "2026-04-25T00:00:00.000Z",
  "scene": {
    "description": "Ancient moonlit forest with twisting trees, violet fog, mossy ruins, distant mountains, glowing teal crystals, and hanging vines.",
    "biome": "dark fantasy forest",
    "mood": "ethereal",
    "artStyle": "dark_fantasy_pixel",
    "palette": "muted dark purple, blue-black, deep teal, moss green, moonlit highlights"
  },
  "layers": [
    {
      "id": "sky",
      "name": "Sky",
      "file": "00_sky.png",
      "kind": "sky",
      "order": 0,
      "zIndex": 0,
      "parallaxSpeed": 0.05,
      "opacity": 1,
      "transparent": false,
      "seamlessHorizontal": true
    },
    {
      "id": "far-mountains",
      "name": "Far Mountains / Skyline",
      "file": "01_far_mountains.png",
      "kind": "far_background",
      "order": 1,
      "zIndex": 10,
      "parallaxSpeed": 0.15,
      "opacity": 1,
      "transparent": true,
      "seamlessHorizontal": true
    }
  ]
}
```

---

## Suggested component/module breakdown

Adapt naming to the existing architecture.

```txt
src/features/parallax/
  components/
    ParallaxPage.tsx
    ParallaxToolbar.tsx
    ParallaxScenePanel.tsx
    ParallaxStylePanel.tsx
    ParallaxLayerPanel.tsx
    ParallaxLayerList.tsx
    ParallaxLayerCard.tsx
    ParallaxPlayground.tsx
    PlaceholderPlayer.tsx
    ParallaxPromptPreview.tsx
    ParallaxExportPanel.tsx
  prompts/
    buildParallaxPrompt.ts
    parallaxPromptTemplates.ts
  state/
    parallaxStore.ts
  utils/
    buildParallaxManifest.ts
    parallaxDefaults.ts
    parallaxLayerMath.ts
  types.ts
```

If the current project does not use feature folders, follow the current project style but keep parallax code grouped and discoverable.

---

## State management

Use the same state library/pattern as the current project.

If the app uses React local state only, start local to the parallax page.

If the app uses Zustand or similar, add a dedicated parallax store.

Suggested state actions:

```ts
setSceneField(field, value)
setStyleField(field, value)
setTechnicalField(field, value)

resetParallaxProject()
loadParallaxPreset(presetId)

addLayer(partialLayer)
updateLayer(layerId, patch)
removeLayer(layerId)
reorderLayer(layerId, newOrder)
toggleLayerVisibility(layerId)
setSelectedLayer(layerId)

buildPrompt(mode, layerId?)
generateConcept()
generateLayerPlan()
generateSelectedLayer(layerId)
generateAllLayers()
applySeamlessFix(layerId)

exportManifest()
```

Keep generation side effects isolated in actions/services, not spread across UI components.

---

## Minimum viable implementation

The MVP should include:

1. New navigation entry/button for Parallax Backgrounds.
2. New page/area with:
   - scene controls,
   - style controls,
   - layer list,
   - prompt preview,
   - generate buttons,
   - playground preview.
3. Default six-layer preset.
4. Prompt builder for:
   - concept,
   - layer plan,
   - selected layer,
   - seamless fix.
5. Layer preview stack with placeholder cube.
6. Manifest export.
7. No regression to sprite-sheet generation.

Actual backend generation can initially reuse the existing provider. If backend work is unclear, implement prompt generation and UI plumbing first, with a clean adapter point for generation.

---

## Implementation phases

### Phase 1 — Discovery

Codex should inspect project structure and identify:

- current route/page architecture,
- current generation flow,
- where prompt builder code lives,
- how generated images are stored/displayed,
- current UI component style,
- current export/download helpers.

Then write a brief internal implementation plan before coding.

### Phase 2 — Types and defaults

Add parallax types, defaults, and prompt templates.

No UI yet.

Acceptance:

- Types compile.
- Prompt builder can generate each prompt mode.
- Defaults produce valid layer specs.

### Phase 3 — New UI area

Add route or asset-mode entry.

Acceptance:

- User can navigate to Parallax Backgrounds.
- Existing sprite-sheet area still works.
- New area shows controls and default layers.

### Phase 4 — Prompt preview and generation buttons

Wire controls to prompt builder.

Acceptance:

- Prompt preview updates when controls change.
- Selected layer prompt includes only selected layer information.
- Reference image role section appears only when reference exists.
- Transparency/seamless instructions are conditional.

### Phase 5 — Playground

Add stacked layer preview.

Acceptance:

- Layers render in correct order.
- Visibility toggles work.
- Parallax speed affects movement.
- Placeholder cube/sprite appears in lower gameplay corridor.
- Auto-scroll can be played/paused.

### Phase 6 — Backend integration

Reuse existing image generation adapter.

Acceptance:

- Concept generation works if existing backend supports it.
- Selected-layer generation sends correct prompt/options.
- Transparent layer request uses PNG/transparent backend options where available.
- Errors show in the layer card or page status.

### Phase 7 — Export

Add manifest export and simple layer download.

Acceptance:

- Manifest JSON downloads.
- Manifest reflects current layer order, speeds, filenames, dimensions, style config, and prompts.
- No required image is omitted from the layer list.

---

## UI copy

Use direct labels.

Suggested buttons:

```txt
Generate Concept
Create Layer Plan
Generate Selected Layer
Generate All Layers
Fix Seam
Export Manifest
Download Layers
Reset Background
```

Suggested section headers:

```txt
Scene
Style
Technical
Layers
Prompt
Preview
Export
```

Suggested helper text:

```txt
Parallax backgrounds are generated as independent depth layers. Generate a concept first, then create or refine individual layers for clean scrolling.
```

Layer card microcopy:

```txt
Sky usually stays opaque. Most other layers should be transparent PNGs.
```

```txt
Seamless horizontal layers can repeat during side-scrolling.
```

---

## Visual style guidance for this app

Keep the new area consistent with the app, but lean into a clean asset-workbench feel.

Preferred direction:

- dark UI friendly,
- compact panels,
- strong preview area,
- clear layer chips/cards,
- obvious selected layer state,
- no clutter,
- useful prompt preview.

If the app already has a dark/ethereal visual language, use it. If not, keep styling minimal and consistent with existing components.

---

## Quality checks for generated prompts

Add lightweight unit tests if the project has test infrastructure.

Suggested prompt tests:

```ts
expect(conceptPrompt).toContain("PARALLAX DESIGN");
expect(conceptPrompt).toContain("No characters");
expect(layerPrompt).toContain("Create ONLY layer");
expect(layerPrompt).toContain("Transparent background");
expect(layerPrompt).not.toContain("Image 1").when(noReferenceProvided);
expect(layerPrompt).toContain("REFERENCE IMAGE ROLES").when(referenceProvided);
expect(seamPrompt).toContain("Change only the left and right edge continuity");
```

If no test setup exists, at least add a simple manual dev/debug route or console-safe builder output.

---

## Manual QA checklist

### Navigation

- [ ] New parallax entry is visible.
- [ ] Existing sprite-sheet workflow still works.
- [ ] Browser refresh on parallax route works if the app uses routing.

### Controls

- [ ] Changing scene fields updates prompt preview.
- [ ] Changing art style updates style text.
- [ ] Toggling transparent layers updates layer prompt.
- [ ] Toggling seamless updates layer prompt.
- [ ] Layer speeds can be edited.

### Prompt behavior

- [ ] Concept prompt describes full scene, not transparent layer output.
- [ ] Single-layer prompt asks for only one layer.
- [ ] Sky layer does not incorrectly demand transparency unless configured.
- [ ] Non-sky layers default to transparent.
- [ ] Style reference text appears only when a style image exists.
- [ ] Concept reference text appears only when a concept image exists.
- [ ] No sprite-sheet-specific wording appears, such as frame count, attack, walk cycle, row order, or cell grid.

### Preview

- [ ] Layers stack in order.
- [ ] Visibility toggles work.
- [ ] Placeholder cube/sprite remains readable.
- [ ] Auto-scroll visibly shows different parallax speeds.
- [ ] Foreground moves faster than distant background.

### Export

- [ ] Manifest JSON is valid.
- [ ] Manifest layer order matches UI.
- [ ] Manifest includes parallax speed and filenames.
- [ ] Prompt metadata is included or intentionally omitted behind a toggle.

---

## Non-goals for first pass

Do not spend time on these unless the app already has infrastructure for them:

- advanced image masking,
- manual layer painting,
- automatic segmentation of a generated concept into real transparent layers,
- zip export if not already supported,
- Phaser runtime integration,
- tiled map editor export,
- full animation timeline,
- complex physics/camera controls,
- layer inpainting UI,
- alpha-fringe cleanup algorithms,
- automatic edge seam detection.

Leave clean extension points for them.

---

## Future enhancements

### Better local-model support

Later, allow provider choices:

```txt
GPT-image-2
fal.ai
ComfyUI
Stable Diffusion WebUI / Forge
Local backend
```

### Layer quality tools

Add buttons:

```txt
Check Alpha
Check Seam
Check Gameplay Readability
Check Layer Separation
```

### Engine export presets

Add manifest export formats for:

```txt
Phaser
Godot
Unity
PixiJS
Generic JSON
```

### Animated layers

Support optional animated accent layers:

- fireflies,
- drifting leaves,
- rain,
- snow,
- birds,
- glowing particles.

### Concept-to-layer assist

Long-term feature:

1. Generate concept.
2. Ask model for layer plan.
3. Generate each layer independently using concept as visual reference.
4. Offer manual edits/regeneration per layer.

Do not promise automatic perfect segmentation in MVP.

---

## Example generated prompt from the app

```txt
TASK
Create ONLY layer 3: Midground Landmarks from the parallax scene.

LAYER ROLE
This layer contains only:
- large ancient tree trunks
- mossy stone ruins
- hanging vines
- scattered glowing teal crystals

This layer must exclude:
- sky
- moon
- far mountains
- distant forest silhouettes
- foreground black leaves
- fog overlay
- characters
- enemies
- UI
- text
- labels
- borders
- watermark

STYLE LOCK
Match the configured style:
Crisp dark ethereal pixel art for an indie metroidvania / RPG.
Palette: muted dark purple, blue-black, deep teal, moss green, moonlit highlights.
Lighting: cool moonlight from upper left with subtle teal magical glow.
Mood: ethereal and mysterious.

TRANSPARENCY / BACKGROUND
Transparent background.
No background fill.
No sky fill.
Leave transparent gaps where other layers should show through.

TILEABILITY
Horizontally seamless / loopable.
Left and right edges must connect naturally.
Avoid unique focal landmarks at the extreme left or right edge unless they tile cleanly.

GAME CONSTRAINTS
This must be usable as an independent 2D side-scrolling parallax PNG layer.
Keep edges clean.
Avoid anti-aliased halos.
Avoid cropped objects unless they intentionally continue offscreen.
Do not add text, labels, borders, watermark, UI, characters, enemies, or unrelated props.
```

---

## Final instruction to Codex

Implement this feature in small, reviewable commits or stages.

Prioritize correctness of separation:

- Sprite sheets remain sprite sheets.
- Parallax backgrounds get their own prompt modes, controls, layer data, preview, and export model.
- Shared UI/components are okay when genuinely generic.
- Avoid brittle conditional spaghetti in existing sprite-specific code.

When uncertain, choose the simpler route: a new parallax page with its own state and prompt builder.
