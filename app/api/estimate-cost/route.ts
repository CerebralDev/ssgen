import { NextRequest, NextResponse } from "next/server";
import { getModelLabel, normalizeProviderSelection } from "../../lib/provider-config";

export const dynamic = "force-dynamic";

const FALLBACK_PRICES: Record<string, { label: string; perImage: number }> = {
  "fal:nano-banana-pro": { label: "Nano Banana Pro", perImage: 0.15 },
  "fal:gpt-image-2:low": { label: "GPT Image 2 via fal Low", perImage: 0.02 },
  "fal:gpt-image-2:medium": { label: "GPT Image 2 via fal Medium", perImage: 0.08 },
  "fal:gpt-image-2:high": { label: "GPT Image 2 via fal High", perImage: 0.29 },
  "openai:gpt-image-2:low": { label: "OpenAI GPT Image 2 Low", perImage: 0.01 },
  "openai:gpt-image-2:medium": { label: "OpenAI GPT Image 2 Medium", perImage: 0.05 },
  "openai:gpt-image-2:high": { label: "OpenAI GPT Image 2 High", perImage: 0.21 },
  "openai:gpt-image-1.5:low": { label: "OpenAI GPT Image 1.5 Low", perImage: 0.009 },
  "openai:gpt-image-1.5:medium": { label: "OpenAI GPT Image 1.5 Medium", perImage: 0.034 },
  "openai:gpt-image-1.5:high": { label: "OpenAI GPT Image 1.5 High", perImage: 0.133 },
  "openai:gpt-image-1:low": { label: "OpenAI GPT Image 1 Low", perImage: 0.01 },
  "openai:gpt-image-1:medium": { label: "OpenAI GPT Image 1 Medium", perImage: 0.04 },
  "openai:gpt-image-1:high": { label: "OpenAI GPT Image 1 High", perImage: 0.16 },
  "openai:gpt-image-1-mini:low": { label: "OpenAI GPT Image 1 Mini Low", perImage: 0.004 },
  "openai:gpt-image-1-mini:medium": { label: "OpenAI GPT Image 1 Mini Medium", perImage: 0.018 },
  "openai:gpt-image-1-mini:high": { label: "OpenAI GPT Image 1 Mini High", perImage: 0.07 },
};

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { imageModel, model, provider, imageProvider, gptImageQuality, imageCount } = body;
    const selection = normalizeProviderSelection({ provider, imageProvider, imageModel, model });
    const count = Number.isFinite(imageCount) ? Math.max(0, Number(imageCount)) : 0;
    const quality = gptImageQuality === "low" || gptImageQuality === "medium" || gptImageQuality === "high"
      ? gptImageQuality
      : "high";
    const key = selection.model === "nano-banana-pro"
      ? `${selection.provider}:${selection.model}`
      : `${selection.provider}:${selection.model}:${quality}`;
    const price = FALLBACK_PRICES[key] || {
      label: getModelLabel(selection.provider, selection.model),
      perImage: 0.1,
    };

    return NextResponse.json({
      source: "fallback",
      provider: selection.provider,
      model: price.label,
      imageCount: count,
      perImage: price.perImage,
      total: Number((count * price.perImage).toFixed(2)),
      note: "Estimate only. Check the selected provider's current billing before large batches.",
    });
  } catch (error) {
    console.error("Error estimating cost:", error);
    return NextResponse.json({ error: "Failed to estimate cost" }, { status: 500 });
  }
}
