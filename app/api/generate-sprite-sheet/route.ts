import { NextRequest, NextResponse } from "next/server";
import { generateImage, GenerationSize, AspectRatio } from "../../lib/generate-image";
import { GptImageQuality, normalizeProviderSelection } from "../../lib/provider-config";
import { getVisualStylePrompt } from "../../lib/visual-styles";
import {
  AnimationFrameCount,
  MotionTopology,
  SpriteAction,
  buildBaseWalkPrompt,
  buildIdentityReference,
  buildSpritePrompt,
  buildStyleReference,
  buildWalkBaseReference,
  getSheetSpecForFrameCount,
  isIsoDirection,
} from "../../lib/sprite-prompt-system";

const WALK_SPRITE_PROMPT = `Create a 4-frame pixel art walk cycle sprite sheet of this character.

Arrange the 4 frames in a 2x2 grid on white background. The character is walking to the right.

Top row (frames 1-2):
Frame 1 (top-left): Right leg forward, left leg back - stride position
Frame 2 (top-right): Legs close together, passing/crossing - transition

Bottom row (frames 3-4):
Frame 3 (bottom-left): Left leg forward, right leg back - opposite stride
Frame 4 (bottom-right): Legs close together, passing/crossing - transition back

Each frame shows a different phase of the walking motion. This creates a smooth looping walk cycle.

Use detailed 32-bit pixel art style with proper shading and highlights. Same character design in all frames. Character facing right.`;

const JUMP_SPRITE_PROMPT = `Create a 4-frame pixel art jump animation sprite sheet of this character.

Arrange the 4 frames in a 2x2 grid on white background. The character is jumping.

Top row (frames 1-2):
Frame 1 (top-left): Crouch/anticipation - character slightly crouched, knees bent, preparing to jump
Frame 2 (top-right): Rising - character in air, legs tucked up, arms up, ascending

Bottom row (frames 3-4):
Frame 3 (bottom-left): Apex/peak - character at highest point of jump, body stretched or tucked
Frame 4 (bottom-right): Landing - character landing, slight crouch to absorb impact

Use detailed 32-bit pixel art style with proper shading and highlights. Same character design in all frames. Character facing right.`;

const ATTACK_SPRITE_PROMPT = `Create a 4-frame pixel art attack animation sprite sheet of this character.

Arrange the 4 frames in a 2x2 grid on white background. The character is performing an attack that fits their design - could be a sword slash, magic spell, punch, kick, or energy blast depending on what suits the character best.

Top row (frames 1-2):
Frame 1 (top-left): Wind-up/anticipation - character preparing to attack, pulling back weapon or gathering energy
Frame 2 (top-right): Attack in motion - the strike or spell being unleashed

Bottom row (frames 3-4):
Frame 3 (bottom-left): Impact/peak - maximum extension of attack, weapon fully swung or spell at full power
Frame 4 (bottom-right): Recovery - returning to ready stance

Use detailed 32-bit pixel art style with proper shading and highlights. Same character design in all frames. Character facing right. Make the attack visually dynamic and exciting.`;

const IDLE_SPRITE_PROMPT = `Create a 4-frame pixel art idle/breathing animation sprite sheet of this character.

Arrange the 4 frames in a 2x2 grid on white background. The character is standing still but with subtle idle animation.

Top row (frames 1-2):
Frame 1 (top-left): Neutral standing pose - relaxed stance
Frame 2 (top-right): Slight inhale - chest/body rises subtly, maybe slight arm movement

Bottom row (frames 3-4):
Frame 3 (bottom-left): Full breath - slight upward posture
Frame 4 (bottom-right): Exhale - returning to neutral, slight settle

Keep movements SUBTLE - this is a gentle breathing/idle loop, not dramatic motion. Character should look alive but relaxed.

Use detailed 32-bit pixel art style with proper shading and highlights. Same character design in all frames. Character facing right.`;

