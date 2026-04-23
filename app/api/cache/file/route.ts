import { NextRequest, NextResponse } from "next/server";
import { readCachedFile } from "../../../lib/server-cache";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const relativePath = request.nextUrl.searchParams.get("path");
    if (!relativePath) {
      return NextResponse.json({ error: "path is required" }, { status: 400 });
    }
    const file = await readCachedFile(relativePath);
    const contentType = relativePath.endsWith(".jpg") || relativePath.endsWith(".jpeg")
      ? "image/jpeg"
      : relativePath.endsWith(".webp")
      ? "image/webp"
      : "image/png";
    return new NextResponse(file, { headers: { "Content-Type": contentType } });
  } catch (error) {
    console.error("Error reading cached file:", error);
    return NextResponse.json({ error: "Failed to read cached file" }, { status: 404 });
  }
}
