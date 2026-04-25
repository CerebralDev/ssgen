import { spawn } from "child_process";
import { promises as fs } from "fs";
import path from "path";

const CONFIG_FILE = path.join(process.cwd(), ".sprite-cache-config.json");
const DEFAULT_CACHE_DIR = path.join(process.cwd(), "generated-cache");

interface CacheConfig {
  dir?: string;
}

export interface CachedFile {
  name: string;
  relativePath: string;
  size: number;
  modifiedAt: string;
}

function safeSegment(value: string) {
  return value.replace(/[^a-z0-9._-]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "item";
}

export async function getCacheDir() {
  try {
    const raw = await fs.readFile(CONFIG_FILE, "utf8");
    const config = JSON.parse(raw) as CacheConfig;
    if (config.dir) return path.resolve(config.dir);
  } catch {
    // Use default below.
  }
  return DEFAULT_CACHE_DIR;
}

export async function setCacheDir(dir: string) {
  const resolved = path.resolve(dir);
  await fs.mkdir(resolved, { recursive: true });
  await fs.writeFile(CONFIG_FILE, JSON.stringify({ dir: resolved }, null, 2), "utf8");
  return resolved;
}

export async function listCacheFiles() {
  const dir = await getCacheDir();
  await fs.mkdir(dir, { recursive: true });
  const files: CachedFile[] = [];

  async function walk(current: string) {
    const entries = await fs.readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else {
        const stats = await fs.stat(fullPath);
        files.push({
          name: entry.name,
          relativePath: path.relative(dir, fullPath).replace(/\\/g, "/"),
          size: stats.size,
          modifiedAt: stats.mtime.toISOString(),
        });
      }
    }
  }

  await walk(dir);
  return { dir, files };
}

export async function saveRemoteImageToCache(input: {
  imageUrl: string;
  sessionId?: string;
  provider?: string;
  model?: string;
  spriteId?: string;
  stage?: string;
}) {
  const dir = await getCacheDir();
  const session = safeSegment(input.sessionId || new Date().toISOString().slice(0, 10));
  const provider = safeSegment(input.provider || "provider");
  const model = safeSegment(input.model || "unknown-model");
  const sprite = safeSegment(input.spriteId || "image");
  const stage = safeSegment(input.stage || "generated");

  await fs.mkdir(path.join(dir, session, provider, model, stage), { recursive: true });

  const response = await fetch(input.imageUrl);
  if (!response.ok) throw new Error(`Failed to download image: ${response.status}`);
  const arrayBuffer = await response.arrayBuffer();
  const bytes = Buffer.from(arrayBuffer);
  const contentType = response.headers.get("content-type") || "";
  const ext = contentType.includes("jpeg") ? "jpg" : contentType.includes("webp") ? "webp" : "png";
  const fileName = `${sprite}-${Date.now()}.${ext}`;
  const fullPath = path.join(dir, session, provider, model, stage, fileName);
  await fs.writeFile(fullPath, bytes);

  const relativePath = path.relative(dir, fullPath).replace(/\\/g, "/");
  return {
    path: fullPath,
    relativePath,
    url: `/api/cache/file?path=${encodeURIComponent(relativePath)}`,
  };
}

export async function clearCache() {
  const dir = await getCacheDir();
  const resolved = path.resolve(dir);
  if (resolved === path.parse(resolved).root) throw new Error("Refusing to clear filesystem root");
  await fs.rm(resolved, { recursive: true, force: true });
  await fs.mkdir(resolved, { recursive: true });
  return resolved;
}

export async function openCacheDir() {
  const dir = await getCacheDir();
  await fs.mkdir(dir, { recursive: true });
  if (process.platform === "win32") {
    spawn("explorer.exe", [dir], { detached: true, stdio: "ignore" }).unref();
  } else if (process.platform === "darwin") {
    spawn("open", [dir], { detached: true, stdio: "ignore" }).unref();
  } else {
    spawn("xdg-open", [dir], { detached: true, stdio: "ignore" }).unref();
  }
  return dir;
}

export async function readCachedFile(relativePath: string) {
  const dir = await getCacheDir();
  const fullPath = path.resolve(dir, relativePath);
  const root = path.resolve(dir);
  if (!fullPath.startsWith(root)) throw new Error("Invalid cache file path");
  return fs.readFile(fullPath);
}
