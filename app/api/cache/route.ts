import { NextRequest, NextResponse } from "next/server";
import { clearCache, getCacheDir, listCacheFiles, openCacheDir, saveRemoteImageToCache, setCacheDir } from "../../lib/server-cache";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await listCacheFiles());
  } catch (error) {
    console.error("Error reading cache:", error);
    return NextResponse.json({ error: "Failed to read cache" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const action = body.action as string | undefined;

    if (action === "set-dir") {
      if (!body.dir || typeof body.dir !== "string") {
        return NextResponse.json({ error: "Cache directory is required" }, { status: 400 });
      }
      const dir = await setCacheDir(body.dir);
      return NextResponse.json({ dir, files: [] });
    }

    if (action === "open") {
      const dir = await openCacheDir();
      return NextResponse.json({ dir });
    }

    if (action === "clear") {
      const dir = await clearCache();
      return NextResponse.json({ dir, files: [] });
    }

    if (action === "save") {
      if (!body.imageUrl || typeof body.imageUrl !== "string") {
        return NextResponse.json({ error: "imageUrl is required" }, { status: 400 });
      }
      const cached = await saveRemoteImageToCache({
        imageUrl: body.imageUrl,
        sessionId: body.sessionId,
        provider: body.provider,
        model: body.model,
        spriteId: body.spriteId,
        stage: body.stage,
      });
      return NextResponse.json(cached);
    }

    return NextResponse.json({ dir: await getCacheDir() });
  } catch (error) {
    console.error("Error updating cache:", error);
    return NextResponse.json({ error: "Failed to update cache" }, { status: 500 });
  }
}
