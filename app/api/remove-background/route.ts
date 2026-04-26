import { fal } from "@fal-ai/client";
import { NextRequest, NextResponse } from "next/server";
import { generateImage } from "../../lib/generate-image";
import { type GptImageQuality, normalizeProviderSelection } from "../../lib/provider-config";
import { getProviderCredential } from "../../lib/runtime-credentials";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { imageUrl, guidance } = body;

    if (!imageUrl) {
      return NextResponse.json(
        { error: "Image URL is required" },
        { status: 400 }
      );
    }

    const { provider, model } = normalizeProviderSelection({
      provider: body.provider,
      imageProvider: body.imageProvider,
      imageModel: body.imageModel,
      model: body.model,
    });
    const quality: GptImageQuality | undefined =
      body.gptImageQuality === "low" || body.gptImageQuality === "medium" || body.gptImageQuality === "high"
        ? body.gptImageQuality
        : undefined;

    if (provider === "openai") {
      const cleanupPrompt = [
        "Edit this parallax game background layer into a clean transparent PNG layer.",
        "Remove fake transparency grids, checkerboards, flat mattes, and unwanted background fill.",
        "Keep the actual painted layer objects, silhouettes, texture, scale, palette, and lighting.",
        "Preserve or create real alpha transparency around everything that is not part of this layer.",
        "Do not add text, UI, borders, labels, watermarks, characters, or new objects.",
        typeof guidance === "string" && guidance.trim() ? `Extra cleanup guidance: ${guidance.trim()}` : "",
      ].filter(Boolean).join("\n");
      const image = await generateImage({
        provider,
        model,
        prompt: cleanupPrompt,
        imageUrls: [imageUrl],
        aspectRatio: "16:9",
        generationSize: "standard",
        gptImageQuality: quality,
      });
      return NextResponse.json({
        imageUrl: image.url,
        width: image.width,
        height: image.height,
      });
    }

    const falKey = getProviderCredential("fal");
    if (!falKey) {
      return NextResponse.json(
        { error: "FAL API key is required for background removal. Add it in Settings or set FAL_KEY." },
        { status: 400 }
      );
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
      return NextResponse.json(
        { error: "Background removal failed" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      imageUrl: data.image.url,
      width: data.image.width,
      height: data.image.height,
    });
  } catch (error) {
    console.error("Error removing background:", error);
    return NextResponse.json(
      { error: "Failed to remove background" },
      { status: 500 }
    );
  }
}
