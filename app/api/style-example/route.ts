import { readFile } from "fs/promises";
import path from "path";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const ALLOWED_EXAMPLES = new Set([
  "32bit.png",
  "16bit.png",
  "8bit.png",
  "cartoon.png",
  "anime.png",
  "3dgame.png",
  "lowpoly.png",
  "comicbook.png",
  "storybook.png",
]);

export async function GET(request: NextRequest) {
  try {
    const file = request.nextUrl.searchParams.get("file") || "";
    if (!ALLOWED_EXAMPLES.has(file)) {
      return NextResponse.json({ error: "Unknown style example" }, { status: 404 });
    }

    const image = await readFile(path.join(process.cwd(), "a", file));
    return new NextResponse(image, {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch (error) {
    console.error("Error reading style example:", error);
    return NextResponse.json({ error: "Failed to read style example" }, { status: 500 });
  }
}
