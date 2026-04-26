import { PARALLAX_STYLE_LABELS } from "../defaults";
import type {
  BuildParallaxPromptInput,
  BuiltParallaxPrompt,
  ParallaxLayerSpec,
  ParallaxPromptPart,
  ParallaxProjectConfig,
} from "../types";

function artStyleText(config: ParallaxProjectConfig) {
  if (config.artStyle === "custom" && config.customStyleText?.trim()) {
    return config.customStyleText.trim();
  }
  const base = PARALLAX_STYLE_LABELS[config.artStyle] || config.artStyle;
  const texture = `${config.textureDensity} texture density`;
  const outline = `${config.outlineStyle} outline treatment`;
  return `${base} for ${config.gameGenre}. ${texture}. ${outline}.`;
}

function lineList(items: string[]) {
  return items.length ? items.map((item) => `- ${item}`).join("\n") : "- none specified";
}

function layerList(config: ParallaxProjectConfig) {
  return config.layers
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((layer) => `- ${layer.order}: ${layer.name} (${layer.kind}, speed ${layer.parallaxSpeed})`)
    .join("\n");
}

function referenceRoles(config: ParallaxProjectConfig) {
  const roles: string[] = [];
  if (config.references.conceptReferenceUrl?.trim()) {
    roles.push("Image 1: composed scene reference. Preserve scene identity, major composition, lighting, mood, and depth structure.");
  }
  if (config.references.styleReferenceUrl?.trim()) {
    roles.push(`${roles.length ? "Image 2" : "Image 1"}: style reference. Match the visual style, palette, outline treatment, texture density, and mood.`);
  }
  if (config.references.paletteReferenceUrl?.trim()) {
    roles.push(`${roles.length ? `Image ${roles.length + 1}` : "Image 1"}: palette reference. Match the color family and value structure without copying unrelated subject matter.`);
  }
  return roles.length ? `\n\nREFERENCE IMAGE ROLES\n${roles.join("\n")}` : "";
}

function globalRules(config: ParallaxProjectConfig) {
  const rules = [
    "No text, no labels, no watermark, no logos, no UI.",
  ];
  if (config.noCharacters) {
    rules.push("No characters, no player sprite, no enemies, no NPCs, no creatures.");
  }
  if (config.artStyle === "pixel_art" || config.artStyle === "dark_fantasy_pixel" || config.outlineStyle === "pixel") {
    rules.push("Crisp pixel art only. Clean silhouettes. Limited cohesive palette. No blur. No painterly smearing. No photorealistic texture. No anti-aliased soft edges.");
  }
  if (config.gameplayReadability) {
    rules.push("Keep gameplay silhouettes readable and avoid noisy detail in the lower gameplay corridor.");
  }
  return rules.join("\n");
}

function transparentInstruction(layer: ParallaxLayerSpec) {
  if (!layer.transparent) {
    return "Opaque background is allowed for this layer. Sky/backdrop layers may fill the full canvas.";
  }
  return "Actual alpha transparency required.\nTransparent pixels must be real alpha, not a painted checkerboard or grid.\nDo not render gray-and-white checkerboard squares.\nDo not render a fake transparency pattern.\nNo background fill.\nNo sky fill.\nLeave transparent gaps where other layers should show through.";
}

function seamlessInstruction(layer: ParallaxLayerSpec) {
  if (!layer.seamlessHorizontal) return "This layer does not need to tile horizontally.";
  return "Horizontally seamless / loopable.\nLeft and right edges must connect naturally.\nAvoid unique focal landmarks at the extreme left or right edge unless they tile cleanly.";
}

function negativePrompt(config: ParallaxProjectConfig, layer?: ParallaxLayerSpec) {
  const terms = [
    "text",
    "labels",
    "watermark",
    "logo",
    "UI",
    "frame border",
    "sprite sheet",
    "animation frames",
    "character turnaround",
  ];
  if (config.noCharacters) terms.push("characters", "player sprite", "enemies", "NPCs", "creatures");
  if (layer?.transparent) terms.push("solid background fill", "checkerboard baked into image", "white matte", "alpha halo");
  if (layer?.transparent) terms.push("fake transparent grid", "gray checkerboard", "white checkerboard", "checker pattern");
  return terms.join(", ");
}

function selectedLayer(config: ParallaxProjectConfig, layerId?: string) {
  return config.layers.find((layer) => layer.id === layerId) || config.layers[0];
}

