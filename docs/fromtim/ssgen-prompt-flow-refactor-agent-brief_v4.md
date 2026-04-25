# ssgen Prompt Flow Refactor — Coding Agent Brief v4

Project: `CerebralDev/ssgen`  
Local path: `P:\_WIP\2026\ssgen`  
Primary goal: improve sprite-sheet generation quality by restructuring generation into review-gated phases, replacing brittle static prompts with a composable, context-aware prompt guidance system, and adding first-class support for 4-frame, 6-frame, and 8-frame animations.

Revision note: v4 clarifies that sprite-sheet prompts are modular and conditional, adds an explicit Base / Walk Sheet Generation Contract, and defines exactly how the first walk sheets should be generated before downstream actions.

---

## 1. Core diagnosis

The current pipeline is doing too much too early.

It generates character → walk → jump → attack → idle in a mostly linear sequence, then later sheets inherit references from earlier sheets. This makes downstream actions vulnerable to upstream artifacts:

- A weak walk sheet poisons jump, attack, and idle.
- A jump sheet can leak jump posture into attack or idle.
- Attack and idle do not need jump references.
- Style guidance is appended after base prompts that already hard-code pixel art.
- Motion guidance is too generic and comes too late in the prompt.
- Biped-specific “right leg / left leg” language breaks animals, spiders, serpents, floating creatures, and abstract characters.
- Some aspect-ratio choices conflict with the declared 2x2 sprite sheet layout.
- Animation frame count is currently effectively hard-coded around 4 frames, which limits walk-cycle quality and makes slicing/export assumptions brittle.

The better model is:

1. Lock character/style.
2. Choose animation settings, including frame count and layout.
3. Generate walk bases only.
4. Review and regenerate walk bases until acceptable.
5. Approve walk bases.
6. Generate jump/attack/idle using only the approved references that are actually relevant.
7. Slice, preview, and export using the same sheet metadata used during generation.

---

## 2. Desired generation philosophy

Treat sprite generation as a controlled asset-production pipeline, not a one-shot prompt chain.

### Primary rules

- The locked character image is always the identity source.
- Style references are only for style, palette, rendering treatment, texture, and finish.
- Walk sheets are the motion/camera/scale anchors.
- Jump sheets should not be used as references for attack or idle.
- Attack sheets can use a reviewed attack anchor to keep attack type/effects consistent.
- Prompt text should not assume pixel art unless the selected style is pixel art.
- Prompt text should not assume biped anatomy unless the character topology is biped.
- Animation frame count must be known by the prompt builder, grid defaults, slicing controls, sandbox playback, and export system.
- Every generated sheet should record the exact prompt, reference roles, frame count, layout, and provider settings used.

---

## 3. New major requirement — selectable animation frame count

Add support for:

```ts
type AnimationFrameCount = 4 | 6 | 8;
```

This should be available throughout sprite generation.

### Why this matters

4-frame animation is fast and simple, but can feel stiff.

6-frame animation gives a better balance for walk cycles and creature motion without making the sheet too large.

8-frame animation is better for polished walk cycles, spiders, quadrupeds, serpents, wing beats, and fluid attacks, but increases prompt complexity and the chance of generation/grid mistakes.

### Recommended defaults

```ts
const DEFAULT_FRAME_COUNTS: Record<SpriteAction, AnimationFrameCount> = {
  walk: 6,
  idle: 4,
  jump: 4,
  attack: 6,
};
```

Optional advanced defaults:

```ts
const TOPOLOGY_FRAME_COUNT_SUGGESTIONS: Partial<Record<MotionTopology, Partial<Record<SpriteAction, AnimationFrameCount>>>> = {
  biped: {
    walk: 6,
    attack: 6,
  },
  quadruped: {
    walk: 8,
    attack: 6,
  },
  arachnid: {
    walk: 8,
    idle: 4,
    attack: 6,
  },
  insectoid: {
    walk: 8,
  },
  serpent: {
    walk: 8,
    idle: 6,
  },
  flying: {
    walk: 6, // interpreted as fly/wing cycle if topology is flying
    idle: 6,
    attack: 6,
  },
  floating: {
    walk: 4,
    idle: 6,
  },
};
```

### UI recommendation

Expose frame count as:

1. Global default frame count.
2. Per-action override.

Suggested UI:

```txt
Animation frames
[ Global default: 4 / 6 / 8 ]

Per-action overrides:
Walk:   Auto / 4 / 6 / 8
Idle:   Auto / 4 / 6 / 8
Jump:   Auto / 4 / 6 / 8
Attack: Auto / 4 / 6 / 8
```

“Auto” means use topology/action suggestions.

---

## 4. Frame count must affect more than prompting

Do not implement frame count as a text-only prompt variable.

It must flow through:

```txt
UI setting
→ prompt builder
→ generation route
→ generated sprite metadata
→ grid/slicing defaults
→ manual slicing controls
→ sandbox playback
→ export frame naming
→ export settings JSON / prompt ledger
```

Suggested shared metadata:

```ts
export type AnimationFrameCount = 4 | 6 | 8;
export type SheetLayoutId = "2x2" | "3x2" | "4x2" | "4x1" | "8x1";

export interface AnimationSheetSpec {
  action: SpriteAction;
  frameCount: AnimationFrameCount;
  layout: SheetLayoutId;
  cols: number;
  rows: number;
  aspectRatio: AspectRatio;
  playbackFps: number;
}
```

---

## 5. Recommended frame layouts

### Safe default layouts

```ts
const FRAME_COUNT_LAYOUTS: Record<AnimationFrameCount, AnimationSheetSpecDefaults> = {
  4: {
    layout: "2x2",
    cols: 2,
    rows: 2,
    aspectRatio: "1:1",
  },
  6: {
    layout: "3x2",
    cols: 3,
    rows: 2,
    aspectRatio: "16:9",
  },
  8: {
    layout: "4x2",
    cols: 4,
    rows: 2,
    aspectRatio: "16:9",
  },
};
```

### Why this layout set

- `2x2` is ideal for 4 frames.
- `3x2` is natural for 6 frames.
- `4x2` is natural for 8 frames.
- Horizontal-first reading order is easier for prompt clarity and animation playback.
- `16:9` is not mathematically exact for `3x2` or `4x2`, but it gives enough horizontal room for most generators while staying supported by the existing aspect-ratio abstraction.
- For maximum slicing accuracy, use metadata-driven slicing rather than relying on exact image aspect ratio.

### Optional advanced layouts

Later, add:

```ts
4 frames: "4x1" horizontal strip
6 frames: "6x1" horizontal strip
8 frames: "8x1" horizontal strip
```

But do not make strip mode the first implementation unless frame extraction and export are already robust.

For now, prefer grid sheets:

```txt
4 frames = 2 columns x 2 rows
6 frames = 3 columns x 2 rows
8 frames = 4 columns x 2 rows
```

---

## 6. Phase 0 — Character, style, and animation contracts

Before sprite generation, create reusable contracts.

```ts
interface CharacterLock {
  imageUrl: string;
  identityNotes?: string;
  speciesOrBodyType?: string;
  topology:
    | "biped"
    | "quadruped"
    | "arachnid"
    | "insectoid"
    | "serpent"
    | "flying"
    | "floating"
    | "mechanical"
    | "abstract";
}

interface StyleContract {
  medium:
    | "pixel-art"
    | "cartoon"
    | "anime"
    | "storybook"
    | "3d-game-asset"
    | "low-poly"
    | "comic-book"
    | "custom";
  prompt: string;
  technicalRules?: string;
  styleReferenceUrls: string[];
}

interface SheetContract {
  mode: "side-scroller" | "isometric";
  directions: "4-way" | "8-way";
  frameCount: AnimationFrameCount;
  layout: SheetLayoutId;
  cols: number;
  rows: number;
  backgroundMode: "solid-matte" | "transparent";
  playbackFps: number;
}
```

