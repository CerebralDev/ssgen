export type SpriteAction = "walk" | "jump" | "attack" | "idle";
export type AnimationFrameCount = 4 | 6 | 8;
export type SheetLayoutId = "2x2" | "3x2" | "4x2" | "4x1" | "8x1";
export type AspectRatio = "1:1" | "21:9" | "9:16" | "16:9";
export type GameMode = "side-scroller" | "isometric";
export type IsoDirection = "N" | "NE" | "E" | "SE" | "S" | "SW" | "W" | "NW";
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

export type ReferenceImageRoleName =
  | "identity-lock"
  | "style-reference"
  | "approved-walk-base"
  | "approved-attack-anchor"
  | "prior-output";

export interface ReferenceImageRole {
  url: string;
  role: ReferenceImageRoleName;
  instruction: string;
}

export interface StyleContract {
  medium: string;
  prompt: string;
  technicalRules?: string;
  styleReferenceUrls: string[];
}

export interface AnimationSheetSpec {
  action: SpriteAction;
  frameCount: AnimationFrameCount;
  layout: SheetLayoutId;
  cols: number;
  rows: number;
  aspectRatio: AspectRatio;
  playbackFps: number;
}

export interface PromptBuildOutput {
  prompt: string;
  imageUrls: string[];
  referenceRoles: ReferenceImageRole[];
  sheet: AnimationSheetSpec;
}

export interface BuildSpritePromptInput {
  gameMode: GameMode;
  action: SpriteAction;
  direction?: IsoDirection;
  sideScrollerFacing?: "left" | "right";
  motionTopology: MotionTopology;
  style: StyleContract;
  sheet: AnimationSheetSpec;
  references: ReferenceImageRole[];
  userMotionGuidance?: string;
  attackPromptModifier?: string;
  regenGuidance?: string;
}

export interface BuildBaseWalkPromptInput {
  gameMode: GameMode;
  direction: IsoDirection | "side-right" | "side-left";
  frameCount: AnimationFrameCount;
  motionTopology: MotionTopology;
  style: StyleContract;
  identityImageUrl: string;
  styleReferenceUrls: string[];
  userMotionGuidance?: string;
  regenGuidance?: string;
}

export const DEFAULT_FRAME_COUNTS: Record<SpriteAction, AnimationFrameCount> = {
  walk: 6,
  idle: 4,
  jump: 4,
  attack: 6,
};

export const DEFAULT_PLAYBACK_FPS: Record<SpriteAction, Record<AnimationFrameCount, number>> = {
  walk: { 4: 8, 6: 10, 8: 12 },
  idle: { 4: 4, 6: 6, 8: 8 },
  jump: { 4: 8, 6: 10, 8: 12 },
  attack: { 4: 10, 6: 12, 8: 14 },
};

export const TOPOLOGY_FRAME_COUNT_SUGGESTIONS: Partial<Record<MotionTopology, Partial<Record<SpriteAction, AnimationFrameCount>>>> = {
  biped: { walk: 6, attack: 6 },
  quadruped: { walk: 8, attack: 6 },
  arachnid: { walk: 8, idle: 4, attack: 6 },
  insectoid: { walk: 8 },
  serpent: { walk: 8, idle: 6 },
  flying: { walk: 6, idle: 6, attack: 6 },
  floating: { walk: 4, idle: 6 },
};

export function getFrameCountForAction(
  action: SpriteAction,
  globalFrameCount: AnimationFrameCount,
  override: AnimationFrameCount | "auto" | undefined,
  motionTopology: MotionTopology
): AnimationFrameCount {
  if (override && override !== "auto") return override;
  return TOPOLOGY_FRAME_COUNT_SUGGESTIONS[motionTopology]?.[action] || globalFrameCount || DEFAULT_FRAME_COUNTS[action];
}

export function getSheetSpecForFrameCount(action: SpriteAction, frameCount: AnimationFrameCount): AnimationSheetSpec {
  const playbackFps = DEFAULT_PLAYBACK_FPS[action][frameCount];
  if (frameCount === 4) {
    return { action, frameCount, layout: "2x2", cols: 2, rows: 2, aspectRatio: "1:1", playbackFps };
  }
  if (frameCount === 6) {
    return { action, frameCount, layout: "3x2", cols: 3, rows: 2, aspectRatio: "16:9", playbackFps };
  }
  return { action, frameCount, layout: "4x2", cols: 4, rows: 2, aspectRatio: "16:9", playbackFps };
}