function dynamicTokens(config: ParallaxProjectConfig, layer?: ParallaxLayerSpec, guidance?: string) {
  return [
    { text: config.sceneDescription, source: "Scene description" },
    { text: config.biome, source: "Biome" },
    { text: config.timeOfDay, source: "Time" },
    { text: config.weather, source: "Weather" },
    { text: config.gameGenre, source: "Genre" },
    { text: PARALLAX_STYLE_LABELS[config.artStyle] || config.artStyle, source: "Art style" },
    { text: config.customStyleText || "", source: "Custom style" },
    { text: config.palette, source: "Palette" },
    { text: config.lighting, source: "Lighting" },
    { text: config.mood, source: "Mood" },
    { text: config.aspectRatio, source: "Aspect ratio" },
    { text: `${config.width}x${config.height}`, source: "Canvas size" },
    { text: String(config.layerCount), source: "Layer count" },
    { text: guidance || "", source: "Prompt guidance" },
    ...(layer
      ? [
          { text: layer.name, source: "Selected layer name" },
          { text: layer.kind, source: "Selected layer kind" },
          { text: layer.parallaxSpeed.toFixed(2), source: "Selected layer speed" },
          ...layer.contents.map((text) => ({ text, source: "Selected layer contents" })),
          ...layer.exclusions.map((text) => ({ text, source: "Selected layer exclusions" })),
        ]
      : []),
  ].filter((token) => token.text.trim().length > 1);
}

function annotatePrompt(prompt: string, config: ParallaxProjectConfig, layer?: ParallaxLayerSpec, guidance?: string): ParallaxPromptPart[] {
  const tokens = dynamicTokens(config, layer, guidance)
    .sort((a, b) => b.text.length - a.text.length)
    .slice(0, 80);
  const parts: ParallaxPromptPart[] = [];
  let cursor = 0;

  while (cursor < prompt.length) {
    let best: { text: string; source: string; index: number } | null = null;
    for (const token of tokens) {
      const index = prompt.indexOf(token.text, cursor);
      if (index === -1) continue;
      if (!best || index < best.index || (index === best.index && token.text.length > best.text.length)) {
        best = { text: token.text, source: token.source, index };
      }
    }
    if (!best) {
      parts.push({ text: prompt.slice(cursor) });
      break;
    }
    if (best.index > cursor) parts.push({ text: prompt.slice(cursor, best.index) });
    parts.push({ text: best.text, dynamic: true, source: best.source });
    cursor = best.index + best.text.length;
  }

  return parts.length ? parts : [{ text: prompt }];
}

function builtPrompt(
  prompt: string,
  config: ParallaxProjectConfig,
  layer: ParallaxLayerSpec | undefined,
  guidance: string | undefined,
  rest: Omit<BuiltParallaxPrompt, "prompt" | "parts">,
): BuiltParallaxPrompt {
  return {
    prompt,
    parts: annotatePrompt(prompt, config, layer, guidance),
    ...rest,
  };
}

function conceptPrompt(config: ParallaxProjectConfig) {
  return `TASK
Create a wide 2D game background concept for a side-scrolling parallax scene.

SCENE
${config.sceneDescription}
Biome/location: ${config.biome}
Time/weather: ${config.timeOfDay}, ${config.weather}

VISUAL STYLE
${artStyleText(config)}
Palette: ${config.palette}
Lighting: ${config.lighting}
Mood: ${config.mood}

COMPOSITION
Ultra-wide horizontal composition.
Clear depth from foreground to far background.
${config.noCharacters ? "No characters." : ""}
${config.noUi ? "No UI." : ""}
${config.noText ? "No text." : ""}
${config.noWatermark ? "No logo or watermark." : ""}
${config.leaveGameplayCorridor ? "Leave a readable gameplay corridor in the lower third." : ""}
${config.avoidCenterFocalObject ? "Keep important silhouettes away from the exact center." : ""}

PARALLAX DESIGN
Design the scene so it can be separated into these layers:
${layerList(config)}

TECHNICAL CONSTRAINTS
Game-ready background concept.
Aspect ratio: ${config.aspectRatio}
Requested canvas: ${config.width}x${config.height}
Crisp readable shapes.
Strong silhouette separation.
No merged foreground/background objects that would be impossible to separate.
No painterly blur unless explicitly part of atmospheric depth.

GLOBAL RULES
${globalRules(config)}${referenceRoles(config)}`;
}

function layerPlanPrompt(config: ParallaxProjectConfig) {
  return `TASK
Analyze or design this scene as a layered parallax game background.

SCENE
${config.sceneDescription}

STYLE
${artStyleText(config)}
Palette: ${config.palette}
Mood: ${config.mood}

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
${config.layerCount}

REQUIREMENTS
Use clear independent depth planes.
The sky layer may be opaque.
All non-sky layers should usually be transparent.
Most layers should be horizontally seamless for side-scrolling.
Do not include characters, UI, text, labels, logos, or watermarks.${referenceRoles(config)}`;
}