### Important style rule

Do not put “pixel art,” “32-bit,” “16-bit,” “8-bit,” or “crisp pixels” inside generic action prompts.

Those belong only in pixel-art style presets.

If the user chooses cartoon, anime, storybook, 3D, low-poly, or custom, the prompt should not accidentally reintroduce pixel art.

---

## 7. Phase 1 — Walk bases only

Generate only walk sheets first.

### Side-scroller

Generate:

```txt
walk-right
```

Optional:

```txt
walk-left
```

Usually mirror left from right unless the character is meaningfully asymmetrical.

### Isometric 4-way

Generate:

```txt
walk-S
walk-N
walk-E
walk-W mirrored from E unless asymmetry mode is enabled
```

### Isometric 8-way

Generate:

```txt
walk-S
walk-N
walk-E
walk-SE
walk-NE
walk-W  mirrored from E
walk-SW mirrored from SE
walk-NW mirrored from NE
```

Then stop.

Do not proceed to jump, attack, idle, background extraction, or export until the walk bases are reviewed.

### Review state

```ts
interface SpriteReviewState {
  id: string;
  action: SpriteAction;
  direction?: IsoDirection;
  url: string | null;
  frameCount: AnimationFrameCount;
  layout: SheetLayoutId;
  cols: number;
  rows: number;
  reviewStatus: "pending" | "approved" | "needs-regen" | "rejected";
  regenReasons: string[];
  approvedAt?: string;
}
```

Suggested regen reason chips:

```ts
const REGEN_REASONS = [
  "wrong direction",
  "weak motion",
  "too stiff",
  "too much deformation",
  "only two legs moving",
  "identity drift",
  "style drift",
  "bad grid",
  "bad background",
  "bad scale",
  "duplicated poses",
  "frames not looping",
  "wrong frame count",
  "incorrect grid layout",
  "missing frames",
  "extra frames",
];
```

---

---

## 7A. Base / Walk Sheet Generation Contract

This is the most important generation step in the sprite pipeline.

Base walk sheets are the first approved animation assets. They become the camera, scale, direction, style, and motion anchors for all later jump, attack, and idle sheets.

A base walk sheet is not a derived sheet. It should not reference jump, attack, idle, previous failed outputs, or unapproved sheets.

### Base walk purpose

A base walk sheet should establish:

```txt
- character identity preservation
- selected art style
- camera angle
- facing direction
- sprite scale
- cell spacing
- frame count
- animation readability
- topology-appropriate locomotion
- clean slicing layout
```

### Base walk inputs

Base walk generation should use:

```txt
Required:
- locked character image

Optional:
- style reference images
- custom style text
- motion topology
- user motion guidance
- selected frame count: 4 / 6 / 8
- selected movement mode: side-scroller / isometric 4-way / isometric 8-way
```

Base walk generation should not use:

```txt
- walk-base reference
- jump sheet
- attack sheet
- idle sheet
- attack anchor
- background/map image
- previous bad generations unless doing a targeted regen and explicitly marked as prior-output/problem reference
```

### Base walk reference roles

For a normal base walk generation with no style reference:

```txt
REFERENCE IMAGE ROLES
Image 1: identity-lock. Preserve this character's identity, silhouette, colors, anatomy, proportions, outfit, markings, and face/head design.
```

For a normal base walk generation with one style reference:

```txt
REFERENCE IMAGE ROLES
Image 1: identity-lock. Preserve this character's identity, silhouette, colors, anatomy, proportions, outfit, markings, and face/head design.
Image 2: style-reference. Use this only for rendering style, color palette, line treatment, texture, and finish. Do not copy the subject, pose, or character identity from this image.
```

For multiple style references:

```txt
REFERENCE IMAGE ROLES
Image 1: identity-lock. Preserve this character's identity, silhouette, colors, anatomy, proportions, outfit, markings, and face/head design.
Image 2: style-reference. Use this only for rendering style, color palette, line treatment, texture, and finish. Do not copy the subject, pose, or character identity from this image.
Image 3: style-reference. Use this only for rendering style, color palette, line treatment, texture, and finish. Do not copy the subject, pose, or character identity from this image.
```

Image numbers must be generated dynamically from actual references.

Do not mention style-reference images if none exist.

Do not mention walk-base images during base walk generation.

### Base walk generation order

#### Side-scroller

Generate:

```txt
walk-right
```

Optional:

```txt
walk-left
```

Recommended default:

```txt
Generate right-facing walk.
Mirror left-facing walk from right-facing walk unless asymmetry mode is enabled.
```

Use asymmetry mode when the character has important one-sided details:

```txt
- shield on one arm
- weapon held on one side
- one wing
- asymmetrical hair/hat/cloak
- different left/right markings
- UI needs true left/right drawings
```

#### Isometric 4-way

Generate:

```txt
walk-S
walk-N
walk-E
```

Then create:

```txt
walk-W by mirroring walk-E
```

Unless asymmetry mode is enabled.

#### Isometric 8-way

Generate:

```txt
walk-S
walk-N
walk-E
walk-SE
walk-NE
```

Then create:

```txt
walk-W  by mirroring walk-E
walk-SW by mirroring walk-SE
walk-NW by mirroring walk-NE
```

Unless asymmetry mode is enabled.

### Base walk direction contracts

#### Side-scroller right

```txt
CAMERA / DIRECTION CONTRACT
Side-scroller game view.
The character is shown in side profile facing RIGHT.
The character's face/chest/front direction points toward the right edge of the image.
Keep the same side-profile camera angle in every frame.
```

#### Isometric south / down

```txt
CAMERA / DIRECTION CONTRACT
Top-down isometric RPG perspective, 3/4 overhead view.
The character is facing SOUTH / DOWN, toward the viewer.
We see the front of the character.
Keep the same camera angle in every frame.
```

#### Isometric north / up

```txt
CAMERA / DIRECTION CONTRACT
Top-down isometric RPG perspective, 3/4 overhead view.
The character is facing NORTH / UP, away from the viewer.
We see the back of the character.
Keep the same camera angle in every frame.
Do not rotate the character between frames.
```

#### Isometric east / right

```txt
CAMERA / DIRECTION CONTRACT
Top-down isometric RPG perspective, 3/4 overhead view.
The character is facing EAST / RIGHT.
We see the right-facing side angle of the character.
Keep the same camera angle in every frame.
```

#### Isometric southeast / down-right

```txt
CAMERA / DIRECTION CONTRACT
Top-down isometric RPG perspective, 3/4 overhead view.
The character is facing SOUTHEAST / DOWN-RIGHT.
We see the front-right diagonal angle of the character.
Keep the same camera angle in every frame.
```

#### Isometric northeast / up-right

```txt
CAMERA / DIRECTION CONTRACT
Top-down isometric RPG perspective, 3/4 overhead view.
The character is facing NORTHEAST / UP-RIGHT.
We see the back-right diagonal angle of the character.
Keep the same camera angle in every frame.
```

### Base walk sheet contract

Use selected frame count.