// Isometric (top-down RPG) sprite prompts
const WALK_DOWN_SPRITE_PROMPT = `Create a 4-frame pixel art walk cycle sprite sheet of this character walking DOWNWARD (toward the camera) in a top-down isometric RPG perspective (3/4 overhead view, like a classic top-down RPG).

Arrange the 4 frames in a 2x2 grid on white background. The character is walking toward the viewer (south/down).

Top row (frames 1-2):
Frame 1 (top-left): Left foot forward stride, arms swinging naturally
Frame 2 (top-right): Feet together, passing/transition pose

Bottom row (frames 3-4):
Frame 3 (bottom-left): Right foot forward stride, arms swinging naturally
Frame 4 (bottom-right): Feet together, passing/transition back

We see the character's front/face. Top-down 3/4 view - we see the top of their head slightly. This creates a smooth looping walk cycle.

Use detailed 32-bit pixel art style with proper shading and highlights. Same character design in all frames.`;

const WALK_UP_SPRITE_PROMPT = `Create a 4-frame pixel art walk cycle sprite sheet of this character walking UPWARD (away from the camera) in a top-down isometric RPG perspective (3/4 overhead view, like a classic top-down RPG).

Arrange the 4 frames in a 2x2 grid on white background. The character is walking away from the viewer (north/up).

Top row (frames 1-2):
Frame 1 (top-left): Left foot forward stride, arms swinging naturally — BACK VIEW
Frame 2 (top-right): Feet together, passing/transition pose — BACK VIEW

Bottom row (frames 3-4):
Frame 3 (bottom-left): Right foot forward stride, arms swinging naturally — BACK VIEW
Frame 4 (bottom-right): Feet together, passing/transition back — BACK VIEW

CRITICAL: ALL 4 frames must show the character from EXACTLY the same angle — their BACK, facing directly away from the camera. Do NOT rotate or twist the character between frames. The ONLY difference between frames should be the leg and arm positions for the walk cycle. The character's body angle, head direction, and facing must be IDENTICAL in every frame — always showing the back of the character. A simple back view with only legs alternating.

Use detailed 32-bit pixel art style with proper shading and highlights. Same character design in all frames.`;

const WALK_SIDE_SPRITE_PROMPT = `Create a 4-frame pixel art walk cycle sprite sheet of this character WALKING TO THE RIGHT in a top-down isometric RPG perspective (3/4 overhead view, like a classic top-down RPG).

Arrange the 4 frames in a 2x2 grid on white background. The character is FACING RIGHT and WALKING RIGHT.

Top row (frames 1-2):
Frame 1 (top-left): Right leg forward, left leg back - stride position, arms swinging
Frame 2 (top-right): Legs close together, passing/crossing - transition pose

Bottom row (frames 3-4):
Frame 3 (bottom-left): Left leg forward, right leg back - opposite stride, arms swinging
Frame 4 (bottom-right): Legs close together, passing/crossing - transition back

We see the character's RIGHT-facing side profile from a top-down 3/4 overhead angle. This creates a smooth looping walk cycle.

Use detailed 32-bit pixel art style with proper shading and highlights. Same character design in all frames. Character facing RIGHT.`;

const WALK_DOWN_RIGHT_SPRITE_PROMPT = `Create a 4-frame pixel art walk cycle sprite sheet of this character walking DIAGONALLY DOWN-RIGHT (southeast, toward the camera and to the right) in a top-down isometric RPG perspective (3/4 overhead view, like a classic top-down RPG).

Arrange the 4 frames in a 2x2 grid on white background. The character is facing southeast/down-right and walking diagonally down-right.

Top row (frames 1-2):
Frame 1 (top-left): Forward diagonal stride, one front leg/foot reaching down-right, arms swinging naturally
Frame 2 (top-right): Feet close together, passing/transition pose

Bottom row (frames 3-4):
Frame 3 (bottom-left): Opposite diagonal stride, other leg/foot reaching down-right
Frame 4 (bottom-right): Feet close together, passing/transition back

We see the character from a front-right 3/4 top-down angle. Keep all frames at the same angle and only change the walk-cycle pose.

Use detailed 32-bit pixel art style with proper shading and highlights. Same character design in all frames. Character facing DOWN-RIGHT.`;