function singleLayerPrompt(
  config: ParallaxProjectConfig,
  layer: ParallaxLayerSpec,
  guidance?: string,
  regenerateMode?: "fresh" | "tweakExisting",
) {
  return `TASK
Create ONLY layer ${layer.order}: ${layer.name} from the parallax scene.
${regenerateMode === "tweakExisting" ? "\nUse the supplied existing layer image as the visual reference. Preserve the layer identity and improve only what the guidance requests." : ""}

LAYER ROLE
This layer contains only:
${lineList(layer.contents)}

This layer must exclude:
${lineList(layer.exclusions)}

STYLE LOCK
Match the configured style:
${artStyleText(config)}
Palette: ${config.palette}
Lighting: ${config.lighting}
Mood: ${config.mood}

TRANSPARENCY / BACKGROUND
${transparentInstruction(layer)}

TILEABILITY
${seamlessInstruction(layer)}

${guidance?.trim() ? `REGENERATION GUIDANCE\n${guidance.trim()}\n` : ""}

GAME CONSTRAINTS
Objects must belong clearly to one depth plane.
Do not connect foreground objects to background objects.
Leave transparent gaps where other layers should show through.
Keep this layer independently usable.
This must be usable as an independent 2D side-scrolling parallax PNG layer.
Keep edges clean.
Avoid anti-aliased halos.
Avoid cropped objects unless they intentionally continue offscreen.

GLOBAL RULES
${globalRules(config)}${referenceRoles(config)}`;
}

function seamlessFixPrompt(config: ParallaxProjectConfig, layer: ParallaxLayerSpec) {
  return `TASK
Make this parallax layer horizontally seamless for side-scrolling use.

PRESERVE
Preserve the exact art style, palette, lighting direction, object types, scale, transparency, and mood.

CHANGE ONLY
Change only the left and right edge continuity so the image can loop horizontally.
Blend the horizontal join while preserving transparent alpha where this layer is transparent.

DO NOT CHANGE
Do not redesign the layer.
Do not add characters, enemies, UI, text, labels, logos, borders, or new focal landmarks.
Do not change the layer role.
${layer.transparent ? "Do not add background fill if this is a transparent layer." : ""}
Do not render checkerboard transparency.

LAYER ROLE
${layer.name}: ${lineList(layer.contents)}

STYLE
${artStyleText(config)}
Palette: ${config.palette}
Mood: ${config.mood}${referenceRoles(config)}`;
}

function variantPrompt(config: ParallaxProjectConfig, instructions?: string) {
  return `TASK
Create a matching parallax background variant.

BASE SCENE
${config.sceneDescription}

VARIANT INSTRUCTIONS
${instructions?.trim() || "Create a fresh variation that preserves the same game use case."}

PRESERVE
Preserve layer structure, approximate composition, gameplay readability, art style, palette family, and parallax usability.

CONSTRAINTS
No text, no labels, no watermark, no UI, no characters unless explicitly requested.
Keep the result suitable for the same layer pipeline and export format.${referenceRoles(config)}`;
}

export function buildParallaxPrompt(input: BuildParallaxPromptInput): BuiltParallaxPrompt {
  const { config, mode } = input;
  const layer = selectedLayer(config, input.selectedLayerId);

  if (mode === "layerPlan") {
    const prompt = layerPlanPrompt(config);
    return builtPrompt(prompt, config, undefined, input.variantInstructions, {
      negativePrompt: negativePrompt(config),
      expectedOutput: "layer_plan_text",
      wantsTransparency: false,
      wantsSeamlessHorizontal: config.seamlessHorizontal,
      suggestedOutputFormat: "png",
    });
  }

  if (mode === "singleLayer") {
    const prompt = singleLayerPrompt(config, layer, input.variantInstructions, input.regenerateMode);
    return builtPrompt(prompt, config, layer, input.variantInstructions, {
      negativePrompt: negativePrompt(config, layer),
      expectedOutput: "single_layer_image",
      wantsTransparency: layer.transparent,
      wantsSeamlessHorizontal: layer.seamlessHorizontal,
      suggestedOutputFormat: "png",
    });
  }

  if (mode === "seamlessFix") {
    const prompt = seamlessFixPrompt(config, layer);
    return builtPrompt(prompt, config, layer, input.variantInstructions, {
      negativePrompt: negativePrompt(config, layer),
      expectedOutput: "seamless_layer_image",
      wantsTransparency: layer.transparent,
      wantsSeamlessHorizontal: true,
      suggestedOutputFormat: "png",
    });
  }

  if (mode === "variant" || mode === "styleMatch") {
    const prompt = variantPrompt(config, input.variantInstructions);
    return builtPrompt(prompt, config, undefined, input.variantInstructions, {
      negativePrompt: negativePrompt(config),
      expectedOutput: "variant_image",
      wantsTransparency: false,
      wantsSeamlessHorizontal: config.seamlessHorizontal,
      suggestedOutputFormat: "png",
    });
  }

  const prompt = conceptPrompt(config);
  return builtPrompt(prompt, config, undefined, input.variantInstructions, {
    negativePrompt: negativePrompt(config),
    expectedOutput: "concept_image",
    wantsTransparency: false,
    wantsSeamlessHorizontal: config.seamlessHorizontal,
    suggestedOutputFormat: "png",
  });
}