export function isIsoDirection(value: unknown): value is IsoDirection {
  return value === "N" || value === "NE" || value === "E" || value === "SE" || value === "S" || value === "SW" || value === "W" || value === "NW";
}

export function buildIdentityReference(url: string): ReferenceImageRole {
  return {
    url,
    role: "identity-lock",
    instruction: "Preserve this character's identity, silhouette, colors, anatomy, proportions, outfit, markings, and face/head design.",
  };
}

export function buildStyleReference(url: string): ReferenceImageRole {
  return {
    url,
    role: "style-reference",
    instruction: "Use this only for rendering style, color palette, line treatment, texture, and finish. Do not copy the subject, pose, or character identity from this image.",
  };
}

export function buildWalkBaseReference(url: string): ReferenceImageRole {
  return {
    url,
    role: "approved-walk-base",
    instruction: "Use this approved same-direction walk base only for scale, camera angle, facing direction, cell spacing, and character proportions.",
  };
}

function roleLabel(role: ReferenceImageRoleName) {
  if (role === "approved-walk-base") return "approved same-direction walk-base";
  if (role === "approved-attack-anchor") return "approved attack-anchor";
  if (role === "prior-output") return "prior-output/problem reference";
  return role;
}

function uniqueReferences(references: ReferenceImageRole[]) {
  const seen = new Set<string>();
  return references.filter((reference) => {
    const url = reference.url?.trim();
    if (!url || seen.has(url)) return false;
    seen.add(url);
    return true;
  });
}

function buildReferenceSection(references: ReferenceImageRole[]) {
  if (references.length === 0) return "";
  return [
    "REFERENCE IMAGE ROLES",
    ...references.map((reference, index) => `Image ${index + 1}: ${roleLabel(reference.role)}. ${reference.instruction}`),
  ].join("\n");
}

function buildStyleSection(style: StyleContract) {
  const lines = [
    "STYLE CONTRACT",
    "Render in this selected style:",
    style.prompt.trim() || "Clean game-ready animation art with readable silhouettes.",
    "",
    "Do not introduce another art medium or style. If the selected style is not pixel art, do not render pixel art.",
  ];
  if (style.technicalRules?.trim()) {
    lines.push("", style.technicalRules.trim());
  }
  return lines.join("\n");
}

function buildCameraSection(input: BuildSpritePromptInput) {
  if (input.gameMode === "side-scroller") {
    const facing = input.sideScrollerFacing === "left" ? "LEFT" : "RIGHT";
    const edge = input.sideScrollerFacing === "left" ? "left" : "right";
    return [
      "CAMERA / DIRECTION CONTRACT",
      "Side-scroller game view.",
      `The character is shown in side profile facing ${facing}.`,
      `The character's face/chest/front direction points toward the ${edge} edge of the image.`,
      "Keep the same side-profile camera angle in every frame.",
    ].join("\n");
  }

  const directionContracts: Record<IsoDirection, string[]> = {
    S: ["The character is facing SOUTH / DOWN, toward the viewer.", "We see the front of the character."],
    N: ["The character is facing NORTH / UP, away from the viewer.", "We see the back of the character.", "Do not rotate the character between frames."],
    E: ["The character is facing EAST / RIGHT.", "We see the right-facing side angle of the character."],
    W: ["The character is facing WEST / LEFT.", "We see the left-facing side angle of the character."],
    SE: ["The character is facing SOUTHEAST / DOWN-RIGHT.", "We see the front-right diagonal angle of the character."],
    SW: ["The character is facing SOUTHWEST / DOWN-LEFT.", "We see the front-left diagonal angle of the character."],
    NE: ["The character is facing NORTHEAST / UP-RIGHT.", "We see the back-right diagonal angle of the character."],
    NW: ["The character is facing NORTHWEST / UP-LEFT.", "We see the back-left diagonal angle of the character."],
  };
  return [
    "CAMERA / DIRECTION CONTRACT",
    "Top-down isometric RPG perspective, 3/4 overhead view.",
    ...(directionContracts[input.direction || "S"] || directionContracts.S),
    "Keep the same camera angle in every frame.",
  ].join("\n");
}

function buildSheetSection(sheet: AnimationSheetSpec) {
  return [
    "SHEET CONTRACT",
    `Output one clean ${sheet.action === "walk" ? "walk-cycle " : ""}sprite sheet.`,
    `Use exactly ${sheet.frameCount} frames.`,
    `Arrange them in a ${sheet.cols} columns x ${sheet.rows} rows grid.`,
    "Every frame uses the same cell size.",
    "Read frames left-to-right across the top row, then left-to-right across the bottom row.",
    "Keep the character centered inside each cell.",
    "No labels, text, borders, watermarks, UI, or decorative framing.",
    "Use a plain removable matte background unless transparent output is explicitly requested.",
  ].join("\n");
}

