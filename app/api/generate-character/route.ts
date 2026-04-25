import { NextRequest, NextResponse } from "next/server";
import { generateImage, GenerationSize } from "../../lib/generate-image";
import { GptImageQuality, normalizeProviderSelection } from "../../lib/provider-config";
import { getVisualStylePrompt } from "../../lib/visual-styles";

const VALID_GENERATION_SIZES = ["512", "768", "1024", "standard", "large"] as const;

const CHARACTER_STYLE_PROMPT = (stylePrompt: string) => `Generate a single character only, centered in the frame on a plain white background.
Visual style: ${stylePrompt}
Include proper shading, highlights, and polished readable detail for the chosen style.
The character should have well-defined features, expressive details, and rich colors.
Show in a front-facing or 3/4 view pose, standing idle, suitable for sprite sheet animation.`;

const IMAGE_TO_STYLE_PROMPT = (stylePrompt: string) => `Transform this character into the chosen visual style.
Visual style: ${stylePrompt}
IMPORTANT: Must be a FULL BODY shot showing the entire character from head to feet.
Keep the character centered in the frame on a plain white background.
Include proper shading, highlights, and polished readable detail for the chosen style.
The character should have well-defined features, expressive details, and rich colors.
Show in a front-facing or 3/4 view pose, standing idle, suitable for sprite sheet animation.
Maintain the character's key features, colors, and identity while converting the style.`;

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

export async function POST(request: NextRequest) {
  try {
    const startedAt = Date.now();
    const {
      prompt,
      imageUrl,
      provider: rawProvider,
      imageProvider,
      imageModel,
      model: rawModel,
      gptImageQuality,
      generationSize: rawGenerationSize,
      visualStyleId,
      customVisualStyle,
      styleSteering,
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
    const stylePrompt = mergeSteering(
      getVisualStylePrompt(visualStyleId, customVisualStyle),
      styleSteering
    );

    const styleReferenceInputs = normalizeImageUrlList([
      typeof styleReferenceImageUrl === "string" ? styleReferenceImageUrl : undefined,
      Array.isArray(styleReferenceImageUrls) ? styleReferenceImageUrls : undefined,
    ]);

    const imageUrlsForPrompt = imageUrl
      ? normalizeImageUrlList([imageUrl, ...styleReferenceInputs])
      : styleReferenceInputs;

    // Image-to-image mode: convert uploaded image to the chosen style
    if (imageUrl) {
      const fullPrompt = prompt
        ? `${prompt}. ${IMAGE_TO_STYLE_PROMPT(stylePrompt)}`
        : IMAGE_TO_STYLE_PROMPT(stylePrompt);

      const image = await generateImage({
        provider,
        model,
        prompt: fullPrompt,
        imageUrls: imageUrlsForPrompt,
        aspectRatio: "1:1",
        generationSize,
        gptImageQuality: quality,
      });

      return NextResponse.json({
        imageUrl: image.url,
        width: image.width,
        height: image.height,
        elapsedMs: Date.now() - startedAt,
      });
    }

    // Text-to-image mode: generate from prompt
    if (!prompt) {
      return NextResponse.json(
        { error: "Prompt or image URL is required" },
        { status: 400 }
      );
    }

    const fullPrompt = `${prompt}. ${CHARACTER_STYLE_PROMPT(stylePrompt)}`;

    const image = await generateImage({
      provider,
      model,
      prompt: fullPrompt,
      imageUrls: imageUrlsForPrompt,
      aspectRatio: "1:1",
      generationSize,
      gptImageQuality: quality,
    });

    return NextResponse.json({
      imageUrl: image.url,
      width: image.width,
      height: image.height,
      elapsedMs: Date.now() - startedAt,
    });
  } catch (error: unknown) {
    console.error("Error generating character:", error);
    // Log full error details for fal.ai validation errors
    if (error && typeof error === "object" && "body" in error) {
      console.error("Error body:", JSON.stringify((error as { body: unknown }).body, null, 2));
    }
    const message = error instanceof Error && error.message ? error.message : "Failed to generate character";
    const status = /API key|not configured|required/i.test(message) ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
