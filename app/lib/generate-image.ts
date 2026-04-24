import { fal } from "@fal-ai/client";

export type ImageModel = "nano-banana-pro" | "gpt-image-2";

export type AspectRatio = "1:1" | "21:9" | "9:16" | "16:9";

export type GptImageQuality = "low" | "medium" | "high";

export type CharacterGenerationSize = "512" | "768" | "1024";
export type SpriteGenerationSize = "standard" | "large";

export type GenerationSize = CharacterGenerationSize | SpriteGenerationSize;

export type NanoResolution = "1K" | "2K" | "4K";

interface GenerateImageInput {
  model: ImageModel;
  prompt: string;
  imageUrls?: string[];
  aspectRatio: AspectRatio;
  /** Optional generation size/resolution hint from UI controls. */
  generationSize?: GenerationSize;
  /** Only applied when model === "gpt-image-2". Defaults to "high". */
  gptImageQuality?: GptImageQuality;
}

interface GeneratedImage {
  url: string;
  width: number;
  height: number;
}

export async function generateImage({
  model,
  prompt,
  imageUrls,
  aspectRatio,
  generationSize,
  gptImageQuality,
}: GenerateImageInput): Promise<GeneratedImage> {
  const isEdit = Array.isArray(imageUrls) && imageUrls.length > 0;

  if (model === "gpt-image-2") {
    const endpoint = isEdit ? "openai/gpt-image-2/edit" : "openai/gpt-image-2";
    const input: Record<string, unknown> = {
      prompt,
      image_size: resolveGptImageSize(aspectRatio, generationSize),
      quality: gptImageQuality ?? "high",
      num_images: 1,
      output_format: "png",
    };
    if (isEdit) input.image_urls = imageUrls;

    const result = await fal.subscribe(endpoint, { input });
    const data = result.data as {
      images: Array<{ url: string; width: number; height: number }>;
    };
    if (!data.images?.length) throw new Error("No image generated");
    return data.images[0];
  }

  // nano-banana-pro (default)
  const endpoint = isEdit
    ? "fal-ai/nano-banana-pro/edit"
    : "fal-ai/nano-banana-pro";
  const input: Record<string, unknown> = {
    prompt,
    num_images: 1,
    aspect_ratio: aspectRatio,
    output_format: "png",
    resolution: inferNanoResolution(generationSize),
  };
  if (isEdit) input.image_urls = imageUrls;

  const result = await fal.subscribe(endpoint, { input });
  const data = result.data as {
    images: Array<{ url: string; width: number; height: number }>;
  };
  if (!data.images?.length) throw new Error("No image generated");
  return data.images[0];
}

function resolveGptImageSize(
  ar: AspectRatio,
  generationSize?: GenerationSize
): string | { width: number; height: number } {
  const sizeFromPixels = generationSizeToPixelSize(generationSize);
  if (sizeFromPixels !== undefined) {
    return resolveExactImageSize(ar, sizeFromPixels);
  }

  if (generationSize === "standard") return resolveExactImageSize(ar, 768);
  if (generationSize === "large") return resolveExactImageSize(ar, 1024);

  switch (ar) {
    case "1:1":
      return "square_hd";
    case "9:16":
      return "portrait_16_9";
    case "16:9":
      return "landscape_16_9";
    case "21:9":
      // Not a gpt-image-2 preset — build a custom size.
      // Constraints: both dims multiple of 16, max edge 3840, aspect <= 3:1,
      // total pixels between 655,360 and 8,294,400. 2688x1152 ≈ 21:9.
      return { width: 2688, height: 1152 };
  }
}

function generationSizeToPixelSize(size: GenerationSize | undefined): number | undefined {
  if (size === "512" || size === "768" || size === "1024") return Number(size);
  return undefined;
}

function resolveExactImageSize(
  ar: AspectRatio,
  shortSide: number
): { width: number; height: number } {
  const ratios: Record<AspectRatio, { width: number; height: number }> = {
    "1:1": { width: 1, height: 1 },
    "9:16": { width: 9, height: 16 },
    "16:9": { width: 16, height: 9 },
    "21:9": { width: 21, height: 9 },
  };

  const ratio = ratios[ar];
  if (ratio.width === ratio.height) {
    const size = Math.max(16, toMultipleOf16(shortSide));
    return { width: size, height: size };
  }

  if (ratio.width > ratio.height) {
    const height = Math.max(16, toMultipleOf16(shortSide));
    const width = Math.max(16, toMultipleOf16((shortSide * ratio.width) / ratio.height));
    return { width, height };
  }

  const width = Math.max(16, toMultipleOf16(shortSide));
  const height = Math.max(16, toMultipleOf16((shortSide * ratio.height) / ratio.width));
  return { width, height };
}

function toMultipleOf16(value: number): number {
  return Math.round(value / 16) * 16;
}

function inferNanoResolution(size: GenerationSize | undefined): NanoResolution {
  if (size === "large") return "2K";
  if (size === "standard" || size === "512" || size === "768" || size === "1024") return "1K";
  return "1K";
}