function buildTopologyMotion(topology: MotionTopology) {
  const topologyLines: Record<MotionTopology, string[]> = {
    biped: [
      "The character has a biped body plan.",
      "Use alternating leg and arm motion. The feet, hips, shoulders, and arms should change clearly between frames.",
      "For walk cycles, the leading/support leg must swap between the two contact poses; do not show the same leg forward in every frame.",
    ],
    quadruped: [
      "The character has a quadruped body plan.",
      "Use a four-legged gait with alternating support pairs. Show visible movement in all four legs across the cycle.",
    ],
    arachnid: [
      "The character has an arachnid body plan.",
      "Use an eight-legged crawling gait. Multiple legs on both sides should move in staggered alternating groups.",
      "Avoid making only two legs move.",
    ],
    insectoid: [
      "The character has an insectoid body plan.",
      "Use a multi-legged gait with staggered leg groups and readable body weight shifts.",
    ],
    serpent: [
      "The character has a serpent body plan.",
      "No legs. Animate a slithering body wave. The body curve should shift through the cycle while the head direction stays consistent.",
    ],
    flying: [
      "The character has a flying body plan.",
      "Use a wing/body flight cycle instead of walking. Show downstroke, transition, upstroke, and glide or recovery.",
    ],
    floating: [
      "The character has a floating body plan.",
      "Use a hovering locomotion loop with body bob, trailing details, and subtle squash/stretch. Do not invent walking legs unless already present.",
    ],
    mechanical: [
      "The character has a mechanical body plan.",
      "Animate locomotion through readable joint, tread, hover, rotor, piston, or chassis movement that matches the design.",
    ],
    abstract: [
      "The character has an abstract body plan.",
      "Animate movement through clear silhouette shifts, squash/stretch, drifting parts, or rhythmic form changes without inventing unrelated anatomy.",
    ],
  };
  return topologyLines[topology];
}

