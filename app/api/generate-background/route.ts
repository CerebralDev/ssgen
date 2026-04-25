import { fal } from "@fal-ai/client";
import { NextRequest, NextResponse } from "next/server";
import { generateImage, GenerationSize, AspectRatio } from "../../lib/generate-image";
import { GptImageQuality, ImageModel, ProviderId, normalizeProviderSelection } from "../../lib/provider-config";
import { getProviderCredential } from "../../lib/runtime-credentials";
import { getVisualStylePrompt } from "../../lib/visual-styles";

const LAYER1_PROMPT = (characterPrompt: string, stylePrompt: string, guidance?: string) => {
  const prompt = `Create the SKY/BACKDROP layer for a side-scrolling game parallax background.

This is for a character: "${characterPrompt}"

Create an environment that fits this character's world. This is the FURTHEST layer - only sky and very distant elements (distant mountains, clouds, horizon).

Visual style: ${stylePrompt}
Match the character's selected style and keep the scene game-ready.
This is a wide panoramic scene.`;

  if (!guidance) return prompt;
  return `${prompt}\n\nBackground guidance: ${guidance}`;
};

const LAYER2_PROMPT = (stylePrompt: string, guidance?: string) => {
  const prompt = `Create the MIDDLE layer of a 3-layer parallax background for a side-scrolling game.

I've sent you images of: 1) the character, 2) the background/sky layer already created.

Create the character's ICONIC/CANONICAL location from their story. Use their most recognizable setting - home village, famous landmarks, signature battlegrounds.
Examples: Naruto → Hidden Leaf Village with Hokage monument, Goku → World Tournament arena, Link → Hyrule castle.

Elements should fill the frame from middle down to bottom.

Visual style: ${stylePrompt}
Match the other images and keep the scene game-ready.
IMPORTANT: Use a transparent background (checkerboard pattern) so this layer can overlay the others.`;

  if (!guidance) return prompt;
  return `${prompt}\n\nBackground guidance: ${guidance}`;
};

const LAYER3_PROMPT = (stylePrompt: string, guidance?: string) => {
  const prompt = `Create the FOREGROUND layer of a 3-layer parallax background for a side-scrolling game.

I've sent you images of: 1) the character, 2) the background/sky layer, 3) the middle layer.

Create the closest foreground elements (ground, grass, rocks, platforms - whatever fits the character's world) that complete the scene.

Visual style: ${stylePrompt}
Match the other images and keep the scene game-ready.
IMPORTANT: Use a transparent background (checkerboard pattern) so this layer can overlay the others.`;

  if (!guidance) return prompt;
  return `${prompt}\n\nBackground guidance: ${guidance}`;
};