```txt
SHEET CONTRACT
Output one clean walk-cycle sprite sheet.
Use exactly [FRAME_COUNT] frames.
Arrange them in a [COLS] columns x [ROWS] rows grid.
Every frame uses the same cell size.
Read frames left-to-right across the top row, then left-to-right across the bottom row.
Keep the character centered inside each cell.
No labels, text, borders, watermarks, UI, or decorative framing.
Use a plain removable matte background unless transparent output is explicitly requested.
```

Recommended layouts:

```txt
4 frames = 2 columns x 2 rows
6 frames = 3 columns x 2 rows
8 frames = 4 columns x 2 rows
```

### Base walk motion contract

The base walk must use topology-aware locomotion.

Do not use hard-coded biped language unless topology is biped.

Use this general rule:

```txt
The animation should read as a looping locomotion cycle.
The character should appear to move through a complete gait cycle while staying centered in each cell.
Each frame should be visibly different.
The final frame should lead naturally back into frame 1.
Do not duplicate poses.
Do not change the character's design between frames.
```

Then add topology-specific motion guidance.

Examples:

```txt
Biped:
Use alternating leg and arm motion. The feet, hips, shoulders, and arms should change clearly between frames.

Quadruped:
Use a four-legged gait with alternating support pairs. Show visible movement in all four legs across the cycle.

Arachnid:
Use an eight-legged crawling gait. Multiple legs on both sides should move in staggered alternating groups. Avoid making only two legs move.

Serpent:
No legs. Animate a slithering body wave. The body curve should shift through the cycle while the head direction stays consistent.

Flying:
Use a wing/body flight cycle instead of walking. Show downstroke, transition, upstroke, and glide/recovery.

Floating:
Use a hovering locomotion loop with body bob, trailing details, and subtle squash/stretch. Do not invent walking legs unless already present.
```

### Base walk prompt builder

Add a specific build path for base walk prompts.

```ts
interface BuildBaseWalkPromptInput {
  gameMode: GameMode;
  direction: IsoDirection | "side-right" | "side-left";
  frameCount: AnimationFrameCount;
  layout: SheetLayoutId;
  cols: number;
  rows: number;
  motionTopology: MotionTopology;
  style: StyleContract;
  identityImageUrl: string;
  styleReferenceUrls: string[];
  userMotionGuidance?: string;
  regenGuidance?: string;
}

function buildBaseWalkPrompt(input: BuildBaseWalkPromptInput): PromptBuildOutput {
  const references: ReferenceImageRole[] = [
    {
      url: input.identityImageUrl,
      role: "identity-lock",
      instruction:
        "Preserve this character's identity, silhouette, colors, anatomy, proportions, outfit, markings, and face/head design.",
    },
    ...input.styleReferenceUrls.map((url) => ({
      url,
      role: "style-reference" as const,
      instruction:
        "Use this only for rendering style, color palette, line treatment, texture, and finish. Do not copy the subject, pose, or character identity from this image.",
    })),
  ].filter((ref) => Boolean(ref.url?.trim()));

  return buildSpritePrompt({
    gameMode: input.gameMode,
    action: "walk",
    direction: isIsoDirection(input.direction) ? input.direction : undefined,
    sideScrollerFacing: input.direction === "side-left" ? "left" : "right",
    motionTopology: input.motionTopology,
    style: input.style,
    sheet: {
      frameCount: input.frameCount,
      layout: input.layout,
      cols: input.cols,
      rows: input.rows,
      backgroundMode: "solid-matte",
    },
    userMotionGuidance: input.userMotionGuidance,
    regenGuidance: input.regenGuidance,
    references,
  });
}
```

### Base walk prompt example — no style reference

```txt
TASK
Create a 6-frame walk-cycle sprite sheet for the referenced character in the selected visual style.

REFERENCE IMAGE ROLES
Image 1: identity-lock. Preserve this character's identity, silhouette, colors, anatomy, proportions, outfit, markings, and face/head design.

STYLE CONTRACT
Render in this selected style:
[STYLE_PROMPT]

Do not introduce another art medium or style. If the selected style is not pixel art, do not render pixel art.

CAMERA / DIRECTION CONTRACT
Side-scroller game view.
The character is shown in side profile facing RIGHT.
The character's face/chest/front direction points toward the right edge of the image.
Keep the same side-profile camera angle in every frame.

SHEET CONTRACT
Output one clean walk-cycle sprite sheet.
Use exactly 6 frames.
Arrange them in a 3 columns x 2 rows grid.
Every frame uses the same cell size.
Read frames left-to-right across the top row, then left-to-right across the bottom row.
Keep the character centered inside each cell.
No labels, text, borders, watermarks, UI, or decorative framing.
Use a plain removable matte background unless transparent output is explicitly requested.

MOTION CONTRACT
The animation should read as a looping locomotion cycle.
The character should appear to move through a complete gait cycle while staying centered in each cell.
Each frame should be visibly different.
The final frame should lead naturally back into frame 1.
Do not duplicate poses.
Do not change the character's design between frames.

[TOPOLOGY-SPECIFIC MOTION GUIDANCE]

FRAME PLAN
[FRAME-COUNT-SPECIFIC WALK FRAME PLAN]

QUALITY RULES
All frames must show the same character, same scale, same camera angle, same style.
Frames must be visibly different enough to animate.
Avoid duplicated poses.
Avoid changing costume, species, colors, face, markings, or body plan.
```

### Base walk review criteria

A base walk sheet should not be approved unless:

```txt
- expected frame count is present
- expected grid layout is present
- direction/facing is correct
- camera angle is stable
- character identity is preserved
- style is correct
- frames are visibly different
- animation appears loopable
- topology-specific locomotion is represented
- sprite scale is consistent across cells
- no labels/text/borders/watermarks
- background is removable or transparent as requested
```

### Base walk failure reasons

Add these to regen chips:

```txt
wrong direction
wrong camera angle
missing frames
extra frames
incorrect grid layout
duplicated poses
motion too stiff
motion too chaotic
not loopable
identity drift
style drift
scale drift
only two legs moving
wrong locomotion type
sprite touches cell edge
bad background
```

### Base walk regen rule

A base walk regen should keep the same:

```txt
- character identity image
- selected style
- direction
- frame count
- grid layout
- motion topology
```

Only the failed qualities should change.

Example regen correction:

```txt
REGEN CORRECTION
Fix the following issues while preserving the locked character and selected style:
- only two legs are moving
- frames are too similar
- expected 8 frames in a 4 columns x 2 rows grid

Keep exactly 8 frames.
Keep the same south-facing isometric camera angle.
Use an eight-legged crawling gait with staggered leg groups.
Do not redesign the character.
```


## 8. Phase 2 — Derived action sheets

Only after Phase 1 approval, generate the other actions.

### Reference policy

| Action | References |
|---|---|
| `walk` | locked character + style refs |
| `jump` | locked character + same-direction approved walk + style refs |
| `attack` | locked character + same-direction approved walk + optional approved attack anchor + style refs |
| `idle` | locked character + nearest approved walk direction + style refs |
| `background/map` | locked character + style refs, not action sheets |

### Explicitly remove

Do not use jump sheets as references for:

```txt
attack
idle
```

Jump poses are high-motion and can contaminate silhouette, posture, scale, and idle/attack readability.

---

## 9. Attack anchor workflow

For attack consistency, generate one attack anchor first.

### Side-scroller

Generate:

```txt
attack-right
```

Review it.

Once approved, use it as the attack-style anchor for optional mirrored/left-facing or additional variants.

### Isometric

