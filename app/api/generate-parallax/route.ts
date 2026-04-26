import { NextRequest, NextResponse } from "next/server";
import { generateImage, type AspectRatio } from "../../lib/generate-image";
import { type GptImageQuality, normalizeProviderSelection } from "../../lib/provider-config";
import { buildParallaxPrompt } from "../../features/parallax/prompts/buildParallaxPrompt";
import type { ParallaxGenerationRequest, ParallaxProjectConfig } from "../../features/parallax/types";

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

function aspectRatioForProvider(config: ParallaxProjectConfig): AspectRatio {
  if (config.aspectRatio === "16:9") return "16:9";
  return "21:9";
}

function generationReferences(config: ParallaxProjectConfig, mode: ParallaxGenerationRequest["mode"], referenceImageUrl?: string) {
  const refs = normalizeImageUrlList([
    mode === "seamlessFix" ? referenceImageUrl : undefined,
    config.references.conceptReferenceUrl,
    config.references.styleReferenceUrl,
    config.references.paletteReferenceUrl,
  ]);
  return refs;
}

export async function POST(request: NextRequest) {
  try {
    const startedAt = Date.now();
    const payload = (await request.json()) as ParallaxGenerationRequest;
    const { mode, config, selectedLayerId, referenceImageUrl, variantInstructions, regenerateMode } = payload;

    if (!config || config.assetType !== "parallax_background") {
      return NextResponse.json({ error: "Parallax background config is required" }, { status: 400 });
    }
    if (mode !== "concept" && mode !== "singleLayer" && mode !== "seamlessFix") {
      return NextResponse.json({ error: "Unsupported parallax generation mode" }, { status: 400 });
    }
    if ((mode === "singleLayer" || mode === "seamlessFix") && !selectedLayerId) {
      return NextResponse.json({ error: "A selected layer is required" }, { status: 400 });
    }

    const { provider, model } = normalizeProviderSelection({
      provider: payload.provider,
      imageProvider: payload.imageProvider,
      imageModel: payload.imageModel,
      model: payload.model,
    });
    const quality: GptImageQuality | undefined =
      payload.gptImageQuality === "low" || payload.gptImageQuality === "medium" || payload.gptImageQuality === "high"
        ? payload.gptImageQuality
        : undefined;

    const built = buildParallaxPrompt({ mode, config, selectedLayerId, variantInstructions, regenerateMode });
    const image = await generateImage({
      provider,
      model,
      prompt: typeof payload.promptOverride === "string" && payload.promptOverride.trim() ? payload.promptOverride.trim() : built.prompt,
      imageUrls: generationReferences(config, mode, referenceImageUrl),
      aspectRatio: aspectRatioForProvider(config),
      generationSize: config.width >= 3500 || config.height >= 1400 ? "large" : "standard",
      gptImageQuality: quality,
    });

    return NextResponse.json({
      imageUrl: image.url,
      width: image.width,
      height: image.height,
      elapsedMs: Date.now() - startedAt,
      prompt: built.prompt,
      negativePrompt: built.negativePrompt,
      expectedOutput: built.expectedOutput,
      wantsTransparency: built.wantsTransparency,
      wantsSeamlessHorizontal: built.wantsSeamlessHorizontal,
    });
  } catch (error) {
    console.error("Error generating parallax background:", error);
    const message = error instanceof Error && error.message ? error.message : "Failed to generate parallax background";
    const status = /API key|not configured|required/i.test(message) ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