function buildFramePlan(action: SpriteAction, frameCount: AnimationFrameCount, topology: MotionTopology) {
  if (action === "walk") {
    if (frameCount === 4) {
      return [
        "FRAME PLAN",
        topology === "biped" ? "Frame 1: right-side/near leg support-contact pose; the opposite leg is swinging." : "Frame 1: contact pose A.",
        "Frame 2: passing or transfer pose between contacts.",
        topology === "biped" ? "Frame 3: left-side/far leg support-contact pose; this must visibly swap the support and swing legs from frame 1." : "Frame 3: contact pose B, clearly different from frame 1.",
        "Frame 4: recovery pose that leads naturally back to frame 1.",
        "Reading order must alternate support/contact: right/support > transfer > left/support > recovery. Do not repeat the same forward/support leg in every frame.",
      ].join("\n");
    }
    if (frameCount === 6) {
      return [
        "FRAME PLAN",
        topology === "biped" ? "Frame 1: right-side/near leg support-contact pose; the opposite leg is swinging." : "Frame 1: contact pose A.",
        "Frame 2: low / compression / transfer pose out of the first contact.",
        "Frame 3: passing pose A.",
        topology === "biped" ? "Frame 4: left-side/far leg support-contact pose; this must visibly swap the support and swing legs from frame 1." : "Frame 4: contact pose B, clearly different from frame 1.",
        "Frame 5: passing pose B.",
        "Frame 6: recovery / loop return pose.",
        "Reading order must alternate support/contact: right/support > transfer > pass > left/support > pass > recovery. Do not repeat the same forward/support leg in every frame.",
      ].join("\n");
    }
    return [
      "FRAME PLAN",
      topology === "biped" ? "Frame 1: right-side/near leg support-contact pose; the opposite leg is swinging." : "Frame 1: contact pose A.",
      "Frame 2: low / compression / transfer pose out of the first contact.",
      "Frame 3: passing pose A.",
      "Frame 4: lift / extension pose.",
      topology === "biped" ? "Frame 5: left-side/far leg support-contact pose; this must visibly swap the support and swing legs from frame 1." : "Frame 5: contact pose B, clearly different from frame 1.",
      "Frame 6: transfer pose B.",
      "Frame 7: passing pose B.",
      "Frame 8: recovery / loop return pose.",
      "Reading order must alternate support/contact: right/support > transfer > pass > lift > left/support > transfer > pass > recovery. Do not repeat the same forward/support leg in every frame.",
      topology === "arachnid" ? "For arachnid motion, stagger multiple leg groups across all eight frames." : "",
    ].filter(Boolean).join("\n");
  }

  if (action === "attack") {
    const plans: Record<AnimationFrameCount, string[]> = {
      4: ["Frame 1: ready / anticipation.", "Frame 2: attack start / release.", "Frame 3: impact / peak extension.", "Frame 4: recovery / return toward ready stance."],
      6: ["Frame 1: ready / pre-anticipation pose.", "Frame 2: wind-up / anticipation.", "Frame 3: attack start / release.", "Frame 4: impact / peak extension.", "Frame 5: follow-through.", "Frame 6: recovery / return toward ready stance."],
      8: ["Frame 1: ready pose.", "Frame 2: anticipation.", "Frame 3: stronger wind-up.", "Frame 4: attack start.", "Frame 5: impact / peak extension.", "Frame 6: follow-through.", "Frame 7: recoil / settle.", "Frame 8: recovery / return toward ready stance."],
    };
    return ["FRAME PLAN", ...plans[frameCount]].join("\n");
  }

  if (action === "jump") {
    const plans: Record<AnimationFrameCount, string[]> = {
      4: ["Frame 1: crouch / anticipation.", "Frame 2: rising.", "Frame 3: apex / peak.", "Frame 4: landing / recovery."],
      6: ["Frame 1: ready.", "Frame 2: crouch / anticipation.", "Frame 3: takeoff.", "Frame 4: apex.", "Frame 5: falling.", "Frame 6: landing / recovery."],
      8: ["Frame 1: ready.", "Frame 2: crouch.", "Frame 3: takeoff.", "Frame 4: rising.", "Frame 5: apex.", "Frame 6: falling.", "Frame 7: landing.", "Frame 8: recovery."],
    };
    return ["FRAME PLAN", ...plans[frameCount]].join("\n");
  }

  const idlePlans: Record<AnimationFrameCount, string[]> = {
    4: ["Frame 1: neutral pose.", "Frame 2: subtle inhale / lift.", "Frame 3: held breath or highest idle point.", "Frame 4: exhale / settle."],
    6: ["Frame 1: neutral pose.", "Frame 2: subtle inhale.", "Frame 3: highest idle point.", "Frame 4: gentle transition.", "Frame 5: exhale / settle.", "Frame 6: return toward neutral."],
    8: ["Frame 1: neutral pose.", "Frame 2: subtle inhale.", "Frame 3: lift.", "Frame 4: highest idle point.", "Frame 5: transition down.", "Frame 6: exhale.", "Frame 7: settle.", "Frame 8: return toward neutral."],
  };
  return ["FRAME PLAN", ...idlePlans[frameCount]].join("\n");
}

function buildMotionSection(input: BuildSpritePromptInput) {
  const lines = [
    "MOTION CONTRACT",
    "The animation should read as a looping locomotion cycle.",
    "The character should appear to move through a complete motion cycle while staying centered in each cell.",
    "Each frame should use a distinct pose or motion phase, but never redesign the outfit, armor, props, face, palette, or silhouette.",
    "The final frame should lead naturally back into frame 1 when the action loops.",
    input.action === "walk" ? "The two contact poses must show opposite support/leading limb groups, not the same forward limb repeated." : "",
    "Do not duplicate poses.",
    "Do not change the character's design between frames.",
    "Keep small identity details consistent across every frame, including armor plates, knee pads, belts, weapons, markings, hair shape, and accessories.",
    "Keep lighting, line weight, camera angle, and facing direction locked across the entire sheet.",
    "",
    ...buildTopologyMotion(input.motionTopology),
  ];

  if (input.action === "attack") {
    lines.splice(1, 4,
      "The attack should show clear anticipation, action, impact, and recovery.",
      "Effects should support the action without hiding the character.",
    );
  }
  if (input.action === "jump") {
    lines.splice(1, 4,
      "The jump should show clear anticipation, lift, airborne pose, and landing.",
      "Keep the facing direction and camera angle consistent through the whole jump.",
    );
  }
  if (input.action === "idle") {
    lines.splice(1, 4,
      "The idle should be subtle and loop cleanly.",
      "Use gentle breathing, hovering, or mechanical idle motion that matches the selected topology.",
    );
  }

  if (input.attackPromptModifier?.trim()) {
    lines.push("", `Attack-specific guidance: Make the attack read clearly as ${input.attackPromptModifier.trim()}.`);
  }
  if (input.userMotionGuidance?.trim()) {
    lines.push("", "USER MOTION GUIDANCE", input.userMotionGuidance.trim());
  }
  return lines.join("\n");
}