const WALK_UP_RIGHT_SPRITE_PROMPT = `Create a 4-frame pixel art walk cycle sprite sheet of this character walking DIAGONALLY UP-RIGHT (northeast, away from the camera and to the right) in a top-down isometric RPG perspective (3/4 overhead view, like a classic top-down RPG).

Arrange the 4 frames in a 2x2 grid on white background. The character is facing northeast/up-right and walking diagonally up-right.

Top row (frames 1-2):
Frame 1 (top-left): Forward diagonal stride, one leg/foot reaching up-right, arms swinging naturally
Frame 2 (top-right): Feet close together, passing/transition pose

Bottom row (frames 3-4):
Frame 3 (bottom-left): Opposite diagonal stride, other leg/foot reaching up-right
Frame 4 (bottom-right): Feet close together, passing/transition back

We see the character from a back-right 3/4 top-down angle. Keep all frames at the same angle and only change the walk-cycle pose.

Use detailed 32-bit pixel art style with proper shading and highlights. Same character design in all frames. Character facing UP-RIGHT.`;

const directionalJumpPrompt = (directionLabel: string, cameraLabel: string) => `Create a 4-frame pixel art jump animation sprite sheet of this character jumping while facing ${directionLabel} in a top-down isometric RPG perspective (3/4 overhead view, like a classic top-down RPG).

Arrange the 4 frames in a 2x2 grid on white background. The character keeps facing ${directionLabel} through the whole jump.

Top row (frames 1-2):
Frame 1 (top-left): Crouch/anticipation, body compressed and ready to jump
Frame 2 (top-right): Rising, body lifted from the ground, limbs raised naturally

Bottom row (frames 3-4):
Frame 3 (bottom-left): Apex/peak of jump, body at highest point
Frame 4 (bottom-right): Landing, slight crouch to absorb impact

Camera angle: ${cameraLabel}. Keep all frames at the same angle and only change the jump pose.

Use detailed 32-bit pixel art style with proper shading and highlights. Same character design in all frames.`;

// Isometric attack prompts
const ATTACK_DOWN_SPRITE_PROMPT = `Create a 4-frame pixel art ATTACK animation sprite sheet of this character attacking DOWNWARD (toward the camera) in a top-down isometric RPG perspective (3/4 overhead view, like a classic top-down RPG).

Arrange the 4 frames in a 2x2 grid on white background. The character is facing toward the viewer (south/down) and performing an attack.

Top row (frames 1-2):
Frame 1 (top-left): Wind-up/anticipation - preparing to strike, pulling back weapon or gathering energy
Frame 2 (top-right): Attack in motion - the strike or spell being unleashed downward/toward camera

Bottom row (frames 3-4):
Frame 3 (bottom-left): Impact/peak - maximum extension of attack, full power
Frame 4 (bottom-right): Recovery - returning to ready stance

We see the character's front/face. Top-down 3/4 view. The attack should fit the character's design (sword, magic, punch, etc).

Use detailed 32-bit pixel art style with proper shading and highlights. Same character design in all frames. Make the attack visually dynamic.`;

const ATTACK_UP_SPRITE_PROMPT = `Create a 4-frame pixel art ATTACK animation sprite sheet of this character attacking UPWARD (away from the camera) in a top-down isometric RPG perspective (3/4 overhead view, like a classic top-down RPG).

I've also sent you a reference of the same character's front-facing attack. Use the EXACT SAME attack type, weapon, and visual effects - just show it from behind.

Arrange the 4 frames in a 2x2 grid on white background. The character is facing away from the viewer (north/up) and performing the same attack.

Top row (frames 1-2):
Frame 1 (top-left): Wind-up/anticipation - same motion as reference but seen from behind
Frame 2 (top-right): Attack in motion - the strike unleashed upward/away from camera

Bottom row (frames 3-4):
Frame 3 (bottom-left): Impact/peak - maximum extension, same attack type as reference
Frame 4 (bottom-right): Recovery - returning to ready stance

We see the character's back. Top-down 3/4 view. MUST use the same attack style as the reference image.

Use detailed 32-bit pixel art style with proper shading and highlights. Same character design in all frames.`;