const ISOMETRIC_MAP_PROMPT = (characterPrompt: string, stylePrompt: string, guidance?: string) => {
  const prompt = `Create a large, detailed top-down isometric game world map for a character: "${characterPrompt}". Do not place the character themselves on the map.

Style: Classic RPG top-down map, 3/4 overhead perspective.
Visual style: ${stylePrompt}

The map should include a cohesive world with:
- Winding dirt/stone paths connecting areas
- A small body of water (pond, river, or stream)
- A few small buildings or structures that fit the character's world
- Rocky areas or hills
- Various terrain types for visual interest

This is a single large continuous map image (NOT tiled, NOT a tileset). It should look like a complete, explorable game world viewed from above.

Make it colorful and inviting. Fill the entire image with map content - no empty borders.`;

  if (!guidance) return prompt;
  return `${prompt}\n\nBackground guidance: ${guidance}`;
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

async function generateLayer(
  provider: ProviderId,
  model: ImageModel,
  prompt: string,
  imageUrls: string[],
  aspectRatio: AspectRatio = "21:9",
  gptImageQuality?: GptImageQuality,
  generationSize?: GenerationSize
): Promise<{ url: string; width: number; height: number }> {
  return generateImage({ provider, model, prompt, imageUrls, aspectRatio, gptImageQuality, generationSize });
}

async function removeBackground(
  imageUrl: string
): Promise<{ url: string; width: number; height: number }> {
  const falKey = getProviderCredential("fal");
  if (!falKey) {
    throw new Error("FAL API key is required for background removal. Add it in Settings or set FAL_KEY.");
  }
  fal.config({ credentials: falKey });
  const result = await fal.subscribe("fal-ai/bria/background/remove", {
    input: {
      image_url: imageUrl,
    },
  });

  const data = result.data as {
    image: { url: string; width: number; height: number };
  };

  if (!data.image) {
    throw new Error("Background removal failed");
  }

  return {
    url: data.image.url,
    width: data.image.width,
    height: data.image.height,
  };
}

export async function POST(request: NextRequest) {
  try {
    const startedAt = Date.now();
    const {
      characterImageUrl,
      characterPrompt,
      mode, // Optional: "side-scroller" | "isometric"
      regenerateLayer, // Optional: 1, 2, or 3 to regenerate only that layer
      existingLayers, // Optional: { layer1Url, layer2Url, layer3Url } for single layer regen
      provider: rawProvider,
      imageProvider,
      imageModel,
      model: rawModel,
      gptImageQuality,
      visualStyleId,
      customVisualStyle,
      generationSize: rawGenerationSize,
      backgroundPromptGuidance,
      backgroundGuidance,
      styleReferenceImageUrl,
      styleReferenceImageUrls,
    } = await request.json();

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
    const generationSize = parseGenerationSize(rawGenerationSize);
    const stylePrompt = getVisualStylePrompt(visualStyleId, customVisualStyle);
    const backgroundGuidanceText = typeof backgroundPromptGuidance === "string" && backgroundPromptGuidance.trim()
      ? backgroundPromptGuidance.trim()
      : typeof backgroundGuidance === "string" && backgroundGuidance.trim()
      ? backgroundGuidance.trim()
      : "";
    const styleReferenceInputs = normalizeImageUrlList([
      typeof styleReferenceImageUrl === "string" ? styleReferenceImageUrl : undefined,
      Array.isArray(styleReferenceImageUrls) ? styleReferenceImageUrls : undefined,
    ]);

    if (!characterImageUrl || !characterPrompt) {
      return NextResponse.json(
        { error: "Character image URL and prompt are required" },
        { status: 400 }
      );
    }

    // Isometric map generation - single large map image
    if (mode === "isometric") {
      const map = await generateLayer(
        provider,
        model,
        ISOMETRIC_MAP_PROMPT(characterPrompt, stylePrompt, backgroundGuidanceText),
        normalizeImageUrlList([characterImageUrl, styleReferenceInputs]),
        "1:1",
        quality,
        generationSize
      );
      return NextResponse.json({
        mapUrl: map.url,
        width: map.width,
        height: map.height,
        elapsedMs: Date.now() - startedAt,
      });
    }

    // Single layer regeneration
    if (regenerateLayer && existingLayers) {
      if (regenerateLayer === 1) {
        const layer1 = await generateLayer(
          provider,
          model,
          LAYER1_PROMPT(characterPrompt, stylePrompt, backgroundGuidanceText),
          normalizeImageUrlList([characterImageUrl, styleReferenceInputs]),
          "21:9",
          quality,
          generationSize
        );
        return NextResponse.json({
          layer1Url: layer1.url,
          layer2Url: existingLayers.layer2Url,
          layer3Url: existingLayers.layer3Url,
          width: layer1.width,
          height: layer1.height,
          elapsedMs: Date.now() - startedAt,
        });
      } else if (regenerateLayer === 2) {
        const layer2Raw = await generateLayer(
          provider,
          model,
          LAYER2_PROMPT(stylePrompt, backgroundGuidanceText),
          normalizeImageUrlList([characterImageUrl, existingLayers.layer1Url, styleReferenceInputs]),
          "21:9",
          quality,
          generationSize
        );
        const layer2 = await removeBackground(layer2Raw.url);
        return NextResponse.json({
          layer1Url: existingLayers.layer1Url,
          layer2Url: layer2.url,
          layer3Url: existingLayers.layer3Url,
          width: layer2.width,
          height: layer2.height,
          elapsedMs: Date.now() - startedAt,
        });
      } else if (regenerateLayer === 3) {
        const layer3Raw = await generateLayer(
          provider,
          model,
          LAYER3_PROMPT(stylePrompt, backgroundGuidanceText),
          normalizeImageUrlList([characterImageUrl, existingLayers.layer1Url, existingLayers.layer2Url, styleReferenceInputs]),
          "21:9",
          quality,
          generationSize
        );
        const layer3 = await removeBackground(layer3Raw.url);
        return NextResponse.json({
          layer1Url: existingLayers.layer1Url,
          layer2Url: existingLayers.layer2Url,
          layer3Url: layer3.url,
          width: layer3.width,
          height: layer3.height,
          elapsedMs: Date.now() - startedAt,
        });
      }
    }

    // Generate all layers
    // Layer 1: Sky/Background (furthest)
    const layer1 = await generateLayer(
      provider,
      model,
      LAYER1_PROMPT(characterPrompt, stylePrompt, backgroundGuidanceText),
      normalizeImageUrlList([characterImageUrl, styleReferenceInputs]),
      "21:9",
      quality,
      generationSize
    );

    // Layer 2: Midground - needs character + layer 1 as reference
    const layer2Raw = await generateLayer(
      provider,
      model,
      LAYER2_PROMPT(stylePrompt, backgroundGuidanceText),
      normalizeImageUrlList([characterImageUrl, layer1.url, styleReferenceInputs]),
      "21:9",
      quality,
      generationSize
    );

    // Remove background from layer 2
    const layer2 = await removeBackground(layer2Raw.url);

    // Layer 3: Foreground - needs character + layer 1 + layer 2 as reference
    const layer3Raw = await generateLayer(
      provider,
      model,
      LAYER3_PROMPT(stylePrompt, backgroundGuidanceText),
      normalizeImageUrlList([characterImageUrl, layer1.url, layer2.url, styleReferenceInputs]),
      "21:9",
      quality,
      generationSize
    );

    // Remove background from layer 3
    const layer3 = await removeBackground(layer3Raw.url);

    return NextResponse.json({
      layer1Url: layer1.url,
      layer2Url: layer2.url,
      layer3Url: layer3.url,
      // Also return dimensions (they should all be the same)
      width: layer1.width,
      height: layer1.height,
      elapsedMs: Date.now() - startedAt,
    });
  } catch (error) {
    console.error("Error generating background layers:", error);
    if (error && typeof error === "object" && "body" in error) {
      console.error("Background generation error body:", JSON.stringify((error as { body: unknown }).body, null, 2));
    }
    const message = error instanceof Error && error.message ? error.message : "Failed to generate background layers";
    const status = /API key|not configured|required/i.test(message) ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