function buildRegenSection(input: BuildSpritePromptInput) {
  if (!input.regenGuidance?.trim()) return "";
  const guidance = input.regenGuidance.trim();
  const hasWrongLegOrder = input.action === "walk" && /wrong\s+leg\s+order|same\s+leg|leg\s+order/i.test(guidance);
  return [
    "REGEN CORRECTION",
    "Fix the following issues while preserving the approved references:",
    ...guidance.split(/\r?\n|,/).map((item) => item.trim()).filter(Boolean).map((item) => `- ${item}`),
    hasWrongLegOrder ? "LEG ORDER CORRECTION" : "",
    hasWrongLegOrder && input.sheet.frameCount === 4 ? "Use frame order 1 right-side/near support contact, 2 transfer/passing, 3 left-side/far support contact, 4 recovery into frame 1." : "",
    hasWrongLegOrder && input.sheet.frameCount === 6 ? "Use frame order 1 right-side/near support contact, 2 transfer/compression, 3 passing, 4 left-side/far support contact, 5 passing, 6 recovery into frame 1." : "",
    hasWrongLegOrder && input.sheet.frameCount === 8 ? "Use frame order 1 right-side/near support contact, 2 transfer/compression, 3 passing, 4 lift, 5 left-side/far support contact, 6 transfer, 7 passing, 8 recovery into frame 1." : "",
    hasWrongLegOrder ? "The two contact frames must show opposite support legs. Preserve the character identity, style, direction, frame count, and requested grid layout." : "",
    "",
    "Do not redesign the character.",
    "Do not change the selected style.",
    "Do not change the requested direction.",
    "Do not change the selected frame count.",
    "Do not change the selected sheet layout.",
    `Keep exactly ${input.sheet.frameCount} frames arranged as ${input.sheet.cols} columns x ${input.sheet.rows} rows.`,
  ].join("\n");
}

export function buildSpritePrompt(input: BuildSpritePromptInput): PromptBuildOutput {
  const references = uniqueReferences(input.references);
  const task = `Create a ${input.sheet.frameCount}-frame ${input.action === "walk" ? "walk-cycle" : input.action} sprite sheet for the referenced character in the selected visual style.`;
  const sections = [
    "TASK",
    task,
    "",
    buildReferenceSection(references),
    "",
    buildStyleSection(input.style),
    "",
    buildCameraSection(input),
    "",
    buildSheetSection(input.sheet),
    "",
    buildMotionSection(input),
    "",
    buildFramePlan(input.action, input.sheet.frameCount, input.motionTopology),
    "",
    "QUALITY RULES",
    "All frames must show the same character, same scale, same camera angle, and same style.",
    "Frames must be visibly different enough to animate through pose only, not through costume or anatomy changes.",
    "Avoid duplicated poses.",
    "Avoid changing costume, species, colors, face, markings, or body plan.",
    "Do not add, remove, swap, or relocate armor pieces, knee details, weapons, clothing trim, or facial features from frame to frame.",
    input.action === "attack" || input.action === "idle" ? "Do not use jump poses or jump-sheet references." : "",
    "",
    buildRegenSection(input),
  ].filter((section) => section.trim()).join("\n\n");

  return {
    prompt: sections,
    imageUrls: references.map((reference) => reference.url),
    referenceRoles: references,
    sheet: input.sheet,
  };
}

export function buildBaseWalkPrompt(input: BuildBaseWalkPromptInput): PromptBuildOutput {
  const sheet = getSheetSpecForFrameCount("walk", input.frameCount);
  const references = [
    buildIdentityReference(input.identityImageUrl),
    ...input.styleReferenceUrls.map(buildStyleReference),
  ];
  return buildSpritePrompt({
    gameMode: input.gameMode,
    action: "walk",
    direction: isIsoDirection(input.direction) ? input.direction : undefined,
    sideScrollerFacing: input.direction === "side-left" ? "left" : "right",
    motionTopology: input.motionTopology,
    style: input.style,
    sheet,
    userMotionGuidance: input.userMotionGuidance,
    regenGuidance: input.regenGuidance,
    references,
  });
}