Generate one canonical direction first:

```txt
attack-S
```

Then review and approve it.

For other directions, optionally include `attack-S` as:

```txt
Reference role: attack-anchor
Instruction: use this only for attack type, weapon/effect concept, timing, and visual motif. Do not copy the camera angle or pose directly.
```

This preserves the attack style without involving jump sheets.

---

## 10. Prompt system redesign

Create a new prompt builder instead of relying on long static constants.

Suggested file:

```txt
app/lib/sprite-prompt-system.ts
```

### Types

```ts
export type GameMode = "side-scroller" | "isometric";

export type SpriteAction = "walk" | "jump" | "attack" | "idle";

export type IsoDirection = "N" | "NE" | "E" | "SE" | "S" | "SW" | "W" | "NW";

export type AnimationFrameCount = 4 | 6 | 8;

export type SheetLayoutId = "2x2" | "3x2" | "4x2" | "4x1" | "6x1" | "8x1";

export type MotionTopology =
  | "biped"
  | "quadruped"
  | "arachnid"
  | "insectoid"
  | "serpent"
  | "flying"
  | "floating"
  | "mechanical"
  | "abstract";

export interface StyleContract {
  prompt: string;
  isPixelArt: boolean;
  customStyle?: string;
}

export interface SheetContract {
  frameCount: AnimationFrameCount;
  layout: SheetLayoutId;
  cols: number;
  rows: number;
  backgroundMode: "solid-matte" | "transparent";
}

export interface ReferenceImageRole {
  url: string;
  role:
    | "identity-lock"
    | "style-reference"
    | "walk-base"
    | "attack-anchor";
  instruction: string;
}

export interface PromptBuildInput {
  gameMode: GameMode;
  action: SpriteAction;
  direction?: IsoDirection;
  sideScrollerFacing?: "right" | "left";
  motionTopology: MotionTopology;
  motionStyle?: string;
  style: StyleContract;
  sheet: SheetContract;
  attackPromptModifier?: string;
  userMotionGuidance?: string;
  regenGuidance?: string;
  references: ReferenceImageRole[];
}

export interface PromptBuildOutput {
  prompt: string;
  imageUrls: string[];
  sheet: SheetContract;
}
```

### Main builder

```ts
export function buildSpritePrompt(input: PromptBuildInput): PromptBuildOutput {
  const imageUrls = input.references.map((ref) => ref.url);

  const sections = [
    buildTaskSection(input),
    buildReferenceRoleSection(input.references),
    buildStyleSection(input.style),
    buildCameraDirectionSection(input),
    buildSheetSection(input.sheet),
    buildMotionSection(input),
    buildFramePlanSection(input),
    buildQualityRulesSection(input),
    buildOptionalRegenSection(input.regenGuidance),
  ].filter(Boolean);

  return {
    prompt: sections.join("\n\n"),
    imageUrls,
    sheet: input.sheet,
  };
}
```

---

## 11. Prompt builder scope and conditional section structure

Important correction: this section applies to **sprite-sheet animation prompts only**.

It should **not** be used for character candidate generation, character style conversion, backgrounds, maps, cut-outs, frame extraction, or export metadata generation.

Character generation should keep its own prompt builder because it has a different goal:

```txt
Generate or restyle one full-body character candidate.
Center the character.
Use the selected visual style.
Keep the character suitable for later animation.
Do not request sprite-sheet frames, animation phases, frame counts, grids, or walk-cycle references.
```

Sprite-sheet prompts should use a **modular shape**, but sections and image-role lines must be included only when applicable.

Do not hard-code `Image 2` or `Images 3+`.

Image numbering must be generated dynamically after filtering the actual reference list.

### Correct mental model

```txt
Every sprite-sheet prompt should be assembled from optional sections.

Include a section only when that generation actually needs it.

Include a reference-image line only when that image exists.

Assign image numbers after filtering empty/missing references.
```

### Sprite prompt skeleton

```txt
TASK
Create a [FRAME_COUNT]-frame [ACTION] sprite sheet for the referenced character in the selected visual style.

REFERENCE IMAGE ROLES
[DYNAMICALLY GENERATED FROM ACTUAL REFERENCES ONLY]

STYLE CONTRACT
Render in this selected style:
[STYLE_PROMPT]

Do not introduce another art medium or style. If the selected style is not pixel art, do not render pixel art.

CAMERA / DIRECTION CONTRACT
[DIRECTION AND CAMERA RULES]

SHEET CONTRACT
Output one clean sprite sheet.
Use exactly [FRAME_COUNT] frames.
Arrange them in a [COLS] columns x [ROWS] rows grid.
Every frame uses the same cell size.
Read frames left-to-right across the top row, then left-to-right across the bottom row.
Keep the character centered inside each cell.
No labels, text, borders, watermarks, UI, or decorative framing.
Use a plain removable matte background unless transparent output is explicitly requested.

MOTION CONTRACT
[TOPOLOGY-SPECIFIC MOTION GUIDANCE]

FRAME PLAN
[FRAME_COUNT-SPECIFIC FRAME PLAN]

QUALITY RULES
All frames must show the same character, same scale, same camera angle, same style.
Frames must be visibly different enough to animate.
Avoid duplicated poses.
Avoid changing costume, species, colors, face, or body plan.
```

### Reference image examples

#### Walk base generation with no style reference

Use only the locked character image.

```txt
REFERENCE IMAGE ROLES
Image 1: identity-lock. Preserve this character's identity, silhouette, colors, anatomy, proportions, outfit, markings, and face/head design.
```

#### Walk base generation with one style reference

Use locked character image + style reference.

```txt
REFERENCE IMAGE ROLES
Image 1: identity-lock. Preserve this character's identity, silhouette, colors, anatomy, proportions, outfit, markings, and face/head design.
Image 2: style-reference. Use this only for rendering style, color palette, line treatment, texture, and finish. Do not copy the subject, pose, or character identity from this image.
```

#### Jump generation after walk approval, no style reference

Use locked character image + approved same-direction walk sheet.

```txt
REFERENCE IMAGE ROLES
Image 1: identity-lock. Preserve this character's identity, silhouette, colors, anatomy, proportions, outfit, markings, and face/head design.
Image 2: walk-base. Use this approved walk sheet only for scale, camera angle, direction, frame spacing, and animation readability.
```

#### Attack generation with walk base, attack anchor, and style reference

```txt
REFERENCE IMAGE ROLES
Image 1: identity-lock. Preserve this character's identity, silhouette, colors, anatomy, proportions, outfit, markings, and face/head design.
Image 2: walk-base. Use this approved walk sheet only for scale, camera angle, direction, frame spacing, and animation readability.
Image 3: attack-anchor. Use this only for attack type, weapon/effect concept, timing, and visual motif. Do not copy its camera angle unless it matches the requested direction.
Image 4: style-reference. Use this only for rendering style, color palette, line treatment, texture, and finish. Do not copy the subject, pose, or character identity from this image.
```

### Conditional section rules

```ts
function buildReferenceRoleSection(references: ReferenceImageRole[]): string {
  const activeReferences = references.filter((ref) => Boolean(ref.url?.trim()));

  if (activeReferences.length === 0) {
    return "";
  }

  const lines = activeReferences.map((ref, index) => {
    return `Image ${index + 1}: ${ref.role}. ${ref.instruction}`;
  });

  return ["REFERENCE IMAGE ROLES", ...lines].join("\n");
}
```

### Required behavior by generation type