const ATTACK_SIDE_SPRITE_PROMPT = `Create a 4-frame pixel art ATTACK animation sprite sheet of this character attacking SIDEWAYS (to the right) in a top-down isometric RPG perspective (3/4 overhead view, like a classic top-down RPG).

I've also sent you a reference of the same character's front-facing attack. Use the EXACT SAME attack type, weapon, and visual effects - just show it from the side profile.

Arrange the 4 frames in a 2x2 grid on white background. The character faces RIGHT and performs the same attack.

Top row (frames 1-2):
Frame 1 (top-left): Wind-up/anticipation - same motion as reference but from side view, facing right
Frame 2 (top-right): Attack in motion - the strike unleashed to the right

Bottom row (frames 3-4):
Frame 3 (bottom-left): Impact/peak - maximum extension, same attack type as reference
Frame 4 (bottom-right): Recovery - returning to ready stance

IMPORTANT: Show the character's SIDE PROFILE facing RIGHT. Top-down 3/4 overhead angle. MUST use the same attack style as the reference image.

Use detailed 32-bit pixel art style with proper shading and highlights. Same character design in all frames. Character facing RIGHT.`;

const ATTACK_DOWN_RIGHT_SPRITE_PROMPT = `Create a 4-frame pixel art ATTACK animation sprite sheet of this character attacking DIAGONALLY DOWN-RIGHT (southeast, toward the camera and to the right) in a top-down isometric RPG perspective (3/4 overhead view, like a classic top-down RPG).

I've also sent you a reference of the same character's front-facing attack when available. Use the same attack type, weapon, and visual effects, but show it from a front-right diagonal angle.

Arrange the 4 frames in a 2x2 grid on white background. The character faces DOWN-RIGHT and performs the attack diagonally down-right.

Top row (frames 1-2):
Frame 1 (top-left): Wind-up/anticipation
Frame 2 (top-right): Attack in motion

Bottom row (frames 3-4):
Frame 3 (bottom-left): Impact/peak
Frame 4 (bottom-right): Recovery

Use detailed 32-bit pixel art style with proper shading and highlights. Same character design in all frames. Character facing DOWN-RIGHT.`;

const ATTACK_UP_RIGHT_SPRITE_PROMPT = `Create a 4-frame pixel art ATTACK animation sprite sheet of this character attacking DIAGONALLY UP-RIGHT (northeast, away from the camera and to the right) in a top-down isometric RPG perspective (3/4 overhead view, like a classic top-down RPG).

I've also sent you a reference of the same character's front-facing attack when available. Use the same attack type, weapon, and visual effects, but show it from a back-right diagonal angle.

Arrange the 4 frames in a 2x2 grid on white background. The character faces UP-RIGHT and performs the attack diagonally up-right.

Top row (frames 1-2):
Frame 1 (top-left): Wind-up/anticipation
Frame 2 (top-right): Attack in motion

Bottom row (frames 3-4):
Frame 3 (bottom-left): Impact/peak
Frame 4 (bottom-right): Recovery

Use detailed 32-bit pixel art style with proper shading and highlights. Same character design in all frames. Character facing UP-RIGHT.`;

const IDLE_ISO_SPRITE_PROMPT = `Create a 4-frame pixel art idle/breathing animation sprite sheet of this character in a top-down isometric RPG perspective (3/4 overhead view, like a classic top-down RPG).

Arrange the 4 frames in a 2x2 grid on white background. The character is FACING TOWARD THE CAMERA (south/down) and standing still with a subtle idle animation.

Top row (frames 1-2):
Frame 1 (top-left): Neutral standing pose - relaxed stance, facing down/toward viewer
Frame 2 (top-right): Slight inhale - body rises subtly, maybe slight arm movement

Bottom row (frames 3-4):
Frame 3 (bottom-left): Full breath - slight upward posture
Frame 4 (bottom-right): Exhale - returning to neutral, slight settle

Keep movements SUBTLE - this is a gentle breathing/idle loop, not dramatic motion. Character should look alive but relaxed. We see the character's front/face from a top-down 3/4 overhead angle.

Use detailed 32-bit pixel art style with proper shading and highlights. Same character design in all frames.`;

type SpriteType =
  | "walk"
  | "jump"
  | "attack"
  | "idle"
  | "walk-down"
  | "walk-up"
  | "walk-side"
  | "walk-down-right"
  | "walk-up-right"
  | "jump-down"
  | "jump-up"
  | "jump-side"
  | "jump-down-right"
  | "jump-up-right"
  | "attack-down"
  | "attack-up"
  | "attack-side"
  | "attack-down-right"
  | "attack-up-right"
  | "idle-iso";

