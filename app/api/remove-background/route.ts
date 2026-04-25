import { fal } from "@fal-ai/client";
import { NextRequest, NextResponse } from "next/server";
import { getProviderCredential } from "../../lib/runtime-credentials";

export async function POST(request: NextRequest) {
  try {
    const { imageUrl } = await request.json();

    if (!imageUrl) {
      return NextResponse.json(
        { error: "Image URL is required" },
        { status: 400 }
      );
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