| Generation type | Uses sprite skeleton? | References |
|---|---:|---|
| Text-to-image character candidate | No | optional style refs only |
| Image-to-image character restyle | No | source character image + optional style refs |
| Walk sprite sheet | Yes | locked character + optional style refs |
| Jump sprite sheet | Yes | locked character + approved same-direction walk + optional style refs |
| Attack anchor sprite sheet | Yes | locked character + approved same-direction walk + optional style refs |
| Other attack directions | Yes | locked character + approved same-direction walk + optional approved attack anchor + optional style refs |
| Idle sprite sheet | Yes | locked character + nearest approved walk + optional style refs |
| Background/map | No | locked character + optional style refs/background refs |
| Cutout/frame extraction/export | No | no generation prompt |

### Implementation note

The wording “every prompt should use this shape” is too broad and should not be implemented literally.

Use:

```txt
Every sprite-sheet animation prompt should be assembled from these optional sections.
```

Do not use:

```txt
Every prompt should use this shape.
```

---

## 12. Frame-count-specific prompt sections

## 4-frame walk cycle

Use when the user chooses speed/simplicity.

```txt
FRAME PLAN
Frame 1: contact pose — body weight clearly settled into the stride.
Frame 2: passing / transfer pose — body shifts forward, appendages reposition.
Frame 3: opposite contact pose — silhouette clearly differs from frame 1.
Frame 4: recovery pose — returns naturally toward frame 1 for a smooth loop.
```

## 6-frame walk cycle

Use as the recommended default for most characters.

```txt
FRAME PLAN
Frame 1: first contact pose — stride or movement begins, weight clearly planted.
Frame 2: first transfer pose — body shifts forward, appendages begin repositioning.
Frame 3: first passing pose — limbs/appendages pass through the midpoint of the motion.
Frame 4: opposite contact pose — opposite stride or movement extreme, clearly different from frame 1.
Frame 5: second transfer pose — body continues forward, appendages reset.
Frame 6: recovery / loop return pose — returns naturally toward frame 1.
```

## 8-frame walk cycle

Use for polished movement, animals, spiders, serpents, winged/floating creatures, or anything where 4 frames feels too stiff.

```txt
FRAME PLAN
Frame 1: contact pose A — movement begins, weight or leading motion clearly established.
Frame 2: low / compression / transfer pose — body shifts and appendages begin moving.
Frame 3: passing pose A — appendages pass through the midpoint of the cycle.
Frame 4: lift / extension pose — body reaches an intermediate motion extreme.
Frame 5: contact pose B — opposite contact or opposite body-wave extreme.
Frame 6: transfer pose B — body shifts through the second half of the cycle.
Frame 7: passing pose B — appendages or body wave pass through the midpoint again.
Frame 8: recovery / loop return pose — returns naturally toward frame 1 without duplicating it exactly.
```

---

## 13. Frame-count-specific idle plans

## 4-frame idle

```txt
FRAME PLAN
Frame 1: neutral relaxed pose.
Frame 2: subtle inhale / lift / small motion.
Frame 3: peak of idle motion.
Frame 4: exhale / settle back toward frame 1.
```

## 6-frame idle

```txt
FRAME PLAN
Frame 1: neutral relaxed pose.
Frame 2: slight inhale or upward drift.
Frame 3: fuller inhale / small secondary motion.
Frame 4: peak of idle motion.
Frame 5: exhale / settle.
Frame 6: near-neutral loop return, not identical to frame 1.
```

## 8-frame idle

```txt
FRAME PLAN
Frame 1: neutral relaxed pose.
Frame 2: slight inhale, lift, sway, or hover shift.
Frame 3: continued inhale or secondary motion.
Frame 4: peak of upward/sway motion.
Frame 5: hold / subtle overshoot.
Frame 6: exhale / downward settle begins.
Frame 7: continued settle with secondary motion.
Frame 8: near-neutral loop return, ready to cycle into frame 1.
```

---

## 14. Frame-count-specific jump plans

Jump is often fine at 4 frames. 6 or 8 frames can work but may make the model compress too much action into one sheet.

### Recommendation

```ts
jump: 4 by default
jump: 6 optional
jump: 8 advanced / experimental
```

## 4-frame jump

```txt
FRAME PLAN
Frame 1: crouch / anticipation.
Frame 2: takeoff / rising.
Frame 3: apex / peak.
Frame 4: landing / recovery.
```

## 6-frame jump

```txt
FRAME PLAN
Frame 1: anticipation / crouch.
Frame 2: takeoff, body pushing upward.
Frame 3: rising, body airborne.
Frame 4: apex / peak hang.
Frame 5: falling / descent.
Frame 6: landing / recovery toward ready pose.
```

## 8-frame jump

```txt
FRAME PLAN
Frame 1: neutral-to-crouch anticipation.
Frame 2: deepest crouch / compressed anticipation.
Frame 3: takeoff, body launching upward.
Frame 4: rising, limbs/appendages lifted.
Frame 5: apex / peak hang.
Frame 6: falling / descent.
Frame 7: landing impact / compression.
Frame 8: recovery toward ready pose.
```

---

## 15. Frame-count-specific attack plans

## 4-frame attack

```txt
FRAME PLAN
Frame 1: wind-up / anticipation.
Frame 2: attack start / release.
Frame 3: impact / peak extension.
Frame 4: recovery / return toward ready stance.
```

## 6-frame attack

```txt
FRAME PLAN
Frame 1: ready / pre-anticipation pose.
Frame 2: wind-up / anticipation.
Frame 3: attack start / release.
Frame 4: impact / peak extension.
Frame 5: follow-through.
Frame 6: recovery / return toward ready stance.
```

## 8-frame attack

```txt
FRAME PLAN
Frame 1: ready pose.
Frame 2: anticipation begins.
Frame 3: full wind-up.
Frame 4: attack release / launch.
Frame 5: impact / peak force.
Frame 6: follow-through.
Frame 7: recoil / settling motion.
Frame 8: recovery / loop return toward ready stance.
```

---

## 16. Replace biped-only motion language

Avoid globally using:

```txt
Right leg forward, left leg back.
Left leg forward, right leg back.
```

That only works for biped characters and often damages everything else.

Use universal animation phases plus topology-specific guidance.

### Biped

```txt
Use alternating leg and arm motion. Avoid duplicated poses. The feet, hips, shoulders, and arms should change clearly between frames.
```

### Quadruped

```txt
Use a four-legged gait with alternating support pairs. Show visible movement in all four legs across the cycle, with body weight shifting forward between frames.
```

### Arachnid / spider

```txt
Use an eight-legged crawling gait. Multiple legs on both sides should move in staggered alternating groups across the cycle. Avoid making only two legs move. The body should subtly shift, bob, or tilt as the legs reposition. Keep the abdomen and head consistent.
```

### Insectoid / six-legged

```txt
Use a six-legged tripod-like gait. Show alternating leg groups moving across frames, not just one pair. Keep the body stable but visibly progressing through the cycle.
```

### Serpent

```txt
No legs. Animate a slithering body wave. The body curve should shift from frame to frame in a readable looping pattern while the head direction stays consistent.
```

### Flying

```txt
Animate wing/body motion instead of walking. Use downstroke, transition, upstroke, and glide/recovery poses. Keep the body direction and scale consistent.
```

### Floating / ghost / magic creature

```txt
Animate a hovering loop with body bob, trailing cloth/hair/particles, and subtle squash/stretch. Do not invent walking legs unless already present.
```

### Mechanical

