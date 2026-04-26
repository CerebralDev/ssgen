import type { ParallaxManifest, ParallaxProjectConfig, ParallaxPromptMode } from "../types";

function slug(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48) || "layer";
}

export function parallaxLayerFilename(order: number, name: string) {
  return `${String(order).padStart(2, "0")}_${slug(name)}.png`;
}

export function buildParallaxManifest(input: {
  config: ParallaxProjectConfig;
  provider?: string;
  model?: string;
  prompts?: Array<{ layerId?: string; mode: ParallaxPromptMode; prompt: string; negativePrompt?: string }>;
}): ParallaxManifest {
  const { config } = input;
  return {
    version: 1,
    assetType: "parallax_background",
    title: config.title,
    width: config.width,
    height: config.height,
    aspectRatio: config.aspectRatio,
    createdAt: new Date().toISOString(),
    generator: {
      provider: input.provider,
      model: input.model,
    },
    scene: {
      description: config.sceneDescription,
      biome: config.biome,
      mood: config.mood,
      artStyle: config.artStyle,
      palette: config.palette,
    },
    layers: config.layers
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((layer) => ({
        id: layer.id,
        name: layer.name,
        file: parallaxLayerFilename(layer.order, layer.name),
        kind: layer.kind,
        order: layer.order,
        zIndex: layer.zIndex,
        parallaxSpeed: layer.parallaxSpeed,
        yOffset: layer.yOffset,
        scale: layer.scale,
        opacity: layer.opacity,
        width: layer.width,
        height: layer.height,
        transparent: layer.transparent,
        seamlessHorizontal: layer.seamlessHorizontal,
        tileHorizontal: layer.tileHorizontal,
        tileOverlapPercent: layer.tileOverlapPercent,
        tileOverlapSide: layer.tileOverlapSide,
      })),
    prompts: input.prompts,
  };
}