const PROMPTS: Record<SpriteType, string> = {
  walk: WALK_SPRITE_PROMPT,
  jump: JUMP_SPRITE_PROMPT,
  attack: ATTACK_SPRITE_PROMPT,
  idle: IDLE_SPRITE_PROMPT,
  "walk-down": WALK_DOWN_SPRITE_PROMPT,
  "walk-up": WALK_UP_SPRITE_PROMPT,
  "walk-side": WALK_SIDE_SPRITE_PROMPT,
  "walk-down-right": WALK_DOWN_RIGHT_SPRITE_PROMPT,
  "walk-up-right": WALK_UP_RIGHT_SPRITE_PROMPT,
  "jump-down": directionalJumpPrompt("DOWN/SOUTH toward the viewer", "front-facing top-down 3/4 view"),
  "jump-up": directionalJumpPrompt("UP/NORTH away from the viewer", "back-facing top-down 3/4 view"),
  "jump-side": directionalJumpPrompt("RIGHT/EAST", "right side-profile top-down 3/4 view"),
  "jump-down-right": directionalJumpPrompt("DOWN-RIGHT/SOUTHEAST", "front-right diagonal top-down 3/4 view"),
  "jump-up-right": directionalJumpPrompt("UP-RIGHT/NORTHEAST", "back-right diagonal top-down 3/4 view"),
  "attack-down": ATTACK_DOWN_SPRITE_PROMPT,
  "attack-up": ATTACK_UP_SPRITE_PROMPT,
  "attack-side": ATTACK_SIDE_SPRITE_PROMPT,
  "attack-down-right": ATTACK_DOWN_RIGHT_SPRITE_PROMPT,
  "attack-up-right": ATTACK_UP_RIGHT_SPRITE_PROMPT,
  "idle-iso": IDLE_ISO_SPRITE_PROMPT,
};

// GPT Image 2 tends to render the side-scroller walk character facing the
// wrong direction with the default prompt. Override just that sprite type
// with viewer-space language and a concrete classic-platformer reference.
const GPT_IMAGE_2_WALK_SPRITE_PROMPT = `Create a 4-frame pixel art walk cycle sprite sheet of this character.

Character orientation (critical): The character is shown in SIDE PROFILE, with their face, chest, and front foot pointing toward the RIGHT edge of the image. The character's back is on the LEFT side of the image. This is the same side-profile orientation used in classic 2D platformers like Super Mario Bros or Mega Man moving rightward across the screen.

Arrange the 4 frames in a 2x2 grid on white background.

Top row (frames 1-2):
Frame 1 (top-left): Front leg (right leg) extended forward toward the right edge of the image, back leg extended behind toward the left edge
Frame 2 (top-right): Legs close together, passing pose

Bottom row (frames 3-4):
Frame 3 (bottom-left): Opposite stride — back leg (left leg) now forward toward the right edge
Frame 4 (bottom-right): Legs close together, passing pose

Use detailed 32-bit pixel art style with proper shading and highlights. Same character design in all frames. All 4 frames must show the character from the SAME side profile angle, facing the RIGHT edge of the image.`;

const GPT_IMAGE_2_PROMPTS: Partial<Record<SpriteType, string>> = {
  walk: GPT_IMAGE_2_WALK_SPRITE_PROMPT,
};

const ASPECT_RATIOS: Record<SpriteType, AspectRatio> = {
  walk: "1:1",   // 2x2 grid
  jump: "1:1",   // 2x2 grid
  attack: "21:9", // 2x2 grid - ultra-wide for big spell effects
  idle: "1:1",   // 2x2 grid
  "walk-down": "1:1",
  "walk-up": "1:1",
  "walk-side": "1:1",
  "walk-down-right": "1:1",
  "walk-up-right": "1:1",
  "jump-down": "1:1",
  "jump-up": "1:1",
  "jump-side": "1:1",
  "jump-down-right": "1:1",
  "jump-up-right": "1:1",
  "attack-down": "9:16",
  "attack-up": "9:16",
  "attack-side": "16:9",
  "attack-down-right": "1:1",
  "attack-up-right": "1:1",
  "idle-iso": "1:1",
};