```txt
Animate the relevant mechanical movement: treads, wheels, pistons, hinges, claws, panels, or mechanical limbs. Movement should cycle clearly without changing the machine's design.
```

### Abstract

```txt
Animate readable cyclic deformation, pulsing, shifting, or morphing while preserving the character's recognizable silhouette and design.
```

---

## 17. Style handling changes

Current behavior appears to allow custom style fallback to a pixel style. That is dangerous for custom styles.

Change:

```ts
getVisualStylePrompt(styleId, customStyle)
```

to something like:

```ts
getVisualStylePrompt(styleId, customStyle, fallbackMode)
```

Where:

```ts
type StyleFallbackMode =
  | "use-default-pixel"
  | "use-neutral-game-art"
  | "error-if-empty";
```

For sprite generation, prefer:

```ts
"error-if-empty"
```

or:

```ts
"use-neutral-game-art"
```

Neutral fallback:

```txt
Clean game-ready character animation style with consistent silhouette, readable poses, cohesive colors, and polished finish.
```

Do not silently fall back to pixel art when the user selected custom.

### Split art style from technical output rules

```ts
interface StyleContract {
  artStylePrompt: string;
  technicalOutputRules: string;
}
```

Examples:

```txt
Art style:
Clean cartoon game art style, bold appealing shapes, expressive features, smooth shaded colors, clear outlines, animation-friendly readable silhouettes.

Technical output:
Clean sprite sheet, consistent frame scale, readable silhouettes, no labels, no borders, no watermark.
```

Do not mix pixel-specific rendering rules into generic technical output rules.

---

## 18. Reference image role system

Current calls pass image URLs as a flat array. Image generation models need text explaining what each image is for.

Add explicit reference roles.

```ts
interface ReferenceImage {
  url: string;
  role:
    | "identity-lock"
    | "style-reference"
    | "walk-base"
    | "attack-anchor"
    | "background-layer";
  priority: number;
  instruction: string;
}
```

Sort by priority, then build the image URL array and matching prompt section.

### Example

```txt
REFERENCE IMAGE ROLES
Image 1: identity-lock. Preserve this character's identity, silhouette, colors, anatomy, proportions, outfit, markings, and face/head design.
Image 2: walk-base. Use this only for scale, camera angle, direction, frame spacing, and animation readability.
Image 3: style-reference. Use this only for rendering style, color palette, line treatment, texture, and finish.
Image 4: attack-anchor. Use this only for attack type, weapon/effect concept, and animation timing. Do not copy its camera angle unless it matches the requested direction.
```

This prevents the model from copying the wrong thing from the wrong image.

---

## 19. Aspect ratio and layout cleanup

If the prompt says:

```txt
2x2 grid
```

then the aspect ratio should normally be:

```txt
1:1
```

With selectable frame count, layout becomes dynamic.

Recommended function:

```ts
function getSheetLayout(frameCount: AnimationFrameCount): {
  layout: SheetLayoutId;
  cols: number;
  rows: number;
  aspectRatio: AspectRatio;
} {
  switch (frameCount) {
    case 4:
      return { layout: "2x2", cols: 2, rows: 2, aspectRatio: "1:1" };
    case 6:
      return { layout: "3x2", cols: 3, rows: 2, aspectRatio: "16:9" };
    case 8:
      return { layout: "4x2", cols: 4, rows: 2, aspectRatio: "16:9" };
  }
}
```

### Important

Do not keep a 21:9 aspect ratio with a prompt that says 2x2 grid.

If wide attack effects are desired later, implement them as a separate mode:

```ts
layout: "4x1" | "6x1" | "8x1"
aspectRatio: "16:9" | "21:9"
```

Then the prompt should say:

```txt
Output a horizontal sprite strip.
Use exactly [FRAME_COUNT] equal-width cells in one row.
```

---

## 20. Slicing controls and extraction changes

Frame count support requires slicing to become metadata-driven.

### Add grid defaults

When a sheet is generated, store:

```ts
interface GeneratedSpriteSheet {
  id: string;
  url: string;
  action: SpriteAction;
  direction?: IsoDirection;
  frameCount: AnimationFrameCount;
  layout: SheetLayoutId;
  cols: number;
  rows: number;
  aspectRatio: AspectRatio;
  bgRemovedUrl?: string | null;
  frames: Frame[];
}
```

### Extraction should use generated metadata

Instead of assuming 2x2, extraction should default to:

```ts
cols = sheet.cols;
rows = sheet.rows;
expectedFrameCount = sheet.frameCount;
```

### Manual slicing UI

Add controls:

```txt
Expected frames: 4 / 6 / 8
Layout: 2x2 / 3x2 / 4x2 / custom
Columns
Rows
Frame order: row-major / column-major
```

Default to row-major:

```txt
left-to-right across row 1, then left-to-right across row 2
```

### Validation warnings

After extraction, warn if:

```txt
extracted frame count !== expected frame count
```

Or if any extracted frame has:

```txt
very low visible pixel count
very different bounding box from the others
sprite touching cell edge
nearly duplicate image hash
```

These should be warnings, not blockers.

### Useful slicing helpers

```ts
function expectedGridForFrameCount(frameCount: AnimationFrameCount) {
  if (frameCount === 4) return { cols: 2, rows: 2 };
  if (frameCount === 6) return { cols: 3, rows: 2 };
  return { cols: 4, rows: 2 };
}

function expectedFrameOrder(frameCount: AnimationFrameCount) {
  return Array.from({ length: frameCount }, (_, i) => i);
}
```

---

## 21. Sandbox playback changes

Animation preview must read actual frame count.

### Add playback metadata

```ts
interface AnimationPlaybackSettings {
  fps: number;
  pingPong: boolean;
  loop: boolean;
  frameCount: AnimationFrameCount;
}
```

Suggested defaults:

```ts
const DEFAULT_PLAYBACK_FPS: Record<SpriteAction, Record<AnimationFrameCount, number>> = {
  walk: {
    4: 8,
    6: 10,
    8: 12,
  },
  idle: {
    4: 4,
    6: 6,
    8: 8,
  },
  jump: {
    4: 8,
    6: 10,
    8: 12,
  },
  attack: {
    4: 10,
    6: 12,
    8: 14,
  },
};
```

### Preview controls

Add:

```txt
FPS slider
Loop toggle
Ping-pong toggle for idle only
Show frame index toggle
Step previous / next frame
```

### Important playback note

Idle can optionally ping-pong, but walk/attack/jump should generally use authored frame order.

Do not assume all animations loop the same way.

---

## 22. Export changes

Frame count should affect file naming and metadata.

### Frame naming

Current style likely exports per-frame PNGs. Update names to include zero-padded frame count.

Suggested:

```txt
character_walk_S_f01.png
character_walk_S_f02.png
...
character_walk_S_f08.png
```

Use two digits always:

```ts
const frameNumber = String(index + 1).padStart(2, "0");
```

### Export metadata

Add:

```ts
interface ExportedAnimationMetadata {
  action: SpriteAction;
  direction?: IsoDirection;
  frameCount: AnimationFrameCount;
  layout: SheetLayoutId;
  cols: number;
  rows: number;
  fps: number;
  loop: boolean;
  pingPong: boolean;
  frameOrder: number[];
}
```

### Engine-friendly JSON

Optional but useful:

```json
{
  "animations": {
    "walk_S": {
      "frames": [
        "walk_S_f01.png",
        "walk_S_f02.png",
        "walk_S_f03.png",
        "walk_S_f04.png",
        "walk_S_f05.png",
        "walk_S_f06.png"
      ],
      "fps": 10,
      "loop": true
    }
  }
}
```

