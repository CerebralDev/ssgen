import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const FALLBACK_PRICES: Record<string, { label: string; perImage: number }> = {
  "nano-banana-pro": { label: "Nano Banana Pro", perImage: 0.15 },
  "gpt-image-2-low": { label: "GPT Image 2 Low", perImage: 0.02 },
  "gpt-image-2-medium": { label: "GPT Image 2 Medium", perImage: 0.08 },
  "gpt-image-2-high": { label: "GPT Image 2 High", perImage: 0.29 },
};

export async function POST(request: NextRequest) {
  try {
    const { imageModel, gptImageQuality, imageCount } = await request.json();
    const count = Number.isFinite(imageCount) ? Math.max(0, Number(imageCount)) : 0;
    const key = imageModel === "gpt-image-2" ? `gpt-image-2-${gptImageQuality || "high"}` : "nano-banana-pro";
    const price = FALLBACK_PRICES[key] || FALLBACK_PRICES["nano-banana-pro"];

    return NextResponse.json({
      source: "fallback",
      model: price.label,
      imageCount: count,
      perImage: price.perImage,
      total: Number((count * price.perImage).toFixed(2)),
      note: "Estimate only. Check fal.ai for current billing before large batches.",
    });
  } catch (error) {
    console.error("Error estimating cost:", error);
    return NextResponse.json({ error: "Failed to estimate cost" }, { status: 500 });
  }
}