const VALID_GENERATION_SIZES = ["512", "768", "1024", "standard", "large"] as const;

function parseGenerationSize(value: unknown): GenerationSize | undefined {
  if (typeof value !== "string") return undefined;
  return VALID_GENERATION_SIZES.includes(value as GenerationSize) ? (value as GenerationSize) : undefined;
}

function normalizeImageUrlList(values: Array<string | string[] | undefined>): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();

  for (const value of values) {
    if (!value) continue;
    if (Array.isArray(value)) {
      value.forEach((entry) => {
        if (typeof entry === "string") {
          const trimmed = entry.trim();
          if (trimmed && !seen.has(trimmed)) {
            seen.add(trimmed);
            urls.push(trimmed);
          }
        }
      });
      continue;
    }

    const trimmed = value.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    urls.push(trimmed);
  }

  return urls;
}

function mergeSteering(stylePrompt: string, steeringText: unknown): string {
  const styleSteering =
    typeof steeringText === "string" && steeringText.trim()
      ? steeringText.trim()
      : "";
  if (!styleSteering) return stylePrompt;
  return `${stylePrompt}\n\nStyle steering (separate control): ${styleSteering}`;
}

function parseFrameCount(value: unknown): AnimationFrameCount {
  return value === 4 || value === 6 || value === 8 ? value : 4;
}

function parseMotionTopology(value: unknown): MotionTopology {
  const valid: MotionTopology[] = ["biped", "quadruped", "arachnid", "insectoid", "serpent", "flying", "floating", "mechanical", "abstract"];
  return typeof value === "string" && valid.includes(value as MotionTopology) ? (value as MotionTopology) : "biped";
}

function actionFromSpriteType(type: SpriteType): SpriteAction {
  if (type.startsWith("jump")) return "jump";
  if (type.startsWith("attack")) return "attack";
  if (type.startsWith("idle")) return "idle";
  return "walk";
}

function directionFromSpriteType(type: SpriteType) {
  if (type.includes("up-right")) return "NE";
  if (type.includes("down-right")) return "SE";
  if (type.includes("up")) return "N";
  if (type.includes("down") || type === "idle-iso") return "S";
  if (type.includes("side")) return "E";
  return undefined;
}

function isIsometricSpriteType(type: SpriteType) {
  return type.includes("-") && type !== "idle";
}

function styleMediumFromId(styleId: unknown) {
  if (typeof styleId === "string" && styleId.startsWith("pixel-")) return "pixel-art";
  return typeof styleId === "string" && styleId ? styleId : "custom";
}