---

## 23. Prompt ledger export

Add prompt metadata to exported settings.

```ts
interface PromptLedgerEntry {
  spriteId: string;
  action: SpriteAction;
  direction?: IsoDirection;
  provider: ProviderId;
  model: ImageModel;
  prompt: string;
  referenceRoles: ReferenceImageRole[];
  styleContract: StyleContract;
  motionTopology: MotionTopology;
  frameCount: AnimationFrameCount;
  layout: SheetLayoutId;
  cols: number;
  rows: number;
  aspectRatio: AspectRatio;
  playbackFps: number;
  generatedAt: string;
  reviewStatus?: "pending" | "approved" | "needs-regen" | "rejected";
  approvedAt?: string;
  regenReasons?: string[];
}
```

Export:

```ts
promptLedger: PromptLedgerEntry[]
```

This makes debugging dramatically easier.

---

## 24. Regen guidance

Do not merge regen guidance into generic motion guidance.

Use a distinct section:

```txt
REGEN CORRECTION
Fix the following issues while preserving the approved references:
- [reason 1]
- [reason 2]

Do not redesign the character.
Do not change the selected style.
Do not change the requested direction.
Do not change the selected frame count.
Do not change the selected sheet layout.
Keep exactly [FRAME_COUNT] frames arranged as [COLS] columns x [ROWS] rows.
```

### Example

```txt
REGEN CORRECTION
Fix the following issues while preserving the approved references:
- only two legs are moving
- frames are too similar
- motion reads too stiff
- expected 8 frames but sheet has missing/duplicated frames

Use an eight-legged crawling gait with staggered leg groups. Multiple legs on both sides should visibly reposition across the cycle.
Keep exactly 8 frames arranged in a 4 columns x 2 rows grid.
```

---

## 25. UI changes

In the sprite generation step, split the UI into:

1. Phase 0: Character / Style / Animation Settings
2. Phase 1: Walk Bases
3. Review / Regen
4. Phase 2: Actions
5. Background / Cutout / Frames / Sandbox / Export

### Buttons

```txt
Generate Walk Bases
Approve Selected Walk
Approve All Walk Bases
Regen Selected Walk
Continue to Actions
Generate Actions
Regen Selected Action
```

### Phase gate

Phase 2 should be disabled unless:

```ts
allRequiredWalkBasesApproved === true
```

or the user explicitly clicks:

```txt
Override and continue without approval
```

If override is used, record it in export metadata.

### Suggested warning copy

```txt
Walk bases are the camera, scale, and motion anchors for later sheets. Approving weak walk bases may reduce jump, attack, and idle consistency.
```

### Frame count warning copy

```txt
Higher frame counts can produce smoother animation, but they also make generation more demanding. If the model produces missing, duplicated, or misaligned frames, try regenerating or dropping to a lower frame count.
```

---

## 26. Example prompt — 8-frame arachnid isometric walk south

```txt
TASK
Create an 8-frame walk-cycle sprite sheet for the referenced character in the selected visual style.

REFERENCE IMAGE ROLES
Image 1: locked character identity reference. Preserve the character's species, silhouette, colors, face/head design, body proportions, markings, and overall identity.
Image 2+: style-reference, only if style reference images are provided. Use them for rendering style, palette, texture, and finish. Do not copy characters or poses from style references.

STYLE CONTRACT
Render in the selected visual style:
[STYLE_PROMPT]

Do not introduce another art medium. If the selected style is not pixel art, do not render pixel art.

CAMERA / DIRECTION CONTRACT
Top-down isometric RPG perspective, 3/4 overhead view.
The character is facing SOUTH / DOWN, toward the viewer.
Keep the same camera angle in every frame.

SHEET CONTRACT
Output one clean sprite sheet.
Use exactly 8 frames.
Arrange them in a 4 columns x 2 rows grid.
Read frames left-to-right across the top row, then left-to-right across the bottom row.
No labels, text, borders, watermarks, UI, or decorative framing.
Keep the character centered inside each cell.
Use a plain solid removable matte background.

MOTION CONTRACT
The character has an arachnid body plan.
Use an eight-legged crawling gait.
Multiple legs on both sides should move in staggered alternating groups across the cycle.
Avoid making only two legs move.
The body should subtly bob, shift, or tilt as the legs reposition.
Keep the abdomen, head, markings, and silhouette consistent.

FRAME PLAN
Frame 1: contact pose A — several legs planted, body weight settled.
Frame 2: low / compression / transfer pose — body shifts and the first leg group begins moving.
Frame 3: passing pose A — alternating leg groups pass through the midpoint of the cycle.
Frame 4: lift / extension pose — body reaches an intermediate motion extreme.
Frame 5: contact pose B — opposite leg groups planted, clearly different from frame 1.
Frame 6: transfer pose B — body shifts through the second half of the cycle.
Frame 7: passing pose B — leg groups pass through the midpoint again.
Frame 8: recovery / loop return pose — returns naturally toward frame 1 without duplicating it exactly.

QUALITY RULES
All frames must show the same character, same scale, same camera angle, and same style.
Frames must be visibly different enough to animate.
Avoid duplicated poses.
Avoid changing costume, species, colors, face, markings, or body plan.
```

---

## 27. Example prompt — 6-frame attack using approved walk and attack anchor

```txt
TASK
Create a 6-frame attack sprite sheet for the referenced character in the selected visual style.

REFERENCE IMAGE ROLES
Image 1: identity-lock. Preserve the character's identity, proportions, silhouette, colors, outfit, anatomy, markings, and face/head design.
Image 2: approved same-direction walk-base. Use this for scale, camera angle, direction, cell spacing, and character proportions.
Image 3: approved attack-anchor. Use this only for attack type, weapon/effect concept, timing, and visual motif. Do not copy the camera angle unless it matches the requested direction.
Image 4+: style-reference, only if style reference images are provided. Use these only for rendering style, palette, texture, line treatment, and finish.

STYLE CONTRACT
Render in the selected visual style:
[STYLE_PROMPT]

If the selected style is not pixel art, do not render pixel art.

CAMERA / DIRECTION CONTRACT
[REQUESTED DIRECTION]
Keep the same camera angle and facing direction in all 6 frames.

SHEET CONTRACT
Output one clean sprite sheet.
Use exactly 6 frames.
Arrange them in a 3 columns x 2 rows grid.
Read frames left-to-right across the top row, then left-to-right across the bottom row.
Every cell must be equal size.
No labels, text, borders, watermarks, UI, or decorative framing.
Keep the character and effects fully inside each cell.

MOTION CONTRACT
The attack should read clearly as:
[ATTACK_PROMPT_MODIFIER]

Show clear anticipation, action, impact, and recovery.
Effects should support the action without hiding the character.

FRAME PLAN
Frame 1: ready / pre-anticipation pose.
Frame 2: wind-up / anticipation.
Frame 3: attack start / release.
Frame 4: impact / peak extension.
Frame 5: follow-through.
Frame 6: recovery / return toward ready stance.

QUALITY RULES
Preserve the approved character identity.
Preserve the selected style.
Preserve scale and camera angle from the walk-base reference.
Do not use jump poses.
Do not duplicate frames.
Do not redesign the character or weapon/effect between frames.
```

---

## 28. Implementation checklist

### Prompt architecture

