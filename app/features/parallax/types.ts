import type { GptImageQuality, ImageModel, ProviderId } from "../../lib/provider-config";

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

export type ParallaxLayerStatus = "idle" | "queued" | "generating" | "cleaning" | "processing" | "complete" | "error";

export interface ParallaxPromptPart {
  text: string;
  dynamic?: boolean;
  source?: string;
}

export interface ParallaxLayerSpec {
  id: string;
  name: string;
  kind: ParallaxLayerKind;
  order: number;
  zIndex: number;
  parallaxSpeed: number;
  yOffset: number;
  scale: number;
  opacity: number;
  visible: boolean;
  locked?: boolean;
  contents: string[];
  exclusions: string[];
  transparent: boolean;
  seamlessHorizontal: boolean;
  tileHorizontal: boolean;
  tileOverlapPercent: number;
  tileOverlapSide: "left" | "right";
  seamlessVertical?: boolean;
  prompt?: string;
  negativePrompt?: string;
  imageUrl?: string;
  originalImageUrl?: string;
  cleanedImageUrl?: string;
  source?: "generated" | "loaded" | "cleaned" | "edited" | "processed";
  processingReport?: string;
  localPath?: string;
  width?: number;
  height?: number;
  status?: ParallaxLayerStatus;
  error?: string;
}

export interface ParallaxProjectConfig {
  assetType: "parallax_background";
  title: string;
  sceneDescription: string;
  biome: string;
  mood: string;
  timeOfDay: string;
  weather: string;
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
  avoidCenterFocalObject: boolean;
  leaveGameplayCorridor: boolean;
  references: {
    styleReferenceUrl?: string;
    conceptReferenceUrl?: string;
    paletteReferenceUrl?: string;
  };
  backend?: string;
  model?: string;
}

export interface BuildParallaxPromptInput {
  mode: ParallaxPromptMode;
  config: ParallaxProjectConfig;
  selectedLayerId?: string;
  variantInstructions?: string;
  regenerateMode?: "fresh" | "tweakExisting";
}

export interface BuiltParallaxPrompt {
  prompt: string;
  parts: ParallaxPromptPart[];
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
    yOffset: number;
    scale: number;
    opacity: number;
    width?: number;
    height?: number;
    transparent: boolean;
    seamlessHorizontal: boolean;
    tileHorizontal: boolean;
    tileOverlapPercent: number;
    tileOverlapSide: "left" | "right";
  }>;
  prompts?: Array<{
    layerId?: string;
    mode: ParallaxPromptMode;
    prompt: string;
    negativePrompt?: string;
  }>;
}

export interface ParallaxGenerationRequest {
  mode: Exclude<ParallaxPromptMode, "layerPlan" | "styleMatch" | "variant"> | "concept" | "singleLayer" | "seamlessFix";
  config: ParallaxProjectConfig;
  selectedLayerId?: string;
  provider?: ProviderId;
  imageProvider?: ProviderId;
  imageModel?: ImageModel;
  model?: ImageModel;
  gptImageQuality?: GptImageQuality;
  referenceImageUrl?: string;
  variantInstructions?: string;
  regenerateMode?: "fresh" | "tweakExisting";
  promptOverride?: string;
}