export async function POST(request: NextRequest) {
  try {
    const {
      characterImageUrl,
      type = "walk",
      customPrompt,
      promptEnhancement,
      attackPromptModifier,
      motionGuidance,
      referenceImageUrls,
      generationSize: rawGenerationSize,
      provider: rawProvider,
      imageProvider,
      imageModel,
      model: rawModel,
      gptImageQuality,
      visualStyleId,
      customVisualStyle,
      styleSteering,
      styleReferenceImageUrl,
      styleReferenceImageUrls,
      motionGuidanceEnabled,
      frameCount: rawFrameCount,
      motionTopology: rawMotionTopology,
      spritePhase,
      regenGuidance,
    } = await request.json();

    if (!characterImageUrl) {
      return NextResponse.json(
        { error: "Character image URL is required" },
        { status: 400 }
      );
    }

    const { provider, model } = normalizeProviderSelection({
      provider: rawProvider,
      imageProvider,
      imageModel,
      model: rawModel,
    });
    const quality: GptImageQuality | undefined =
      gptImageQuality === "low" || gptImageQuality === "medium" || gptImageQuality === "high"
        ? gptImageQuality
        : undefined;
    const spriteType = (type as SpriteType) || "walk";
    const stylePrompt = mergeSteering(getVisualStylePrompt(visualStyleId, customVisualStyle), styleSteering);
    const generationSize = parseGenerationSize(rawGenerationSize);

    const explicitMotionGuideOverride = typeof motionGuidanceEnabled === "boolean" ? motionGuidanceEnabled : undefined;
    const motionGuideText = typeof motionGuidance === "string" && motionGuidance.trim()
      ? motionGuidance.trim()
      : "";
    const legacyMotionText = typeof promptEnhancement === "string" && promptEnhancement.trim()
      ? promptEnhancement.trim()
      : "";
    const motionGuidanceText = explicitMotionGuideOverride === false
      ? ""
      : motionGuideText || legacyMotionText;

    const styleReferenceInputs = normalizeImageUrlList([
      typeof styleReferenceImageUrl === "string" ? styleReferenceImageUrl : undefined,
      Array.isArray(styleReferenceImageUrls) ? styleReferenceImageUrls : undefined,
    ]);
    const action = actionFromSpriteType(spriteType);
    const frameCount = parseFrameCount(rawFrameCount);
    const motionTopology = parseMotionTopology(rawMotionTopology);
    const sheet = getSheetSpecForFrameCount(action, frameCount);
    const style = {
      medium: styleMediumFromId(visualStyleId),
      prompt: stylePrompt,
      styleReferenceUrls: styleReferenceInputs,
    };
    const referenceUrls = normalizeImageUrlList([
      Array.isArray(referenceImageUrls) ? referenceImageUrls : undefined,
    ]);
    const regenCorrection = typeof regenGuidance === "string" && regenGuidance.trim()
      ? regenGuidance.trim()
      : typeof customPrompt === "string" && customPrompt.trim()
      ? customPrompt.trim()
      : undefined;
    const promptOutput =
      spritePhase === "base-walk" || action === "walk"
        ? buildBaseWalkPrompt({
            gameMode: isIsometricSpriteType(spriteType) ? "isometric" : "side-scroller",
            direction: isIsoDirection(directionFromSpriteType(spriteType)) ? directionFromSpriteType(spriteType)! : "side-right",
            frameCount,
            motionTopology,
            style,
            identityImageUrl: characterImageUrl,
            styleReferenceUrls: styleReferenceInputs,
            userMotionGuidance: motionGuidanceText,
            regenGuidance: regenCorrection,
          })
        : buildSpritePrompt({
            gameMode: isIsometricSpriteType(spriteType) ? "isometric" : "side-scroller",
            action,
            direction: directionFromSpriteType(spriteType),
            sideScrollerFacing: "right",
            motionTopology,
            style,
            sheet,
            references: [
              buildIdentityReference(characterImageUrl),
              ...referenceUrls.map((url) => buildWalkBaseReference(url)),
              ...styleReferenceInputs.map((url) => buildStyleReference(url)),
            ],
            userMotionGuidance: motionGuidanceText,
            attackPromptModifier: typeof attackPromptModifier === "string" ? attackPromptModifier : undefined,
            regenGuidance: regenCorrection,
          });
    const prompt = promptOutput.prompt;
    const imageUrls = promptOutput.imageUrls;
    const aspectRatio = promptOutput.sheet.aspectRatio as AspectRatio;

    const startedAt = Date.now();
    const image = await generateImage({
      provider,
      model,
      prompt,
      imageUrls,
      aspectRatio,
      generationSize,
      gptImageQuality: quality,
    });

    return NextResponse.json({
      imageUrl: image.url,
      width: image.width,
      height: image.height,
      type: spriteType,
      elapsedMs: Date.now() - startedAt,
      prompt,
      referenceRoles: promptOutput.referenceRoles,
      sheet: promptOutput.sheet,
      frameCount: promptOutput.sheet.frameCount,
      layout: promptOutput.sheet.layout,
      cols: promptOutput.sheet.cols,
      rows: promptOutput.sheet.rows,
      aspectRatio,
      playbackFps: promptOutput.sheet.playbackFps,
      provider,
      model,
    });
  } catch (error) {
    console.error("Error generating sprite sheet:", error);
    if (error && typeof error === "object" && "body" in error) {
      console.error("Sprite sheet error body:", JSON.stringify((error as { body: unknown }).body, null, 2));
    }
    const message =
      error instanceof Error && error.message
        ? error.message
        : "Failed to generate sprite sheet";
    const status = /API key|not configured|required/i.test(message) ? 400 : 500;
    return NextResponse.json(
      { error: message },
      { status }
    );
  }
}