- [ ] Create `app/lib/sprite-prompt-system.ts`.
- [ ] Add `buildSpritePrompt()`.
- [ ] Add `AnimationFrameCount`.
- [ ] Add `SheetLayoutId`.
- [ ] Add frame-count-specific frame plans.
- [ ] Add reference role support.
- [ ] Make reference-role prompt lines conditional and dynamically numbered.
- [ ] Keep character candidate prompts separate from sprite-sheet animation prompts.
- [ ] Add dedicated `buildBaseWalkPrompt()` path.
- [ ] Ensure base walk prompts never include `walk-base`, `jump`, `attack`, or `idle` references.
- [ ] Add topology-specific motion sections.
- [ ] Add style contract handling.
- [ ] Add regen correction section.
- [ ] Remove hard-coded pixel art language from generic action prompts.
- [ ] Remove global left/right leg prompting from non-biped workflows.

### Pipeline sequencing

- [ ] Split sprite generation into Phase 1 and Phase 2.
- [ ] Generate walk bases only in Phase 1.
- [ ] Generate only the required canonical walk directions, then mirror derived directions unless asymmetry mode is enabled.
- [ ] Add review state for each generated walk sheet.
- [ ] Gate Phase 2 behind approved walk bases.
- [ ] Add override path with metadata logging.
- [ ] Change attack/idle reference policy to exclude jump sheets.
- [ ] Generate attack anchor first when attack consistency mode is enabled.

### Frame count plumbing

- [ ] Add global frame count setting.
- [ ] Add per-action frame count override.
- [ ] Add topology/action auto suggestions.
- [ ] Pass frame count to sprite generation route.
- [ ] Store frame count in generated sprite metadata.
- [ ] Store layout/cols/rows with every generated sheet.
- [ ] Use frame count in prompt assembly.
- [ ] Use frame count in aspect-ratio selection.
- [ ] Use frame count in grid/slicing defaults.
- [ ] Use frame count in sandbox playback.
- [ ] Use frame count in export naming and settings.

### UI

- [ ] Add phase UI labels.
- [ ] Add animation settings panel.
- [ ] Add 4/6/8 frame selector.
- [ ] Add per-action override controls.
- [ ] Add approve/regenerate controls.
- [ ] Add regen reason chips.
- [ ] Show expected grid layout per sheet.
- [ ] Show which references will be sent for each generation.
- [ ] Show dynamically numbered reference roles in prompt preview.
- [ ] Show prompt preview/debug panel.
- [ ] Surface prompt ledger in export/debug view.

### Slicing and extraction

- [ ] Make extraction metadata-driven.
- [ ] Default grid from `frameCount`.
- [ ] Add row-major frame order.
- [ ] Add manual layout override.
- [ ] Add validation warnings for missing/extra frames.
- [ ] Add warnings for duplicate/blank/touching-edge frames.
- [ ] Preserve custom divider controls.
- [ ] Save slicing corrections in metadata.

### Sandbox / preview

- [ ] Use actual extracted frame count.
- [ ] Add FPS defaults based on action + frame count.
- [ ] Add FPS slider.
- [ ] Add frame step controls.
- [ ] Add optional ping-pong for idle.
- [ ] Ensure walk/attack/jump use authored order by default.

### Aspect/layout

- [ ] 4 frames → 2x2 → `1:1`.
- [ ] 6 frames → 3x2 → `16:9`.
- [ ] 8 frames → 4x2 → `16:9`.
- [ ] Move wide VFX strips to separate future mode if desired.
- [ ] Do not mix `21:9` with a `2x2` prompt.

### Export/debug

- [ ] Add prompt ledger to export settings.
- [ ] Record provider/model/quality/size/aspect ratio.
- [ ] Record reference roles.
- [ ] Record motion topology.
- [ ] Record frame count.
- [ ] Record layout/cols/rows.
- [ ] Record playback FPS.
- [ ] Record approval state and regen reasons.
- [ ] Export engine-friendly animation JSON if feasible.

---

## 29. Acceptance criteria

- User can choose 4, 6, or 8 frames globally.
- User can override frame count per action.
- Generated prompts correctly say 4, 6, or 8 frames.
- Generated prompts correctly say 2x2, 3x2, or 4x2 grid.
- Slicing defaults match generated frame count.
- Sandbox playback uses the actual extracted frame count.
- Exported frames are named consistently for 4/6/8 frame animations.
- Export settings include frame count, layout, cols, rows, and prompt ledger.
- Custom cartoon/anime/storybook/3D styles no longer get forced into pixel art.
- Pixel-art wording appears only when the selected style is pixel art.
- Spider/arachnid walk prompts explicitly animate multiple legs, not just two.
- Quadruped, serpent, flying, floating, mechanical, and abstract characters receive topology-appropriate motion guidance.
- Attack and idle no longer use jump sheets as references.
- Phase 2 cannot run until Phase 1 walk bases are approved unless the user explicitly overrides.
- Base walk generation uses only locked character image plus optional style references.
- Base walk prompts never mention a walk-base reference because no approved walk base exists yet.
- Base walk sheets have explicit direction contracts for side-scroller and isometric directions.
- Reference image roles are described in the prompt in the same order as `imageUrls`.
- Reference image role lines are omitted when the corresponding image is absent.
- Character generation does not use sprite-sheet prompt sections.
- Regen guidance is targeted and does not pollute global motion guidance.

---

## 30. Suggested PR sequence

Keep the work split into manageable patches.

### PR 1 — Prompt builder, base-walk builder, frame count types, and reference roles

Implement:

- `sprite-prompt-system.ts`
- dedicated `buildBaseWalkPrompt()` path
- `AnimationFrameCount`
- `SheetLayoutId`
- frame-count-specific frame plans
- topology-aware motion sections
- reference role prompt sections
- generic prompts without pixel/biped assumptions
- route integration

Do not fully redesign the UI yet.

### PR 2 — Frame count UI and metadata plumbing

Implement:

- global 4/6/8 frame selector
- per-action overrides
- topology/action auto suggestions
- store frame count/layout/cols/rows per generated sheet
- prompt preview/debug display

### PR 3 — Phase-gated walk review

Implement:

- Phase 1 walk generation
- review states
- approve/regenerate controls
- Phase 2 gate

### PR 4 — Slicing/export/playback updates

Implement:

- metadata-driven extraction defaults
- manual layout override
- frame-count-aware sandbox playback
- export naming updates
- animation JSON metadata

### PR 5 — Attack anchor workflow

Implement:

- attack anchor generation
- attack anchor approval
- optional attack-anchor reference for other directions

### PR 6 — Optional wide attack strips

Implement only if still wanted after grid mode stabilizes:

- `layout: "4x1" | "6x1" | "8x1"`
- horizontal frame extraction
- wide VFX prompt templates
- per-action layout selection

---

## 31. Notes for local agent

Favor simple, explicit code over clever abstractions.

The current app already has the important pieces:

- generation route
- provider abstraction
- visual style presets
- generated image state
- isometric sprite specs
- cutout/frame/export pipeline

The refactor should preserve those pieces while improving:

- prompt hierarchy
- action sequencing
- frame-count handling
- reference selection
- review gating
- slicing reliability
- playback accuracy
- debug/export traceability

Do not attempt to solve every asset-generation issue in one pass.

The most valuable first improvement is:

```txt
Frame-count-aware prompt builder + metadata-driven slicing + walk-cycle review gate.
```

Once those are stable, 6-frame and 8-frame generation will be much easier to troubleshoot and iterate.
