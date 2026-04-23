"use client";

import { useState, useRef, useEffect, useCallback, lazy, Suspense } from "react";
import { VISUAL_STYLES, type VisualStyleId } from "./lib/visual-styles";

// Dynamically import sandbox components to avoid SSR issues
const PixiSandbox = lazy(() => import("./components/PixiSandbox"));
const IsometricSandbox = lazy(() => import("./components/IsometricSandbox"));

// Scale defaults kept in sync with the sandbox components
const DEFAULT_SIDE_SCROLLER_SCALES = { walk: 1, jump: 1, attack: 1.35, idle: 1 };
const DEFAULT_ISOMETRIC_SCALES = {
  walkDown: 1, walkUp: 1, walkSide: 1, walkDownRight: 1, walkUpRight: 1,
  jump: 1,
  attackDown: 1, attackUp: 1, attackSide: 1.45, attackDownRight: 1.2, attackUpRight: 1.2,
  idle: 1,
};

const STYLE_EXAMPLES: Partial<Record<VisualStyleId, string>> = {
  "pixel-32": "32bit.png",
  "pixel-16": "16bit.png",
  "pixel-8": "8bit.png",
  cartoon: "cartoon.png",
  anime: "anime.png",
  "3d-game-asset": "3dgame.png",
  "low-poly": "lowpoly.png",
  "comic-book": "comicbook.png",
  storybook: "storybook.png",
};

// Fal Logo SVG component
const FalLogo = ({ className = "", size = 32 }: { className?: string; size?: number }) => (
  <svg 
    viewBox="0 0 624 624" 
    fill="currentColor" 
    xmlns="http://www.w3.org/2000/svg"
    width={size}
    height={size}
    className={className}
  >
    <path fillRule="evenodd" clipRule="evenodd" d="M402.365 0C413.17 0.000231771 421.824 8.79229 422.858 19.5596C432.087 115.528 508.461 191.904 604.442 201.124C615.198 202.161 624 210.821 624 221.638V402.362C624 413.179 615.198 421.839 604.442 422.876C508.461 432.096 432.087 508.472 422.858 604.44C421.824 615.208 413.17 624 402.365 624H221.635C210.83 624 202.176 615.208 201.142 604.44C191.913 508.472 115.538 432.096 19.5576 422.876C8.80183 421.839 0 413.179 0 402.362V221.638C0 210.821 8.80183 202.161 19.5576 201.124C115.538 191.904 191.913 115.528 201.142 19.5596C202.176 8.79215 210.83 0 221.635 0H402.365ZM312 124C208.17 124 124 208.17 124 312C124 415.83 208.17 500 312 500C415.83 500 500 415.83 500 312C500 208.17 415.83 124 312 124Z"/>
  </svg>
);

// Fal Spinner component
const FalSpinner = ({ size = 48 }: { size?: number }) => (
  <FalLogo className="fal-spinner" size={size} />
);

type Step = 1 | 2 | 3 | 4 | 5 | 6;
type GameMode = "side-scroller" | "isometric";
type ImageModel = "nano-banana-pro" | "gpt-image-2";
type GptImageQuality = "low" | "medium" | "high";
type IsoMovementMode = "4-way" | "8-way";
type IsoAction = "walk" | "jump" | "attack" | "idle";
type IsoDirection = "N" | "NE" | "E" | "SE" | "S" | "SW" | "W" | "NW";

interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Frame {
  dataUrl: string;
  x: number;
  y: number;
  width: number;
  height: number;
  // Bounding box of actual content (non-transparent pixels) within this frame
  contentBounds: BoundingBox;
}

interface ZipFile {
  name: string;
  data: Uint8Array;
}

interface IsoSprite {
  id: string;
  label: string;
  action: IsoAction;
  direction: IsoDirection;
  apiType: string;
  generated: boolean;
  sourceId?: string;
  flipX?: boolean;
  url: string | null;
  bgRemovedUrl: string | null;
  cachedUrl?: string | null;
  cachedBgUrl?: string | null;
  width?: number;
  height?: number;
  frames: Frame[];
}

interface CharacterCandidate {
  styleId: VisualStyleId;
  styleLabel: string;
  imageUrl: string;
  sourceImageUrl: string;
  width?: number;
  height?: number;
}

interface SpriteGenerationProgress {
  total: number;
  completed: number;
  currentLabel: string | null;
  completedLabels: string[];
}

interface FloatingPreview {
  label: string;
  src: string;
  x: number;
  y: number;
  caption?: string;
}

interface CancelledGenerationSummary {
  completed: number;
  total: number;
  remaining: number;
}

interface CostEstimate {
  source: string;
  model: string;
  imageCount: number;
  perImage: number;
  total: number;
  note: string;
}

interface CacheInfo {
  dir: string;
  files: { name: string; relativePath: string; size: number; modifiedAt: string }[];
}

// Get bounding box of non-transparent pixels in image data
function getContentBounds(ctx: CanvasRenderingContext2D, width: number, height: number): BoundingBox {
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = data[(y * width + x) * 4 + 3];
      if (alpha > 10) { // Threshold for "visible" pixel
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
  }
  
  // If no content found, return full frame
  if (minX > maxX || minY > maxY) {
    return { x: 0, y: 0, width, height };
  }
  
  return {
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}

const textEncoder = new TextEncoder();
let crcTable: Uint32Array | null = null;

function getCrcTable() {
  if (crcTable) return crcTable;
  crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[n] = c >>> 0;
  }
  return crcTable;
}

function crc32(data: Uint8Array) {
  const table = getCrcTable();
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = table[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dataUrlToBytes(dataUrl: string) {
  const base64 = dataUrl.split(",")[1] || "";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function getDosDateTime() {
  const now = new Date();
  const time =
    (now.getHours() << 11) |
    (now.getMinutes() << 5) |
    Math.floor(now.getSeconds() / 2);
  const date =
    ((now.getFullYear() - 1980) << 9) |
    ((now.getMonth() + 1) << 5) |
    now.getDate();
  return { time, date };
}

function createZipBlob(files: ZipFile[]) {
  const { time, date } = getDosDateTime();
  const chunks: Uint8Array[] = [];
  const centralDirectory: Uint8Array[] = [];
  let offset = 0;

  const writeUint16 = (view: DataView, viewOffset: number, value: number) => {
    view.setUint16(viewOffset, value, true);
  };
  const writeUint32 = (view: DataView, viewOffset: number, value: number) => {
    view.setUint32(viewOffset, value >>> 0, true);
  };

  files.forEach((file) => {
    const nameBytes = textEncoder.encode(file.name);
    const checksum = crc32(file.data);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const localView = new DataView(localHeader.buffer);
    writeUint32(localView, 0, 0x04034b50);
    writeUint16(localView, 4, 20);
    writeUint16(localView, 6, 0);
    writeUint16(localView, 8, 0);
    writeUint16(localView, 10, time);
    writeUint16(localView, 12, date);
    writeUint32(localView, 14, checksum);
    writeUint32(localView, 18, file.data.length);
    writeUint32(localView, 22, file.data.length);
    writeUint16(localView, 26, nameBytes.length);
    writeUint16(localView, 28, 0);
    localHeader.set(nameBytes, 30);

    chunks.push(localHeader, file.data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(centralHeader.buffer);
    writeUint32(centralView, 0, 0x02014b50);
    writeUint16(centralView, 4, 20);
    writeUint16(centralView, 6, 20);
    writeUint16(centralView, 8, 0);
    writeUint16(centralView, 10, 0);
    writeUint16(centralView, 12, time);
    writeUint16(centralView, 14, date);
    writeUint32(centralView, 16, checksum);
    writeUint32(centralView, 20, file.data.length);
    writeUint32(centralView, 24, file.data.length);
    writeUint16(centralView, 28, nameBytes.length);
    writeUint16(centralView, 30, 0);
    writeUint16(centralView, 32, 0);
    writeUint16(centralView, 34, 0);
    writeUint16(centralView, 36, 0);
    writeUint32(centralView, 38, 0);
    writeUint32(centralView, 42, offset);
    centralHeader.set(nameBytes, 46);
    centralDirectory.push(centralHeader);

    offset += localHeader.length + file.data.length;
  });

  const centralDirectoryOffset = offset;
  const centralDirectorySize = centralDirectory.reduce((sum, chunk) => sum + chunk.length, 0);
  chunks.push(...centralDirectory);

  const endRecord = new Uint8Array(22);
  const endView = new DataView(endRecord.buffer);
  writeUint32(endView, 0, 0x06054b50);
  writeUint16(endView, 4, 0);
  writeUint16(endView, 6, 0);
  writeUint16(endView, 8, files.length);
  writeUint16(endView, 10, files.length);
  writeUint32(endView, 12, centralDirectorySize);
  writeUint32(endView, 16, centralDirectoryOffset);
  writeUint16(endView, 20, 0);
  chunks.push(endRecord);

  const blobParts: BlobPart[] = chunks.map((chunk) =>
    chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength) as ArrayBuffer
  );
  return new Blob(blobParts, { type: "application/zip" });
}

const ISO_DIRECTION_LABELS: Record<IsoDirection, string> = {
  N: "North",
  NE: "North East",
  E: "East",
  SE: "South East",
  S: "South",
  SW: "South West",
  W: "West",
  NW: "North West",
};

const ISO_BASE_GENERATED: Array<Omit<IsoSprite, "url" | "bgRemovedUrl" | "frames">> = [
  { id: "walk-S", label: "Walk South", action: "walk", direction: "S", apiType: "walk-down", generated: true },
  { id: "walk-N", label: "Walk North", action: "walk", direction: "N", apiType: "walk-up", generated: true },
  { id: "walk-E", label: "Walk East", action: "walk", direction: "E", apiType: "walk-side", generated: true },
  { id: "walk-W", label: "Walk West", action: "walk", direction: "W", apiType: "walk-side", generated: false, sourceId: "walk-E", flipX: true },
];

const ISO_DIAGONAL_GENERATED: Array<Omit<IsoSprite, "url" | "bgRemovedUrl" | "frames">> = [
  { id: "walk-SE", label: "Walk South East", action: "walk", direction: "SE", apiType: "walk-down-right", generated: true },
  { id: "walk-SW", label: "Walk South West", action: "walk", direction: "SW", apiType: "walk-down-right", generated: false, sourceId: "walk-SE", flipX: true },
  { id: "walk-NE", label: "Walk North East", action: "walk", direction: "NE", apiType: "walk-up-right", generated: true },
  { id: "walk-NW", label: "Walk North West", action: "walk", direction: "NW", apiType: "walk-up-right", generated: false, sourceId: "walk-NE", flipX: true },
];

const ISO_ACTION_TYPES: Record<Exclude<IsoAction, "idle">, Record<IsoDirection, string>> = {
  walk: {
    S: "walk-down", N: "walk-up", E: "walk-side", W: "walk-side",
    SE: "walk-down-right", SW: "walk-down-right", NE: "walk-up-right", NW: "walk-up-right",
  },
  jump: {
    S: "jump-down", N: "jump-up", E: "jump-side", W: "jump-side",
    SE: "jump-down-right", SW: "jump-down-right", NE: "jump-up-right", NW: "jump-up-right",
  },
  attack: {
    S: "attack-down", N: "attack-up", E: "attack-side", W: "attack-side",
    SE: "attack-down-right", SW: "attack-down-right", NE: "attack-up-right", NW: "attack-up-right",
  },
};

function buildIsoSprites(options: {
  movementMode: IsoMovementMode;
  includeJump: boolean;
  includeAttack: boolean;
  includeIdle: boolean;
}) {
  const directions: IsoDirection[] = options.movementMode === "8-way"
    ? ["S", "N", "E", "W", "SE", "SW", "NE", "NW"]
    : ["S", "N", "E", "W"];
  const generatedDirections = directions.filter((direction) => !["W", "SW", "NW"].includes(direction));
  const specs: Array<Omit<IsoSprite, "url" | "bgRemovedUrl" | "frames">> = [
    ...ISO_BASE_GENERATED,
    ...(options.movementMode === "8-way" ? ISO_DIAGONAL_GENERATED : []),
  ];

  (["jump", "attack"] as const).forEach((action) => {
    if ((action === "jump" && !options.includeJump) || (action === "attack" && !options.includeAttack)) return;
    directions.forEach((direction) => {
      const sourceDirection = direction === "W" ? "E" : direction === "SW" ? "SE" : direction === "NW" ? "NE" : undefined;
      specs.push({
        id: `${action}-${direction}`,
        label: `${action === "jump" ? "Jump" : "Attack"} ${ISO_DIRECTION_LABELS[direction]}`,
        action,
        direction,
        apiType: ISO_ACTION_TYPES[action][direction],
        generated: generatedDirections.includes(direction),
        sourceId: sourceDirection ? `${action}-${sourceDirection}` : undefined,
        flipX: Boolean(sourceDirection),
      });
    });
  });

  if (options.includeIdle) {
    specs.push({
      id: "idle-S",
      label: "Idle",
      action: "idle",
      direction: "S",
      apiType: "idle-iso",
      generated: true,
    });
  }

  return specs.map((spec) => ({ ...spec, url: null, bgRemovedUrl: null, frames: [] }));
}

function getGeneratedIsoCount(options: {
  movementMode: IsoMovementMode;
  includeJump: boolean;
  includeAttack: boolean;
  includeIdle: boolean;
}) {
  return buildIsoSprites(options).filter((sprite) => sprite.generated).length;
}

function formatCost(amount: number) {
  return `$${amount.toFixed(2)}`;
}

function isLocalUrl(url: string | null | undefined) {
  return Boolean(url && (url.startsWith("/") || url.includes("localhost") || url.startsWith("data:")));
}

function isAbortLikeError(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}

function flipDataUrlHorizontal(dataUrl: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Could not create canvas for mirrored image"));
        return;
      }
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(img, 0, 0);
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = () => reject(new Error("Could not load image for mirroring"));
    img.src = dataUrl;
  });
}

export default function Home() {
  // Step management
  const [currentStep, setCurrentStep] = useState<Step>(1);
  const [completedSteps, setCompletedSteps] = useState<Set<number>>(new Set());

  // Game mode: side-scroller or isometric
  const [gameMode, setGameMode] = useState<GameMode>("side-scroller");

  // Image model: global selection applied to every generation call
  const [imageModel, setImageModel] = useState<ImageModel>("nano-banana-pro");
  // Quality tier for gpt-image-2 (ignored by nano-banana-pro)
  const [gptImageQuality, setGptImageQuality] = useState<GptImageQuality>("high");
  const [visualStyleId, setVisualStyleId] = useState<VisualStyleId>("pixel-32");
  const [selectedVisualStyleIds, setSelectedVisualStyleIds] = useState<VisualStyleId[]>(["pixel-32"]);
  const [customVisualStyle, setCustomVisualStyle] = useState("");
  const [isoMovementMode, setIsoMovementMode] = useState<IsoMovementMode>("4-way");
  const [isoIncludeJump, setIsoIncludeJump] = useState(false);
  const [isoIncludeAttack, setIsoIncludeAttack] = useState(false);
  const [isoIncludeIdle, setIsoIncludeIdle] = useState(false);
  const [promptEnhancement, setPromptEnhancement] = useState("");
  const [regeneratePromptEnhancement, setRegeneratePromptEnhancement] = useState("");
  const [costEstimate, setCostEstimate] = useState<CostEstimate | null>(null);
  const [cacheInfo, setCacheInfo] = useState<CacheInfo | null>(null);
  const [cacheDirInput, setCacheDirInput] = useState("");
  const [isCachePanelOpen, setIsCachePanelOpen] = useState(false);
  const [cacheStatus, setCacheStatus] = useState<string | null>(null);
  const [generationSessionId, setGenerationSessionId] = useState(() => `session-${Date.now()}`);
  const [stylePreview, setStylePreview] = useState<{ label: string; src: string } | null>(null);
  const [floatingPreview, setFloatingPreview] = useState<FloatingPreview | null>(null);
  const [attackPromptModifier, setAttackPromptModifier] = useState("");
  const [spriteGenerationProgress, setSpriteGenerationProgress] = useState<SpriteGenerationProgress | null>(null);
  const [regeneratingCharacterStyleId, setRegeneratingCharacterStyleId] = useState<VisualStyleId | null>(null);
  const [showCancelGenerationConfirm, setShowCancelGenerationConfirm] = useState(false);
  const [cancelledGenerationSummary, setCancelledGenerationSummary] = useState<CancelledGenerationSummary | null>(null);
  const selectedVisualStyles = VISUAL_STYLES.filter((style) => selectedVisualStyleIds.includes(style.id));
  const visualStyleRequest = { visualStyleId, customVisualStyle };
  const spriteGenerationCancelledRef = useRef(false);
  const spriteGenerationControllerRef = useRef<AbortController | null>(null);
  const pendingIsoSpecsRef = useRef<IsoSprite[]>([]);
  const partialGeneratedSpritesRef = useRef<IsoSprite[]>([]);
  const pendingSideTypesRef = useRef<Array<"walk" | "jump" | "attack" | "idle">>([]);
  const generatedSideResultsRef = useRef<Partial<Record<"walk" | "jump" | "attack" | "idle", string>>>({});

  // Per-sprite manual scale multipliers for the sandbox
  const [sideScrollerScales, setSideScrollerScales] = useState(DEFAULT_SIDE_SCROLLER_SCALES);
  const [isometricScales, setIsometricScales] = useState(DEFAULT_ISOMETRIC_SCALES);

  // Map zoom multiplier (isometric only)
  const [isometricMapScale, setIsometricMapScale] = useState(1);

  // Per-layer vertical offsets for side-scroller custom background (px)
  const [customBgLayerOffsets, setCustomBgLayerOffsets] = useState<[number, number, number]>([0, 0, 0]);

  // Step 1: Character generation
  const [characterInputMode, setCharacterInputMode] = useState<"text" | "image">("text");
  const [characterPrompt, setCharacterPrompt] = useState("");
  const [inputImageUrl, setInputImageUrl] = useState("");
  const [characterImageUrl, setCharacterImageUrl] = useState<string | null>(null);
  const [characterSourceImageUrl, setCharacterSourceImageUrl] = useState<string | null>(null);
  const [characterCandidates, setCharacterCandidates] = useState<CharacterCandidate[]>([]);
  const [isGeneratingCharacter, setIsGeneratingCharacter] = useState(false);

  // Step 2: Sprite sheet generation (walk + jump + attack + idle)
  const [walkSpriteSheetUrl, setWalkSpriteSheetUrl] = useState<string | null>(null);
  const [jumpSpriteSheetUrl, setJumpSpriteSheetUrl] = useState<string | null>(null);
  const [attackSpriteSheetUrl, setAttackSpriteSheetUrl] = useState<string | null>(null);
  const [idleSpriteSheetUrl, setIdleSpriteSheetUrl] = useState<string | null>(null);
  const [isGeneratingSpriteSheet, setIsGeneratingSpriteSheet] = useState(false);
  const [isoSprites, setIsoSprites] = useState<IsoSprite[]>([]);

  // Step 3: Background removal (walk + jump + attack + idle)
  const [walkBgRemovedUrl, setWalkBgRemovedUrl] = useState<string | null>(null);
  const [jumpBgRemovedUrl, setJumpBgRemovedUrl] = useState<string | null>(null);
  const [attackBgRemovedUrl, setAttackBgRemovedUrl] = useState<string | null>(null);
  const [idleBgRemovedUrl, setIdleBgRemovedUrl] = useState<string | null>(null);
  const [isRemovingBg, setIsRemovingBg] = useState(false);

  // Step 4: Frame extraction (grid-based) - walk
  const [walkGridCols, setWalkGridCols] = useState(2);
  const [walkGridRows, setWalkGridRows] = useState(2);
  const [walkVerticalDividers, setWalkVerticalDividers] = useState<number[]>([]);
  const [walkHorizontalDividers, setWalkHorizontalDividers] = useState<number[]>([]);
  const [walkExtractedFrames, setWalkExtractedFrames] = useState<Frame[]>([]);
  const [walkSpriteSheetDimensions, setWalkSpriteSheetDimensions] = useState({ width: 0, height: 0 });
  const walkSpriteSheetRef = useRef<HTMLImageElement>(null);

  // Step 4: Frame extraction (grid-based) - jump
  const [jumpGridCols, setJumpGridCols] = useState(2);
  const [jumpGridRows, setJumpGridRows] = useState(2);
  const [jumpVerticalDividers, setJumpVerticalDividers] = useState<number[]>([]);
  const [jumpHorizontalDividers, setJumpHorizontalDividers] = useState<number[]>([]);
  const [jumpExtractedFrames, setJumpExtractedFrames] = useState<Frame[]>([]);
  const [jumpSpriteSheetDimensions, setJumpSpriteSheetDimensions] = useState({ width: 0, height: 0 });
  const jumpSpriteSheetRef = useRef<HTMLImageElement>(null);

  // Step 4: Frame extraction (grid-based) - attack
  const [attackGridCols, setAttackGridCols] = useState(2);
  const [attackGridRows, setAttackGridRows] = useState(2);
  const [attackVerticalDividers, setAttackVerticalDividers] = useState<number[]>([]);
  const [attackHorizontalDividers, setAttackHorizontalDividers] = useState<number[]>([]);
  const [attackExtractedFrames, setAttackExtractedFrames] = useState<Frame[]>([]);
  const [attackSpriteSheetDimensions, setAttackSpriteSheetDimensions] = useState({ width: 0, height: 0 });
  const attackSpriteSheetRef = useRef<HTMLImageElement>(null);

  // Step 4: Frame extraction (grid-based) - idle
  const [idleGridCols, setIdleGridCols] = useState(2);
  const [idleGridRows, setIdleGridRows] = useState(2);
  const [idleVerticalDividers, setIdleVerticalDividers] = useState<number[]>([]);
  const [idleHorizontalDividers, setIdleHorizontalDividers] = useState<number[]>([]);
  const [idleExtractedFrames, setIdleExtractedFrames] = useState<Frame[]>([]);
  const [idleSpriteSheetDimensions, setIdleSpriteSheetDimensions] = useState({ width: 0, height: 0 });
  const idleSpriteSheetRef = useRef<HTMLImageElement>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  
  // Which sprite sheet is being edited
  const [activeSheet, setActiveSheet] = useState<"walk" | "jump" | "attack" | "idle">("walk");

  // Step 5: Animation preview
  const [currentFrameIndex, setCurrentFrameIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [fps, setFps] = useState(8);
  const [direction, setDirection] = useState<"right" | "left">("right");
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Step 6: Sandbox
  const [backgroundMode, setBackgroundMode] = useState<"default" | "custom">("default");
  const [customBackgroundLayers, setCustomBackgroundLayers] = useState<{
    layer1Url: string | null;
    layer2Url: string | null;
    layer3Url: string | null;
  }>({ layer1Url: null, layer2Url: null, layer3Url: null });
  const [isGeneratingBackground, setIsGeneratingBackground] = useState(false);

  // Isometric map
  const [isometricMapUrl, setIsometricMapUrl] = useState<string | null>(null);

  // Isometric idle sprite (front-facing)
  const [isoIdleUrl, setIsoIdleUrl] = useState<string | null>(null);
  const [isoIdleBgUrl, setIsoIdleBgUrl] = useState<string | null>(null);
  const [isoIdleFrames, setIsoIdleFrames] = useState<Frame[]>([]);
  const [isoIdleDimensions, setIsoIdleDimensions] = useState({ width: 0, height: 0 });

  // Isometric attack sprites (3 directions: down, up, side — right is flipped side)
  const [isoAttackDownUrl, setIsoAttackDownUrl] = useState<string | null>(null);
  const [isoAttackUpUrl, setIsoAttackUpUrl] = useState<string | null>(null);
  const [isoAttackSideUrl, setIsoAttackSideUrl] = useState<string | null>(null);
  const [isoAttackDownBgUrl, setIsoAttackDownBgUrl] = useState<string | null>(null);
  const [isoAttackUpBgUrl, setIsoAttackUpBgUrl] = useState<string | null>(null);
  const [isoAttackSideBgUrl, setIsoAttackSideBgUrl] = useState<string | null>(null);
  const [isoAttackDownFrames, setIsoAttackDownFrames] = useState<Frame[]>([]);
  const [isoAttackUpFrames, setIsoAttackUpFrames] = useState<Frame[]>([]);
  const [isoAttackSideFrames, setIsoAttackSideFrames] = useState<Frame[]>([]);
  const [isoAttackDownDimensions, setIsoAttackDownDimensions] = useState({ width: 0, height: 0 });
  const [isoAttackUpDimensions, setIsoAttackUpDimensions] = useState({ width: 0, height: 0 });
  const [isoAttackSideDimensions, setIsoAttackSideDimensions] = useState({ width: 0, height: 0 });

  // Error handling
  const [error, setError] = useState<string | null>(null);

  // Initialize walk divider positions when grid changes
  useEffect(() => {
    if (walkSpriteSheetDimensions.width > 0) {
      const vPositions: number[] = [];
      for (let i = 1; i < walkGridCols; i++) {
        vPositions.push((i / walkGridCols) * 100);
      }
      setWalkVerticalDividers(vPositions);

      const hPositions: number[] = [];
      for (let i = 1; i < walkGridRows; i++) {
        hPositions.push((i / walkGridRows) * 100);
      }
      setWalkHorizontalDividers(hPositions);
    }
  }, [walkGridCols, walkGridRows, walkSpriteSheetDimensions.width]);

  // Initialize jump divider positions when grid changes
  useEffect(() => {
    if (jumpSpriteSheetDimensions.width > 0) {
      const vPositions: number[] = [];
      for (let i = 1; i < jumpGridCols; i++) {
        vPositions.push((i / jumpGridCols) * 100);
      }
      setJumpVerticalDividers(vPositions);

      const hPositions: number[] = [];
      for (let i = 1; i < jumpGridRows; i++) {
        hPositions.push((i / jumpGridRows) * 100);
      }
      setJumpHorizontalDividers(hPositions);
    }
  }, [jumpGridCols, jumpGridRows, jumpSpriteSheetDimensions.width]);

  // Initialize attack divider positions when grid changes
  useEffect(() => {
    if (attackSpriteSheetDimensions.width > 0) {
      const vPositions: number[] = [];
      for (let i = 1; i < attackGridCols; i++) {
        vPositions.push((i / attackGridCols) * 100);
      }
      setAttackVerticalDividers(vPositions);

      const hPositions: number[] = [];
      for (let i = 1; i < attackGridRows; i++) {
        hPositions.push((i / attackGridRows) * 100);
      }
      setAttackHorizontalDividers(hPositions);
    }
  }, [attackGridCols, attackGridRows, attackSpriteSheetDimensions.width]);

  // Initialize idle divider positions when grid changes
  useEffect(() => {
    if (idleSpriteSheetDimensions.width > 0) {
      const vPositions: number[] = [];
      for (let i = 1; i < idleGridCols; i++) {
        vPositions.push((i / idleGridCols) * 100);
      }
      setIdleVerticalDividers(vPositions);

      const hPositions: number[] = [];
      for (let i = 1; i < idleGridRows; i++) {
        hPositions.push((i / idleGridRows) * 100);
      }
      setIdleHorizontalDividers(hPositions);
    }
  }, [idleGridCols, idleGridRows, idleSpriteSheetDimensions.width]);

  // Extract walk frames when divider positions change
  // Guard: wait for dividers to be initialized (non-empty) before extracting
  useEffect(() => {
    if (walkBgRemovedUrl && walkSpriteSheetDimensions.width > 0 && walkVerticalDividers.length > 0 && walkHorizontalDividers.length > 0) {
      extractWalkFrames();
    }
  }, [walkBgRemovedUrl, walkVerticalDividers, walkHorizontalDividers, walkSpriteSheetDimensions]);

  // Extract jump frames when divider positions change
  useEffect(() => {
    if (jumpBgRemovedUrl && jumpSpriteSheetDimensions.width > 0 && jumpVerticalDividers.length > 0 && jumpHorizontalDividers.length > 0) {
      extractJumpFrames();
    }
  }, [jumpBgRemovedUrl, jumpVerticalDividers, jumpHorizontalDividers, jumpSpriteSheetDimensions]);

  // Extract attack frames when divider positions change
  useEffect(() => {
    if (attackBgRemovedUrl && attackSpriteSheetDimensions.width > 0 && attackVerticalDividers.length > 0 && attackHorizontalDividers.length > 0) {
      extractAttackFrames();
    }
  }, [attackBgRemovedUrl, attackVerticalDividers, attackHorizontalDividers, attackSpriteSheetDimensions]);

  // Extract idle frames when divider positions change
  useEffect(() => {
    if (idleBgRemovedUrl && idleSpriteSheetDimensions.width > 0 && idleVerticalDividers.length > 0 && idleHorizontalDividers.length > 0) {
      extractIdleFrames();
    }
  }, [idleBgRemovedUrl, idleVerticalDividers, idleHorizontalDividers, idleSpriteSheetDimensions]);

  // Auto-extract isometric attack frames (always 2x2 grid, no manual dividers)
  const autoExtractFrames = useCallback((
    bgRemovedUrl: string,
    setFrames: (frames: Frame[]) => void,
    setDimensions: (dims: { width: number; height: number }) => void,
  ) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      setDimensions({ width: img.naturalWidth, height: img.naturalHeight });
      const frames: Frame[] = [];
      const cols = 2, rows = 2;
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const startX = Math.round((col / cols) * img.width);
          const endX = Math.round(((col + 1) / cols) * img.width);
          const startY = Math.round((row / rows) * img.height);
          const endY = Math.round(((row + 1) / rows) * img.height);
          const frameWidth = endX - startX;
          const frameHeight = endY - startY;
          const canvas = document.createElement("canvas");
          canvas.width = frameWidth;
          canvas.height = frameHeight;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(img, startX, startY, frameWidth, frameHeight, 0, 0, frameWidth, frameHeight);
            const contentBounds = getContentBounds(ctx, frameWidth, frameHeight);
            frames.push({ dataUrl: canvas.toDataURL("image/png"), x: startX, y: startY, width: frameWidth, height: frameHeight, contentBounds });
          }
        }
      }
      setFrames(frames);
    };
    img.src = bgRemovedUrl;
  }, []);

  const extractFramesFromUrl = useCallback((bgRemovedUrl: string): Promise<{ frames: Frame[]; width: number; height: number }> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        const frames: Frame[] = [];
        const cols = 2;
        const rows = 2;
        for (let row = 0; row < rows; row++) {
          for (let col = 0; col < cols; col++) {
            const startX = Math.round((col / cols) * img.naturalWidth);
            const endX = Math.round(((col + 1) / cols) * img.naturalWidth);
            const startY = Math.round((row / rows) * img.naturalHeight);
            const endY = Math.round(((row + 1) / rows) * img.naturalHeight);
            const frameWidth = endX - startX;
            const frameHeight = endY - startY;
            const canvas = document.createElement("canvas");
            canvas.width = frameWidth;
            canvas.height = frameHeight;
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.drawImage(img, startX, startY, frameWidth, frameHeight, 0, 0, frameWidth, frameHeight);
              const contentBounds = getContentBounds(ctx, frameWidth, frameHeight);
              frames.push({
                dataUrl: canvas.toDataURL("image/png"),
                x: startX,
                y: startY,
                width: frameWidth,
                height: frameHeight,
                contentBounds,
              });
            }
          }
        }
        resolve({ frames, width: img.naturalWidth, height: img.naturalHeight });
      };
      img.onerror = () => reject(new Error("Failed to load sprite sheet for frame extraction"));
      img.src = bgRemovedUrl;
    });
  }, []);

  useEffect(() => {
    if (isoAttackDownBgUrl) autoExtractFrames(isoAttackDownBgUrl, setIsoAttackDownFrames, setIsoAttackDownDimensions);
  }, [isoAttackDownBgUrl, autoExtractFrames]);

  useEffect(() => {
    if (isoAttackUpBgUrl) autoExtractFrames(isoAttackUpBgUrl, setIsoAttackUpFrames, setIsoAttackUpDimensions);
  }, [isoAttackUpBgUrl, autoExtractFrames]);

  useEffect(() => {
    if (isoAttackSideBgUrl) autoExtractFrames(isoAttackSideBgUrl, setIsoAttackSideFrames, setIsoAttackSideDimensions);
  }, [isoAttackSideBgUrl, autoExtractFrames]);

  useEffect(() => {
    if (isoIdleBgUrl) autoExtractFrames(isoIdleBgUrl, setIsoIdleFrames, setIsoIdleDimensions);
  }, [isoIdleBgUrl, autoExtractFrames]);

  useEffect(() => {
    if (gameMode !== "isometric") return;
    const pending = isoSprites.filter((sprite) => sprite.bgRemovedUrl && sprite.frames.length === 0);
    if (pending.length === 0) return;
    let cancelled = false;
    Promise.all(pending.map(async (sprite) => {
      const extracted = await extractFramesFromUrl(sprite.bgRemovedUrl!);
      return { id: sprite.id, ...extracted };
    }))
      .then((results) => {
        if (cancelled) return;
        setIsoSprites((prev) => prev.map((sprite) => {
          const result = results.find((item) => item.id === sprite.id);
          if (result) return { ...sprite, frames: result.frames, width: result.width, height: result.height };
          const source = results.find((item) => item.id === sprite.sourceId);
          if (source) return { ...sprite, frames: source.frames, width: source.width, height: source.height };
          return sprite;
        }));
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to extract isometric frames"));
    return () => {
      cancelled = true;
    };
  }, [gameMode, isoSprites, extractFramesFromUrl]);

  // Animation loop (uses walk frames for preview)
  useEffect(() => {
    if (!isPlaying || walkExtractedFrames.length === 0) return;

    const interval = setInterval(() => {
      setCurrentFrameIndex((prev) => (prev + 1) % walkExtractedFrames.length);
    }, 1000 / fps);

    return () => clearInterval(interval);
  }, [isPlaying, fps, walkExtractedFrames.length]);

  // Draw current frame on canvas (uses walk frames for preview)
  useEffect(() => {
    if (walkExtractedFrames.length === 0 || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const frame = walkExtractedFrames[currentFrameIndex];
    if (!frame) return;

    const img = new Image();
    img.onload = () => {
      canvas.width = img.width;
      canvas.height = img.height;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      
      if (direction === "left") {
        ctx.save();
        ctx.scale(-1, 1);
        ctx.drawImage(img, -canvas.width, 0);
        ctx.restore();
      } else {
        ctx.drawImage(img, 0, 0);
      }
    };
    img.src = frame.dataUrl;
  }, [currentFrameIndex, walkExtractedFrames, direction]);

  // Keyboard controls for Step 5
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (currentStep !== 5) return;

      if (e.key === "d" || e.key === "D" || e.key === "ArrowRight") {
        setDirection("right");
        if (!isPlaying) setIsPlaying(true);
      } else if (e.key === "a" || e.key === "A" || e.key === "ArrowLeft") {
        setDirection("left");
        if (!isPlaying) setIsPlaying(true);
      } else if (e.key === " ") {
        e.preventDefault();
        setIsPlaying(false);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (currentStep !== 5) return;

      if (
        e.key === "d" ||
        e.key === "D" ||
        e.key === "ArrowRight" ||
        e.key === "a" ||
        e.key === "A" ||
        e.key === "ArrowLeft"
      ) {
        setIsPlaying(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [currentStep, isPlaying]);

  // Sandbox keyboard controls and game loop are now handled inside PixiSandbox component

  const isoGeneratedCount = getGeneratedIsoCount({
    movementMode: isoMovementMode,
    includeJump: isoIncludeJump,
    includeAttack: isoIncludeAttack,
    includeIdle: isoIncludeIdle,
  });
  const perImageEstimate = costEstimate?.perImage || 0;
  const priceLabel = costEstimate
    ? `${costEstimate.model}${imageModel === "gpt-image-2" ? ` (${gptImageQuality})` : ""}`
    : imageModel === "gpt-image-2"
    ? `GPT-Image-2 (${gptImageQuality})`
    : "Nano Banana Pro";
  const characterCandidateCount = Math.max(1, selectedVisualStyleIds.length);
  const characterCandidateCost = characterCandidateCount * perImageEstimate;
  const isoDirectionalGeneratedCount = isoMovementMode === "8-way" ? 5 : 3;
  const spriteCostLines = gameMode === "isometric"
    ? [
        { label: `${isoMovementMode} walk sheets`, count: isoDirectionalGeneratedCount },
        ...(isoIncludeJump ? [{ label: `${isoMovementMode} jump sheets`, count: isoDirectionalGeneratedCount }] : []),
        ...(isoIncludeAttack ? [{ label: `${isoMovementMode} attack sheets`, count: isoDirectionalGeneratedCount }] : []),
        ...(isoIncludeIdle ? [{ label: "Idle sheet", count: 1 }] : []),
      ]
    : [
        { label: "Walk sheet", count: 1 },
        { label: "Jump sheet", count: 1 },
        { label: "Attack sheet", count: 1 },
        { label: "Idle sheet", count: 1 },
      ];
  const spriteGenerationCount = spriteCostLines.reduce((sum, line) => sum + line.count, 0);
  const spriteGenerationCost = spriteGenerationCount * perImageEstimate;

  const refreshCacheInfo = useCallback(async () => {
    try {
      const response = await fetch("/api/cache");
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to read cache");
      setCacheInfo(data);
      setCacheDirInput(data.dir || "");
    } catch (err) {
      setCacheStatus(err instanceof Error ? err.message : "Failed to read cache");
    }
  }, []);

  useEffect(() => {
    refreshCacheInfo();
  }, [refreshCacheInfo]);

  useEffect(() => {
    const imageCount = gameMode === "isometric" ? isoGeneratedCount : 4;
    fetch("/api/estimate-cost", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageModel, gptImageQuality, imageCount }),
    })
      .then((response) => response.json())
      .then((data) => setCostEstimate(data))
      .catch(() => setCostEstimate(null));
  }, [gameMode, imageModel, gptImageQuality, isoGeneratedCount]);

  const cacheImage = async (imageUrl: string, spriteId: string, stage: "generated" | "background-removed") => {
    try {
      const response = await fetch("/api/cache", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          imageUrl,
          sessionId: generationSessionId,
          model: imageModel,
          spriteId,
          stage,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to cache image");
      refreshCacheInfo();
      return data.url as string;
    } catch {
      return null;
    }
  };

  const prefetchImage = useCallback((imageUrl: string | null | undefined) => {
    if (!imageUrl) return;
    const img = new Image();
    img.decoding = "async";
    img.loading = "eager";
    img.src = imageUrl;
  }, []);

  const showFloatingPreview = useCallback(
    (event: React.MouseEvent, preview: Omit<FloatingPreview, "x" | "y">) => {
      setFloatingPreview({
        ...preview,
        x: event.clientX,
        y: event.clientY,
      });
      prefetchImage(preview.src);
    },
    [prefetchImage]
  );

  const moveFloatingPreview = useCallback((event: React.MouseEvent) => {
    setFloatingPreview((prev) => (prev ? { ...prev, x: event.clientX, y: event.clientY } : prev));
  }, []);

  const hideFloatingPreview = useCallback(() => {
    setFloatingPreview(null);
  }, []);

  const updateCacheDir = async () => {
    setCacheStatus(null);
    try {
      const response = await fetch("/api/cache", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set-dir", dir: cacheDirInput }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to update cache path");
      setCacheInfo(data);
      await refreshCacheInfo();
      setCacheStatus("Cache path updated.");
    } catch (err) {
      setCacheStatus(err instanceof Error ? err.message : "Failed to update cache path");
    }
  };

  const openCacheDir = async () => {
    await fetch("/api/cache", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "open" }),
    });
  };

  const clearCacheDir = async () => {
    setCacheStatus(null);
    try {
      const response = await fetch("/api/cache", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear" }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to clear cache");
      setCacheInfo(data);
      setCacheStatus("Cache cleared.");
    } catch (err) {
      setCacheStatus(err instanceof Error ? err.message : "Failed to clear cache");
    }
  };

  const toggleVisualStyleCandidate = (styleId: VisualStyleId) => {
    setSelectedVisualStyleIds((prev) => {
      if (prev.includes(styleId)) {
        return prev.length === 1 ? prev : prev.filter((id) => id !== styleId);
      }
      return [...prev, styleId];
    });
  };

  const useCharacterCandidate = (candidate: CharacterCandidate) => {
    setCharacterImageUrl(candidate.imageUrl);
    setCharacterSourceImageUrl(candidate.sourceImageUrl);
    setVisualStyleId(candidate.styleId);
    setError(null);
  };

  const beginSpriteGenerationProgress = (labels: string[]) => {
    setSpriteGenerationProgress({
      total: labels.length,
      completed: 0,
      currentLabel: labels[0] || null,
      completedLabels: [],
    });
  };

  const advanceSpriteGenerationProgress = (label: string, nextLabel: string | null) => {
    setSpriteGenerationProgress((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        completed: prev.completed + 1,
        currentLabel: nextLabel,
        completedLabels: [...prev.completedLabels, label],
      };
    });
  };

  const finishSpriteGenerationProgress = () => {
    setSpriteGenerationProgress(null);
  };

  const commitIsoSprites = useCallback((specs: IsoSprite[], generatedSprites: IsoSprite[]) => {
    const mergedSprites = specs.map((sprite) => {
      const generated = generatedSprites.find((candidate) => candidate.id === sprite.id);
      if (generated) return generated;
      const source = generatedSprites.find((candidate) => candidate.id === sprite.sourceId);
      return {
        ...sprite,
        url: source?.url || null,
        cachedUrl: source?.cachedUrl || null,
      };
    });
    setIsoSprites(mergedSprites);

    const walkSouth = mergedSprites.find((sprite) => sprite.id === "walk-S")?.url || null;
    const walkNorth = mergedSprites.find((sprite) => sprite.id === "walk-N")?.url || null;
    const walkEast = mergedSprites.find((sprite) => sprite.id === "walk-E")?.url || null;
    setWalkSpriteSheetUrl(walkSouth);
    setJumpSpriteSheetUrl(walkNorth);
    setAttackSpriteSheetUrl(walkEast);
    setIdleSpriteSheetUrl(walkEast);
    return mergedSprites;
  }, []);

  const commitSideSprites = useCallback((results: Partial<Record<"walk" | "jump" | "attack" | "idle", string>>) => {
    if (results.walk) setWalkSpriteSheetUrl(results.walk);
    if (results.jump) setJumpSpriteSheetUrl(results.jump);
    if (results.attack) setAttackSpriteSheetUrl(results.attack);
    if (results.idle) setIdleSpriteSheetUrl(results.idle);
  }, []);

  const getIsoReferenceUrls = (sprite: IsoSprite, sourceSprites: IsoSprite[]) => {
    const refs: string[] = [];
    const addIfRemote = (url?: string | null) => {
      if (url && !isLocalUrl(url) && !refs.includes(url)) refs.push(url);
    };

    if (sprite.action === "jump") {
      addIfRemote(sourceSprites.find((candidate) => candidate.action === "walk" && candidate.direction === sprite.direction)?.url);
    } else if (sprite.action === "attack") {
      addIfRemote(sourceSprites.find((candidate) => candidate.action === "walk" && candidate.direction === sprite.direction)?.url);
      if (sprite.direction !== "S") {
        addIfRemote(sourceSprites.find((candidate) => candidate.id === "attack-S")?.url);
      }
    } else if (sprite.action === "idle") {
      addIfRemote(sourceSprites.find((candidate) => candidate.id === "walk-S")?.url);
    }

    return refs.length ? refs : undefined;
  };

  const getSideScrollerReferenceUrls = (type: "walk" | "jump" | "attack" | "idle") => {
    const refs: string[] = [];
    const addIfRemote = (url?: string | null) => {
      if (url && !isLocalUrl(url) && !refs.includes(url)) refs.push(url);
    };

    if (type === "jump" || type === "attack" || type === "idle") {
      addIfRemote(walkSpriteSheetUrl);
    }
    if (type === "attack") {
      addIfRemote(jumpSpriteSheetUrl);
    }
    if (type === "idle") {
      addIfRemote(jumpSpriteSheetUrl);
    }

    return refs.length ? refs : undefined;
  };

  const generateSpriteAsset = async ({
    type,
    label,
    referenceImageUrls,
    promptText,
  }: {
    type: string;
    label: string;
    referenceImageUrls?: string[];
    promptText?: string;
  }) => {
    const controller = new AbortController();
    spriteGenerationControllerRef.current = controller;
    const response = await fetch("/api/generate-sprite-sheet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        characterImageUrl: characterSourceImageUrl,
        type,
        referenceImageUrls,
        imageModel,
        gptImageQuality,
        ...visualStyleRequest,
        promptEnhancement: promptText,
        attackPromptModifier,
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || `Failed to generate ${label}`);
    }

    const cachedUrl = await cacheImage(data.imageUrl, type, "generated");
    prefetchImage(cachedUrl || data.imageUrl);
    return {
      imageUrl: data.imageUrl as string,
      cachedUrl: cachedUrl || null,
    };
  };

  // API calls
  const generateCharacterCandidates = async (
    styleIds: VisualStyleId[],
    mode: "replace-all" | "replace-one" = "replace-all"
  ) => {
    // Validate based on input mode
    if (characterInputMode === "text" && !characterPrompt.trim()) {
      setError("Please enter a prompt");
      return;
    }
    if (characterInputMode === "image" && !inputImageUrl.trim()) {
      setError("Please enter an image URL");
      return;
    }

    setError(null);
    if (mode === "replace-all") {
      setIsGeneratingCharacter(true);
      setCharacterImageUrl(null);
      setCharacterSourceImageUrl(null);
      setCharacterCandidates([]);
    } else {
      setRegeneratingCharacterStyleId(styleIds[0] ?? null);
    }

    try {
      const candidates = await Promise.all(styleIds.map(async (styleId) => {
        const style = VISUAL_STYLES.find((candidateStyle) => candidateStyle.id === styleId) || VISUAL_STYLES[0];
        const requestBody = characterInputMode === "image"
          ? { imageUrl: inputImageUrl, prompt: characterPrompt || undefined, imageModel, gptImageQuality, visualStyleId: style.id, customVisualStyle }
          : { prompt: characterPrompt, imageModel, gptImageQuality, visualStyleId: style.id, customVisualStyle };

        const response = await fetch("/api/generate-character", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || `Failed to generate ${style.label}`);
        }

        const cachedUrl = await cacheImage(data.imageUrl, `character-${style.id}`, "generated");
        prefetchImage(cachedUrl || data.imageUrl);
        return {
          styleId: style.id,
          styleLabel: style.label,
          imageUrl: cachedUrl || data.imageUrl,
          sourceImageUrl: data.imageUrl,
          width: data.width,
          height: data.height,
        };
      }));

      if (mode === "replace-all") {
        setCharacterCandidates(candidates);
      } else {
        setCharacterCandidates((prev) =>
          prev.map((candidate) =>
            candidate.styleId === candidates[0]?.styleId ? candidates[0] : candidate
          )
        );
      }

      if (candidates.length === 1 && mode === "replace-all") {
        useCharacterCandidate(candidates[0]);
      } else if (
        candidates.length === 1 &&
        (visualStyleId === candidates[0].styleId || characterCandidates.length === 1)
      ) {
        useCharacterCandidate(candidates[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate character");
    } finally {
      if (mode === "replace-all") {
        setIsGeneratingCharacter(false);
      } else {
        setRegeneratingCharacterStyleId(null);
      }
    }
  };

  const generateCharacter = async () => {
    const styleIds = selectedVisualStyleIds.length > 0 ? selectedVisualStyleIds : [visualStyleId];
    await generateCharacterCandidates(styleIds, "replace-all");
  };

  const regenerateCharacterCandidate = async (styleId: VisualStyleId) => {
    await generateCharacterCandidates([styleId], "replace-one");
  };

  const generateSpriteSheet = async () => {
    if (!characterSourceImageUrl) return;

    setError(null);
    setCancelledGenerationSummary(null);
    spriteGenerationCancelledRef.current = false;
    pendingIsoSpecsRef.current = [];
    partialGeneratedSpritesRef.current = [];
    pendingSideTypesRef.current = [];
    generatedSideResultsRef.current = {};
    setIsGeneratingSpriteSheet(true);

    try {
      if (gameMode === "isometric") {
        const sessionId = `session-${Date.now()}`;
        setGenerationSessionId(sessionId);
        const specs = buildIsoSprites({
          movementMode: isoMovementMode,
          includeJump: isoIncludeJump,
          includeAttack: isoIncludeAttack,
          includeIdle: isoIncludeIdle,
        });
        const generatedSpecs = specs.filter((sprite) => sprite.generated);
        const orderedSpecs = [
          ...generatedSpecs.filter((sprite) => sprite.action === "walk"),
          ...generatedSpecs.filter((sprite) => sprite.action === "jump"),
          ...generatedSpecs.filter((sprite) => sprite.id === "attack-S"),
          ...generatedSpecs.filter((sprite) => sprite.action === "attack" && sprite.id !== "attack-S"),
          ...generatedSpecs.filter((sprite) => sprite.action === "idle"),
        ];
        pendingIsoSpecsRef.current = orderedSpecs;
        beginSpriteGenerationProgress(orderedSpecs.map((sprite) => sprite.label));
        const generatedSprites: IsoSprite[] = [];
        for (let index = 0; index < orderedSpecs.length; index += 1) {
          if (spriteGenerationCancelledRef.current) {
            throw new DOMException("Cancelled", "AbortError");
          }
          const sprite = orderedSpecs[index];
          const result = await generateSpriteAsset({
            type: sprite.apiType,
            label: sprite.label,
            referenceImageUrls: getIsoReferenceUrls(sprite, generatedSprites),
            promptText: promptEnhancement,
          });
          generatedSprites.push({
            ...sprite,
            url: result.imageUrl,
            cachedUrl: result.cachedUrl,
          });
          partialGeneratedSpritesRef.current = [...generatedSprites];
          pendingIsoSpecsRef.current = orderedSpecs.slice(index + 1);
          advanceSpriteGenerationProgress(
            sprite.label,
            orderedSpecs[index + 1]?.label || null
          );
        }
        commitIsoSprites(specs, generatedSprites);
      } else {
        const labels = ["Walk", "Jump", "Attack", "Idle"];
        pendingSideTypesRef.current = ["walk", "jump", "attack", "idle"];
        beginSpriteGenerationProgress(labels);
        const walkResult = await generateSpriteAsset({ type: "walk", label: "Walk" });
        setWalkSpriteSheetUrl(walkResult.imageUrl);
        generatedSideResultsRef.current.walk = walkResult.imageUrl;
        pendingSideTypesRef.current = ["jump", "attack", "idle"];
        advanceSpriteGenerationProgress("Walk", "Jump");

        if (spriteGenerationCancelledRef.current) throw new DOMException("Cancelled", "AbortError");
        const jumpResult = await generateSpriteAsset({
          type: "jump",
          label: "Jump",
          referenceImageUrls: [walkResult.imageUrl],
        });
        setJumpSpriteSheetUrl(jumpResult.imageUrl);
        generatedSideResultsRef.current.jump = jumpResult.imageUrl;
        pendingSideTypesRef.current = ["attack", "idle"];
        advanceSpriteGenerationProgress("Jump", "Attack");

        if (spriteGenerationCancelledRef.current) throw new DOMException("Cancelled", "AbortError");
        const attackResult = await generateSpriteAsset({
          type: "attack",
          label: "Attack",
          referenceImageUrls: [walkResult.imageUrl, jumpResult.imageUrl],
        });
        setAttackSpriteSheetUrl(attackResult.imageUrl);
        generatedSideResultsRef.current.attack = attackResult.imageUrl;
        pendingSideTypesRef.current = ["idle"];
        advanceSpriteGenerationProgress("Attack", "Idle");

        if (spriteGenerationCancelledRef.current) throw new DOMException("Cancelled", "AbortError");
        const idleResult = await generateSpriteAsset({
          type: "idle",
          label: "Idle",
          referenceImageUrls: [walkResult.imageUrl, jumpResult.imageUrl],
        });
        setIdleSpriteSheetUrl(idleResult.imageUrl);
        generatedSideResultsRef.current.idle = idleResult.imageUrl;
        pendingSideTypesRef.current = [];
        advanceSpriteGenerationProgress("Idle", null);
      }

      setCompletedSteps((prev) => new Set([...Array.from(prev), 1]));
      setCurrentStep(2);
    } catch (err) {
      if (isAbortLikeError(err) || spriteGenerationCancelledRef.current) {
        if (gameMode === "isometric") {
          const specs = buildIsoSprites({
            movementMode: isoMovementMode,
            includeJump: isoIncludeJump,
            includeAttack: isoIncludeAttack,
            includeIdle: isoIncludeIdle,
          });
          commitIsoSprites(specs, partialGeneratedSpritesRef.current);
        } else {
          commitSideSprites(generatedSideResultsRef.current);
        }
        const completed = partialGeneratedSpritesRef.current.length || Object.keys(generatedSideResultsRef.current).length;
        const total = spriteGenerationProgress?.total || 0;
        setCancelledGenerationSummary({
          completed,
          total,
          remaining: Math.max(0, total - completed),
        });
      } else {
        setError(err instanceof Error ? err.message : "Failed to generate sprite sheets");
      }
    } finally {
      spriteGenerationControllerRef.current = null;
      finishSpriteGenerationProgress();
      setIsGeneratingSpriteSheet(false);
    }
  };

  const [regeneratingSpriteSheet, setRegeneratingSpriteSheet] = useState<string | null>(null);

  const proceedWithCancelledGeneration = () => {
    setCancelledGenerationSummary(null);
    setCompletedSteps((prev) => new Set([...Array.from(prev), 1]));
    setCurrentStep(2);
  };

  const resumePendingSpriteGeneration = async () => {
    if (!cancelledGenerationSummary || !characterSourceImageUrl) return;
    setCancelledGenerationSummary(null);
    spriteGenerationCancelledRef.current = false;
    setIsGeneratingSpriteSheet(true);
    try {
      if (gameMode === "isometric") {
        const remainingSpecs = pendingIsoSpecsRef.current;
        const generatedSprites = [...partialGeneratedSpritesRef.current];
        beginSpriteGenerationProgress([
          ...generatedSprites.map((sprite) => sprite.label),
          ...remainingSpecs.map((sprite) => sprite.label),
        ]);
        setSpriteGenerationProgress({
          total: generatedSprites.length + remainingSpecs.length,
          completed: generatedSprites.length,
          currentLabel: remainingSpecs[0]?.label || null,
          completedLabels: generatedSprites.map((sprite) => sprite.label),
        });
        for (let index = 0; index < remainingSpecs.length; index += 1) {
          if (spriteGenerationCancelledRef.current) throw new DOMException("Cancelled", "AbortError");
          const sprite = remainingSpecs[index];
          const result = await generateSpriteAsset({
            type: sprite.apiType,
            label: sprite.label,
            referenceImageUrls: getIsoReferenceUrls(sprite, generatedSprites),
            promptText: promptEnhancement,
          });
          generatedSprites.push({ ...sprite, url: result.imageUrl, cachedUrl: result.cachedUrl });
          partialGeneratedSpritesRef.current = [...generatedSprites];
          pendingIsoSpecsRef.current = remainingSpecs.slice(index + 1);
          advanceSpriteGenerationProgress(sprite.label, remainingSpecs[index + 1]?.label || null);
        }
        const specs = buildIsoSprites({
          movementMode: isoMovementMode,
          includeJump: isoIncludeJump,
          includeAttack: isoIncludeAttack,
          includeIdle: isoIncludeIdle,
        });
        commitIsoSprites(specs, generatedSprites);
      } else {
        const existing = generatedSideResultsRef.current;
        const remaining = pendingSideTypesRef.current;
        const total = Object.keys(existing).length + remaining.length;
        setSpriteGenerationProgress({
          total,
          completed: Object.keys(existing).length,
          currentLabel: remaining[0] ? remaining[0][0].toUpperCase() + remaining[0].slice(1) : null,
          completedLabels: Object.keys(existing).map((key) => key[0].toUpperCase() + key.slice(1)),
        });
        for (let index = 0; index < remaining.length; index += 1) {
          if (spriteGenerationCancelledRef.current) throw new DOMException("Cancelled", "AbortError");
          const type = remaining[index];
          const refs =
            type === "walk"
              ? undefined
              : type === "jump"
              ? existing.walk ? [existing.walk] : undefined
              : [existing.walk, existing.jump].filter(Boolean) as string[];
          const label = type[0].toUpperCase() + type.slice(1);
          const result = await generateSpriteAsset({ type, label, referenceImageUrls: refs });
          existing[type] = result.imageUrl;
          generatedSideResultsRef.current = { ...existing };
          pendingSideTypesRef.current = remaining.slice(index + 1);
          advanceSpriteGenerationProgress(label, remaining[index + 1] ? remaining[index + 1][0].toUpperCase() + remaining[index + 1].slice(1) : null);
        }
        commitSideSprites(existing);
      }
      setCompletedSteps((prev) => new Set([...Array.from(prev), 1]));
      setCurrentStep(2);
    } catch (err) {
      if (isAbortLikeError(err) || spriteGenerationCancelledRef.current) {
        const completed = partialGeneratedSpritesRef.current.length || Object.keys(generatedSideResultsRef.current).length;
        const total = spriteGenerationProgress?.total || completed;
        setCancelledGenerationSummary({ completed, total, remaining: Math.max(0, total - completed) });
      } else {
        setError(err instanceof Error ? err.message : "Failed to resume sprite generation");
      }
    } finally {
      spriteGenerationControllerRef.current = null;
      finishSpriteGenerationProgress();
      setIsGeneratingSpriteSheet(false);
    }
  };

  const cancelSpriteGeneration = () => {
    spriteGenerationCancelledRef.current = true;
    spriteGenerationControllerRef.current?.abort();
    setShowCancelGenerationConfirm(false);
  };

  // Map internal slot names to API sprite types based on game mode
  const getSpriteType = (slot: "walk" | "jump" | "attack" | "idle"): string => {
    if (gameMode === "isometric") {
      const map: Record<string, string> = { walk: "walk-down", jump: "walk-up", attack: "walk-side", idle: "walk-side" };
      return map[slot];
    }
    return slot;
  };

  // Labels for display based on game mode
  const getSheetLabel = (slot: "walk" | "jump" | "attack" | "idle"): string => {
    if (gameMode === "isometric") {
      // walk=down, jump=up, attack=side(right), idle=side(left is flipped right)
      const map: Record<string, string> = { walk: "Walk Down", jump: "Walk Up", attack: "Walk Right", idle: "Walk Left" };
      return map[slot];
    }
    const map: Record<string, string> = { walk: "Walk", jump: "Jump", attack: "Attack", idle: "Idle" };
    return map[slot];
  };

  const regenerateSpriteSheet = async (type: "walk" | "jump" | "attack" | "idle") => {
    if (!characterSourceImageUrl) return;

    setError(null);
    setRegeneratingSpriteSheet(type);

    try {
      const response = await fetch("/api/generate-sprite-sheet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          characterImageUrl: characterSourceImageUrl,
          type: getSpriteType(type),
          imageModel,
          gptImageQuality,
          referenceImageUrls: getSideScrollerReferenceUrls(type),
          ...visualStyleRequest,
          attackPromptModifier,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || `Failed to generate ${type} sprite sheet`);
      }

      if (type === "walk") {
        setWalkSpriteSheetUrl(data.imageUrl);
      } else if (type === "jump") {
        setJumpSpriteSheetUrl(data.imageUrl);
      } else if (type === "attack") {
        setAttackSpriteSheetUrl(data.imageUrl);
        // In isometric mode, idle slot mirrors attack slot (walk-right = flipped walk-left)
        if (gameMode === "isometric") setIdleSpriteSheetUrl(data.imageUrl);
      } else if (type === "idle") {
        setIdleSpriteSheetUrl(data.imageUrl);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to regenerate ${type} sprite sheet`);
    } finally {
      setRegeneratingSpriteSheet(null);
    }
  };

  const regenerateIsoAttack = async (dir: "attack-down" | "attack-up" | "attack-side") => {
    if (!characterSourceImageUrl) return;

    setError(null);
    setRegeneratingSpriteSheet(dir);

    try {
      // attack-up and attack-side use attack-down as reference for consistency
      const refUrls = dir !== "attack-down" && isoAttackDownUrl ? [isoAttackDownUrl] : undefined;

      const response = await fetch("/api/generate-sprite-sheet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          characterImageUrl: characterSourceImageUrl,
          type: dir,
          referenceImageUrls: refUrls,
          imageModel,
          gptImageQuality,
          ...visualStyleRequest,
          attackPromptModifier,
        }),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Failed to regenerate ${dir}`);

      if (dir === "attack-down") setIsoAttackDownUrl(data.imageUrl);
      else if (dir === "attack-up") setIsoAttackUpUrl(data.imageUrl);
      else setIsoAttackSideUrl(data.imageUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to regenerate ${dir}`);
    } finally {
      setRegeneratingSpriteSheet(null);
    }
  };

  const regenerateIsoSprite = async (spriteId: string) => {
    const sprite = isoSprites.find((candidate) => candidate.id === spriteId);
    if (!characterSourceImageUrl || !sprite || !sprite.generated) return;

    setError(null);
    setRegeneratingSpriteSheet(spriteId);
    try {
      const response = await fetch("/api/generate-sprite-sheet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          characterImageUrl: characterSourceImageUrl,
          type: sprite.apiType,
          referenceImageUrls: getIsoReferenceUrls(sprite, isoSprites),
          imageModel,
          gptImageQuality,
          ...visualStyleRequest,
          customPrompt: undefined,
          promptEnhancement: [promptEnhancement, regeneratePromptEnhancement].filter(Boolean).join("\n"),
          attackPromptModifier,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Failed to regenerate ${sprite.label}`);
      const cachedUrl = await cacheImage(data.imageUrl, sprite.id, "generated");
      setIsoSprites((prev) => prev.map((candidate) => {
        if (candidate.id === sprite.id) {
          return { ...candidate, url: data.imageUrl, cachedUrl, bgRemovedUrl: null, cachedBgUrl: null, frames: [] };
        }
        if (candidate.sourceId === sprite.id) {
          return { ...candidate, url: data.imageUrl, cachedUrl, bgRemovedUrl: null, cachedBgUrl: null, frames: [] };
        }
        return candidate;
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to regenerate ${sprite.label}`);
    } finally {
      setRegeneratingSpriteSheet(null);
    }
  };

  const removeBackground = async () => {
    if (gameMode === "isometric") {
      const generatedSprites = isoSprites.filter((sprite) => sprite.generated && sprite.url);
      if (generatedSprites.length === 0) return;

      setError(null);
      setIsRemovingBg(true);

      try {
        const responses = await Promise.all(
          generatedSprites.map((sprite) =>
            fetch("/api/remove-background", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ imageUrl: sprite.url }),
            })
          )
        );
        const results = await Promise.all(responses.map((response) => response.json()));
        for (let i = 0; i < responses.length; i++) {
          if (!responses[i].ok) throw new Error(results[i].error || "Failed to remove background");
        }
        const cachedResults = await Promise.all(results.map((result, index) =>
          cacheImage(result.imageUrl, generatedSprites[index].id, "background-removed")
        ));
        const nextSprites = isoSprites.map((sprite) => {
          const idx = generatedSprites.findIndex((candidate) => candidate.id === sprite.id);
          if (idx >= 0) {
            const bgRemovedUrl = cachedResults[idx] || results[idx].imageUrl;
            return {
              ...sprite,
              bgRemovedUrl,
              cachedBgUrl: cachedResults[idx],
              width: results[idx].width,
              height: results[idx].height,
            };
          }
          const source = generatedSprites.findIndex((candidate) => candidate.id === sprite.sourceId);
          if (source >= 0) {
            const bgRemovedUrl = cachedResults[source] || results[source].imageUrl;
            return {
              ...sprite,
              bgRemovedUrl,
              cachedBgUrl: cachedResults[source],
              width: results[source].width,
              height: results[source].height,
            };
          }
          return sprite;
        });
        setIsoSprites(nextSprites);

        const walkSouth = nextSprites.find((sprite) => sprite.id === "walk-S");
        const walkNorth = nextSprites.find((sprite) => sprite.id === "walk-N");
        const walkEast = nextSprites.find((sprite) => sprite.id === "walk-E");
        setWalkBgRemovedUrl(walkSouth?.bgRemovedUrl || null);
        setJumpBgRemovedUrl(walkNorth?.bgRemovedUrl || null);
        setAttackBgRemovedUrl(walkEast?.bgRemovedUrl || null);
        setIdleBgRemovedUrl(walkEast?.bgRemovedUrl || null);
        if (walkSouth?.width && walkSouth?.height) setWalkSpriteSheetDimensions({ width: walkSouth.width, height: walkSouth.height });
        if (walkNorth?.width && walkNorth?.height) setJumpSpriteSheetDimensions({ width: walkNorth.width, height: walkNorth.height });
        if (walkEast?.width && walkEast?.height) setAttackSpriteSheetDimensions({ width: walkEast.width, height: walkEast.height });

        setCompletedSteps((prev) => new Set([...Array.from(prev), 2]));
        setCurrentStep(3);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to remove background");
      } finally {
        setIsRemovingBg(false);
      }
      return;
    }

    if (!walkSpriteSheetUrl || !jumpSpriteSheetUrl || !attackSpriteSheetUrl || !idleSpriteSheetUrl) return;

    setError(null);
    setIsRemovingBg(true);

    try {
      // Build list of URLs to remove backgrounds from
      const bgRemovalUrls = [walkSpriteSheetUrl, jumpSpriteSheetUrl, attackSpriteSheetUrl, idleSpriteSheetUrl];

      const responses = await Promise.all(
        bgRemovalUrls.map((url) =>
          fetch("/api/remove-background", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ imageUrl: url }),
          })
        )
      );

      const results = await Promise.all(responses.map((r) => r.json()));

      // Check for errors
      for (let i = 0; i < responses.length; i++) {
        if (!responses[i].ok) throw new Error(results[i].error || "Failed to remove background");
      }

      // Set walk/jump/attack/idle bg removed URLs
      const [walkCached, jumpCached, attackCached, idleCached] = await Promise.all([
        cacheImage(results[0].imageUrl, "walk", "background-removed"),
        cacheImage(results[1].imageUrl, "jump", "background-removed"),
        cacheImage(results[2].imageUrl, "attack", "background-removed"),
        cacheImage(results[3].imageUrl, "idle", "background-removed"),
      ]);
      setWalkBgRemovedUrl(walkCached || results[0].imageUrl);
      setJumpBgRemovedUrl(jumpCached || results[1].imageUrl);
      setAttackBgRemovedUrl(attackCached || results[2].imageUrl);
      setIdleBgRemovedUrl(idleCached || results[3].imageUrl);
      setWalkSpriteSheetDimensions({ width: results[0].width, height: results[0].height });
      setJumpSpriteSheetDimensions({ width: results[1].width, height: results[1].height });
      setAttackSpriteSheetDimensions({ width: results[2].width, height: results[2].height });
      setIdleSpriteSheetDimensions({ width: results[3].width, height: results[3].height });

      setCompletedSteps((prev) => new Set([...Array.from(prev), 2]));
      setCurrentStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove background");
    } finally {
      setIsRemovingBg(false);
    }
  };

  const generateBackground = async () => {
    if (!characterSourceImageUrl) return;

    setError(null);
    setIsGeneratingBackground(true);

    try {
      const response = await fetch("/api/generate-background", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          characterImageUrl: characterSourceImageUrl,
          characterPrompt: characterPrompt || "game character",
          imageModel,
          gptImageQuality,
          ...visualStyleRequest,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to generate background");
      }

      setCustomBackgroundLayers({
        layer1Url: data.layer1Url,
        layer2Url: data.layer2Url,
        layer3Url: data.layer3Url,
      });
      setBackgroundMode("custom");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate background");
    } finally {
      setIsGeneratingBackground(false);
    }
  };

  const generateIsometricMap = async () => {
    if (!characterSourceImageUrl) return;

    setError(null);
    setIsGeneratingBackground(true);

    try {
      const response = await fetch("/api/generate-background", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          characterImageUrl: characterSourceImageUrl,
          characterPrompt: characterPrompt || "game character",
          mode: "isometric",
          imageModel,
          gptImageQuality,
          ...visualStyleRequest,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to generate isometric map");
      }

      setIsometricMapUrl(data.mapUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate isometric map");
    } finally {
      setIsGeneratingBackground(false);
    }
  };

  const [regeneratingLayer, setRegeneratingLayer] = useState<number | null>(null);

  const regenerateBackgroundLayer = async (layerNumber: 1 | 2 | 3) => {
    if (!characterSourceImageUrl || !characterPrompt || !customBackgroundLayers.layer1Url) return;

    setError(null);
    setRegeneratingLayer(layerNumber);

    try {
      const response = await fetch("/api/generate-background", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          characterImageUrl: characterSourceImageUrl,
          characterPrompt,
          regenerateLayer: layerNumber,
          existingLayers: customBackgroundLayers,
          imageModel,
          gptImageQuality,
          ...visualStyleRequest,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to regenerate layer");
      }

      setCustomBackgroundLayers({
        layer1Url: data.layer1Url,
        layer2Url: data.layer2Url,
        layer3Url: data.layer3Url,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to regenerate layer");
    } finally {
      setRegeneratingLayer(null);
    }
  };

  const extractWalkFrames = useCallback(async () => {
    if (!walkBgRemovedUrl) return;

    const img = new Image();
    img.crossOrigin = "anonymous";
    
    img.onload = () => {
      const frames: Frame[] = [];
      const colPositions = [0, ...walkVerticalDividers, 100];
      const rowPositions = [0, ...walkHorizontalDividers, 100];

      for (let row = 0; row < rowPositions.length - 1; row++) {
        const startY = Math.round((rowPositions[row] / 100) * img.height);
        const endY = Math.round((rowPositions[row + 1] / 100) * img.height);
        const frameHeight = endY - startY;

        for (let col = 0; col < colPositions.length - 1; col++) {
          const startX = Math.round((colPositions[col] / 100) * img.width);
          const endX = Math.round((colPositions[col + 1] / 100) * img.width);
          const frameWidth = endX - startX;

          const canvas = document.createElement("canvas");
          canvas.width = frameWidth;
          canvas.height = frameHeight;
          const ctx = canvas.getContext("2d");

          if (ctx) {
            ctx.drawImage(img, startX, startY, frameWidth, frameHeight, 0, 0, frameWidth, frameHeight);
            const contentBounds = getContentBounds(ctx, frameWidth, frameHeight);
            frames.push({
              dataUrl: canvas.toDataURL("image/png"),
              x: startX,
              y: startY,
              width: frameWidth,
              height: frameHeight,
              contentBounds,
            });
          }
        }
      }

      setWalkExtractedFrames(frames);
    };

    img.src = walkBgRemovedUrl;
  }, [walkBgRemovedUrl, walkVerticalDividers, walkHorizontalDividers]);

  const extractJumpFrames = useCallback(async () => {
    if (!jumpBgRemovedUrl) return;

    const img = new Image();
    img.crossOrigin = "anonymous";
    
    img.onload = () => {
      const frames: Frame[] = [];
      const colPositions = [0, ...jumpVerticalDividers, 100];
      const rowPositions = [0, ...jumpHorizontalDividers, 100];

      for (let row = 0; row < rowPositions.length - 1; row++) {
        const startY = Math.round((rowPositions[row] / 100) * img.height);
        const endY = Math.round((rowPositions[row + 1] / 100) * img.height);
        const frameHeight = endY - startY;

        for (let col = 0; col < colPositions.length - 1; col++) {
          const startX = Math.round((colPositions[col] / 100) * img.width);
          const endX = Math.round((colPositions[col + 1] / 100) * img.width);
          const frameWidth = endX - startX;

          const canvas = document.createElement("canvas");
          canvas.width = frameWidth;
          canvas.height = frameHeight;
          const ctx = canvas.getContext("2d");

          if (ctx) {
            ctx.drawImage(img, startX, startY, frameWidth, frameHeight, 0, 0, frameWidth, frameHeight);
            const contentBounds = getContentBounds(ctx, frameWidth, frameHeight);
            frames.push({
              dataUrl: canvas.toDataURL("image/png"),
              x: startX,
              y: startY,
              width: frameWidth,
              height: frameHeight,
              contentBounds,
            });
          }
        }
      }

      setJumpExtractedFrames(frames);
    };

    img.src = jumpBgRemovedUrl;
  }, [jumpBgRemovedUrl, jumpVerticalDividers, jumpHorizontalDividers]);

  const extractAttackFrames = useCallback(async () => {
    if (!attackBgRemovedUrl) return;

    const img = new Image();
    img.crossOrigin = "anonymous";
    
    img.onload = () => {
      const frames: Frame[] = [];
      const colPositions = [0, ...attackVerticalDividers, 100];
      const rowPositions = [0, ...attackHorizontalDividers, 100];

      for (let row = 0; row < rowPositions.length - 1; row++) {
        const startY = Math.round((rowPositions[row] / 100) * img.height);
        const endY = Math.round((rowPositions[row + 1] / 100) * img.height);
        const frameHeight = endY - startY;

        for (let col = 0; col < colPositions.length - 1; col++) {
          const startX = Math.round((colPositions[col] / 100) * img.width);
          const endX = Math.round((colPositions[col + 1] / 100) * img.width);
          const frameWidth = endX - startX;

          const canvas = document.createElement("canvas");
          canvas.width = frameWidth;
          canvas.height = frameHeight;
          const ctx = canvas.getContext("2d");

          if (ctx) {
            ctx.drawImage(img, startX, startY, frameWidth, frameHeight, 0, 0, frameWidth, frameHeight);
            const contentBounds = getContentBounds(ctx, frameWidth, frameHeight);
            frames.push({
              dataUrl: canvas.toDataURL("image/png"),
              x: startX,
              y: startY,
              width: frameWidth,
              height: frameHeight,
              contentBounds,
            });
          }
        }
      }

      setAttackExtractedFrames(frames);
    };

    img.src = attackBgRemovedUrl;
  }, [attackBgRemovedUrl, attackVerticalDividers, attackHorizontalDividers]);

  const extractIdleFrames = useCallback(async () => {
    if (!idleBgRemovedUrl) return;

    const img = new Image();
    img.crossOrigin = "anonymous";
    
    img.onload = () => {
      const frames: Frame[] = [];
      const colPositions = [0, ...idleVerticalDividers, 100];
      const rowPositions = [0, ...idleHorizontalDividers, 100];

      for (let row = 0; row < rowPositions.length - 1; row++) {
        const startY = Math.round((rowPositions[row] / 100) * img.height);
        const endY = Math.round((rowPositions[row + 1] / 100) * img.height);
        const frameHeight = endY - startY;

        for (let col = 0; col < colPositions.length - 1; col++) {
          const startX = Math.round((colPositions[col] / 100) * img.width);
          const endX = Math.round((colPositions[col + 1] / 100) * img.width);
          const frameWidth = endX - startX;

          const canvas = document.createElement("canvas");
          canvas.width = frameWidth;
          canvas.height = frameHeight;
          const ctx = canvas.getContext("2d");

          if (ctx) {
            ctx.drawImage(img, startX, startY, frameWidth, frameHeight, 0, 0, frameWidth, frameHeight);
            const contentBounds = getContentBounds(ctx, frameWidth, frameHeight);
            frames.push({
              dataUrl: canvas.toDataURL("image/png"),
              x: startX,
              y: startY,
              width: frameWidth,
              height: frameHeight,
              contentBounds,
            });
          }
        }
      }

      setIdleExtractedFrames(frames);
    };

    img.src = idleBgRemovedUrl;
  }, [idleBgRemovedUrl, idleVerticalDividers, idleHorizontalDividers]);

  // Walk vertical divider drag handling
  const handleWalkVerticalDividerDrag = (index: number, e: React.MouseEvent) => {
    e.preventDefault();
    const imgRect = walkSpriteSheetRef.current?.getBoundingClientRect();
    if (!imgRect) return;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const relativeX = moveEvent.clientX - imgRect.left;
      const percentage = Math.max(0, Math.min(100, (relativeX / imgRect.width) * 100));

      const newPositions = [...walkVerticalDividers];
      const minPos = index > 0 ? newPositions[index - 1] + 2 : 2;
      const maxPos = index < newPositions.length - 1 ? newPositions[index + 1] - 2 : 98;
      newPositions[index] = Math.max(minPos, Math.min(maxPos, percentage));
      setWalkVerticalDividers(newPositions);
    };

    const handleMouseUp = () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  // Walk horizontal divider drag handling
  const handleWalkHorizontalDividerDrag = (index: number, e: React.MouseEvent) => {
    e.preventDefault();
    const imgRect = walkSpriteSheetRef.current?.getBoundingClientRect();
    if (!imgRect) return;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const relativeY = moveEvent.clientY - imgRect.top;
      const percentage = Math.max(0, Math.min(100, (relativeY / imgRect.height) * 100));

      const newPositions = [...walkHorizontalDividers];
      const minPos = index > 0 ? newPositions[index - 1] + 2 : 2;
      const maxPos = index < newPositions.length - 1 ? newPositions[index + 1] - 2 : 98;
      newPositions[index] = Math.max(minPos, Math.min(maxPos, percentage));
      setWalkHorizontalDividers(newPositions);
    };

    const handleMouseUp = () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  // Jump vertical divider drag handling
  const handleJumpVerticalDividerDrag = (index: number, e: React.MouseEvent) => {
    e.preventDefault();
    const imgRect = jumpSpriteSheetRef.current?.getBoundingClientRect();
    if (!imgRect) return;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const relativeX = moveEvent.clientX - imgRect.left;
      const percentage = Math.max(0, Math.min(100, (relativeX / imgRect.width) * 100));

      const newPositions = [...jumpVerticalDividers];
      const minPos = index > 0 ? newPositions[index - 1] + 2 : 2;
      const maxPos = index < newPositions.length - 1 ? newPositions[index + 1] - 2 : 98;
      newPositions[index] = Math.max(minPos, Math.min(maxPos, percentage));
      setJumpVerticalDividers(newPositions);
    };

    const handleMouseUp = () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  // Jump horizontal divider drag handling
  const handleJumpHorizontalDividerDrag = (index: number, e: React.MouseEvent) => {
    e.preventDefault();
    const imgRect = jumpSpriteSheetRef.current?.getBoundingClientRect();
    if (!imgRect) return;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const relativeY = moveEvent.clientY - imgRect.top;
      const percentage = Math.max(0, Math.min(100, (relativeY / imgRect.height) * 100));

      const newPositions = [...jumpHorizontalDividers];
      const minPos = index > 0 ? newPositions[index - 1] + 2 : 2;
      const maxPos = index < newPositions.length - 1 ? newPositions[index + 1] - 2 : 98;
      newPositions[index] = Math.max(minPos, Math.min(maxPos, percentage));
      setJumpHorizontalDividers(newPositions);
    };

    const handleMouseUp = () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  // Attack vertical divider drag handling
  const handleAttackVerticalDividerDrag = (index: number, e: React.MouseEvent) => {
    e.preventDefault();
    const imgRect = attackSpriteSheetRef.current?.getBoundingClientRect();
    if (!imgRect) return;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const relativeX = moveEvent.clientX - imgRect.left;
      const percentage = Math.max(0, Math.min(100, (relativeX / imgRect.width) * 100));

      const newPositions = [...attackVerticalDividers];
      const minPos = index > 0 ? newPositions[index - 1] + 2 : 2;
      const maxPos = index < newPositions.length - 1 ? newPositions[index + 1] - 2 : 98;
      newPositions[index] = Math.max(minPos, Math.min(maxPos, percentage));
      setAttackVerticalDividers(newPositions);
    };

    const handleMouseUp = () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  // Attack horizontal divider drag handling
  const handleAttackHorizontalDividerDrag = (index: number, e: React.MouseEvent) => {
    e.preventDefault();
    const imgRect = attackSpriteSheetRef.current?.getBoundingClientRect();
    if (!imgRect) return;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const relativeY = moveEvent.clientY - imgRect.top;
      const percentage = Math.max(0, Math.min(100, (relativeY / imgRect.height) * 100));

      const newPositions = [...attackHorizontalDividers];
      const minPos = index > 0 ? newPositions[index - 1] + 2 : 2;
      const maxPos = index < newPositions.length - 1 ? newPositions[index + 1] - 2 : 98;
      newPositions[index] = Math.max(minPos, Math.min(maxPos, percentage));
      setAttackHorizontalDividers(newPositions);
    };

    const handleMouseUp = () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  // Idle vertical divider drag handling
  const handleIdleVerticalDividerDrag = (index: number, e: React.MouseEvent) => {
    e.preventDefault();
    const imgRect = idleSpriteSheetRef.current?.getBoundingClientRect();
    if (!imgRect) return;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const relativeX = moveEvent.clientX - imgRect.left;
      const percentage = Math.max(0, Math.min(100, (relativeX / imgRect.width) * 100));

      const newPositions = [...idleVerticalDividers];
      const minPos = index > 0 ? newPositions[index - 1] + 2 : 2;
      const maxPos = index < newPositions.length - 1 ? newPositions[index + 1] - 2 : 98;
      newPositions[index] = Math.max(minPos, Math.min(maxPos, percentage));
      setIdleVerticalDividers(newPositions);
    };

    const handleMouseUp = () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  // Idle horizontal divider drag handling
  const handleIdleHorizontalDividerDrag = (index: number, e: React.MouseEvent) => {
    e.preventDefault();
    const imgRect = idleSpriteSheetRef.current?.getBoundingClientRect();
    if (!imgRect) return;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const relativeY = moveEvent.clientY - imgRect.top;
      const percentage = Math.max(0, Math.min(100, (relativeY / imgRect.height) * 100));

      const newPositions = [...idleHorizontalDividers];
      const minPos = index > 0 ? newPositions[index - 1] + 2 : 2;
      const maxPos = index < newPositions.length - 1 ? newPositions[index + 1] - 2 : 98;
      newPositions[index] = Math.max(minPos, Math.min(maxPos, percentage));
      setIdleHorizontalDividers(newPositions);
    };

    const handleMouseUp = () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  // Export functions
  const downloadImage = (href: string | null, filename: string) => {
    if (!href) return;
    const link = document.createElement("a");
    link.href = href;
    link.download = filename;
    link.click();
  };

  const downloadBlob = (blob: Blob, filename: string) => {
    const href = URL.createObjectURL(blob);
    downloadImage(href, filename);
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  };

  const exportWalkSpriteSheet = () => {
    downloadImage(walkBgRemovedUrl, gameMode === "isometric" ? "walk-down-sprite-sheet.png" : "walk-sprite-sheet.png");
  };

  const exportJumpSpriteSheet = () => {
    downloadImage(jumpBgRemovedUrl, gameMode === "isometric" ? "walk-up-sprite-sheet.png" : "jump-sprite-sheet.png");
  };

  const exportAttackSpriteSheet = () => {
    downloadImage(attackBgRemovedUrl, gameMode === "isometric" ? "walk-side-sprite-sheet.png" : "attack-sprite-sheet.png");
  };

  const exportIdleSpriteSheet = () => {
    downloadImage(idleBgRemovedUrl, gameMode === "isometric" ? "walk-left-sprite-sheet.png" : "idle-sprite-sheet.png");
  };

  const exportIsoAttackDownSpriteSheet = () => {
    downloadImage(isoAttackDownBgUrl, "attack-down-sprite-sheet.png");
  };

  const exportIsoAttackUpSpriteSheet = () => {
    downloadImage(isoAttackUpBgUrl, "attack-up-sprite-sheet.png");
  };

  const exportIsoAttackSideSpriteSheet = () => {
    downloadImage(isoAttackSideBgUrl, "attack-side-sprite-sheet.png");
  };

  const exportIsoIdleSpriteSheet = () => {
    downloadImage(isoIdleBgUrl, "idle-sprite-sheet.png");
  };

  const exportIsoSpriteSheet = async (sprite: IsoSprite) => {
    const src = sprite.bgRemovedUrl || sprite.url;
    if (!src) return;
    if (!sprite.flipX) {
      downloadImage(src, `${sprite.id.toLowerCase()}-sprite-sheet.png`);
      return;
    }
    const mirrored = await flipDataUrlHorizontal(src);
    downloadImage(mirrored, `${sprite.id.toLowerCase()}-sprite-sheet.png`);
  };

  const exportAllFrames = async () => {
    const groups = gameMode === "isometric"
      ? isoSprites.map((sprite) => [
          `${sprite.action}/${sprite.direction.toLowerCase()}`,
          sprite.frames,
          Boolean(sprite.flipX),
        ] as const)
      : [
          ["walk", walkExtractedFrames, false],
          ["jump", jumpExtractedFrames, false],
          ["attack", attackExtractedFrames, false],
          ["idle", idleExtractedFrames, false],
        ] as const;

    const files: ZipFile[] = [];
    for (const [prefix, frames, flipX] of groups) {
      for (let index = 0; index < frames.length; index++) {
        const frame = frames[index];
        const frameNumber = String(index + 1).padStart(2, "0");
        const filePrefix = prefix.split("/").pop() || prefix;
        const dataUrl = flipX ? await flipDataUrlHorizontal(frame.dataUrl) : frame.dataUrl;
        files.push({
          name: `${prefix}/${filePrefix}-frame-${frameNumber}.png`,
          data: dataUrlToBytes(dataUrl),
        });
      }
    }

    if (files.length === 0) return;
    downloadBlob(
      createZipBlob(files),
      gameMode === "isometric" ? "isometric-sprite-frames.zip" : "sprite-frames.zip"
    );
  };

  const proceedToFrameExtraction = () => {
    setCompletedSteps((prev) => new Set([...Array.from(prev), 3]));
    setCurrentStep(4);
  };

  const proceedToSandbox = () => {
    setCompletedSteps((prev) => new Set([...Array.from(prev), 4, 5]));
    setCurrentStep(6);
  };

  return (
    <main className="container">
      <header className="header">
        <div className="header-logo">
          <FalLogo size={36} />
          <h1>Sprite Sheet Creator</h1>
        </div>
        <p>Create pixel art sprite sheets using fal.ai</p>
      </header>

      <div style={{ marginBottom: "1rem", textAlign: "right" }}>
        <button className="btn btn-secondary" onClick={() => setIsCachePanelOpen((open) => !open)}>
          Cache ({cacheInfo?.files.length || 0})
        </button>
      </div>

      {isCachePanelOpen && (
        <div style={{ marginBottom: "1.5rem", padding: "1rem", background: "var(--bg-secondary)", border: "1px solid var(--border-color)", borderRadius: "8px" }}>
          <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-tertiary)", marginBottom: "0.5rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Generated Image Cache
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr auto auto auto", gap: "0.5rem", alignItems: "center" }}>
            <input
              className="text-input"
              value={cacheDirInput}
              onChange={(e) => setCacheDirInput(e.target.value)}
              placeholder="Cache folder path"
              style={{ margin: 0 }}
            />
            <button className="btn btn-secondary" onClick={updateCacheDir}>Save</button>
            <button className="btn btn-secondary" onClick={openCacheDir}>Open</button>
            <button className="btn btn-secondary" onClick={clearCacheDir}>Clear</button>
          </div>
          <p style={{ marginTop: "0.5rem", color: "var(--text-tertiary)", fontSize: "0.8rem" }}>
            {cacheInfo?.dir || "generated-cache"} · {cacheInfo?.files.length || 0} files
            {cacheStatus ? ` · ${cacheStatus}` : ""}
          </p>
        </div>
      )}

      {/* Steps indicator */}
      <div className="steps-indicator">
        {[1, 2, 3, 4, 5].map((displayStep) => {
          // Map display step 5 to internal step 6 (sandbox)
          const internalStep = displayStep === 5 ? 6 : displayStep;
          return (
            <div
              key={displayStep}
              className={`step-dot ${currentStep === internalStep ? "active" : ""} ${
                completedSteps.has(internalStep) ? "completed" : ""
              }`}
              style={{ cursor: completedSteps.has(internalStep) || currentStep === internalStep ? "pointer" : "default" }}
              onClick={() => {
                if (completedSteps.has(internalStep) || currentStep === internalStep) {
                  setCurrentStep(internalStep as Step);
                }
              }}
            />
          );
        })}
      </div>

      {error && <div className="error-message">{error}</div>}

      {stylePreview && (
        <div
          onClick={() => setStylePreview(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "2rem",
            background: "rgba(0, 0, 0, 0.78)",
          }}
        >
          <button
            onClick={(e) => {
              e.stopPropagation();
              setStylePreview(null);
            }}
            style={{
              position: "absolute",
              top: "1rem",
              right: "1rem",
              width: "40px",
              height: "40px",
              borderRadius: "50%",
              border: "1px solid var(--border-color)",
              background: "var(--bg-secondary)",
              color: "var(--text-primary)",
              cursor: "pointer",
              fontSize: "1.5rem",
              lineHeight: 1,
            }}
            aria-label="Close style preview"
          >
            x
          </button>
          <div onClick={(e) => e.stopPropagation()} style={{ maxWidth: "min(92vw, 760px)", maxHeight: "90vh" }}>
            <img
              src={stylePreview.src}
              alt={`${stylePreview.label} enlarged example`}
              style={{ maxWidth: "100%", maxHeight: "82vh", objectFit: "contain", borderRadius: "8px", background: "#fff", display: "block" }}
            />
            <div style={{ color: "#fff", fontWeight: 600, marginTop: "0.75rem", textAlign: "center" }}>{stylePreview.label}</div>
          </div>
        </div>
      )}

      {floatingPreview && (
        <div
          style={{
            position: "fixed",
            left: Math.max(16, floatingPreview.x + 24),
            top: Math.max(16, floatingPreview.y + 24),
            width: 440,
            maxWidth: "min(440px, calc(100vw - 2rem))",
            pointerEvents: "none",
            zIndex: 1200,
            border: "1px solid rgba(255,255,255,0.14)",
            borderRadius: "12px",
            background: "rgba(10, 14, 22, 0.96)",
            boxShadow: "0 18px 48px rgba(0,0,0,0.5)",
            padding: "0.9rem",
          }}
        >
          <img
            src={floatingPreview.src}
            alt={floatingPreview.label}
            style={{
              width: "100%",
              maxHeight: "460px",
              objectFit: "contain",
              borderRadius: "10px",
              background: "#fff",
              display: "block",
            }}
          />
          <div style={{ marginTop: "0.75rem", color: "#fff", fontWeight: 700 }}>
            Preview of {floatingPreview.label}
          </div>
          {floatingPreview.caption && (
            <div style={{ color: "rgba(255,255,255,0.72)", fontSize: "0.84rem", marginTop: "0.25rem", lineHeight: 1.45 }}>
              {floatingPreview.caption}
            </div>
          )}
        </div>
      )}

      {showCancelGenerationConfirm && (
        <div
          onClick={() => setShowCancelGenerationConfirm(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1300,
            background: "rgba(0, 0, 0, 0.72)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1.5rem",
          }}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            style={{
              width: "min(460px, 100%)",
              borderRadius: "14px",
              border: "1px solid rgba(255,255,255,0.08)",
              background: "var(--bg-secondary)",
              padding: "1.25rem",
            }}
          >
            <div style={{ color: "#ff6b6b", fontSize: "2rem", lineHeight: 1, marginBottom: "0.5rem" }}>X</div>
            <h3 style={{ marginBottom: "0.5rem" }}>Cancel remaining generations?</h3>
            <p style={{ color: "var(--text-tertiary)", marginBottom: "1rem" }}>
              The current request will stop and the completed sheets will be kept available for you to review or resume.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem" }}>
              <button className="btn btn-secondary" autoFocus onClick={() => setShowCancelGenerationConfirm(false)}>
                No
              </button>
              <button className="btn btn-danger" onClick={cancelSpriteGeneration}>
                Yes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Step 1: Generate Character */}
      {currentStep === 1 && (
        <div className="step-container">
          <h2 className="step-title">
            <span className="step-number">1</span>
            Generate Character
          </h2>

          {/* Image model toggle — segmented control */}
          <div style={{ marginBottom: "1.5rem" }}>
            <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-tertiary)", marginBottom: "0.5rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>Image Model</label>
            <div style={{ display: "inline-flex", borderRadius: "8px", overflow: "hidden", border: "1px solid var(--border-color)" }}>
              <button
                onClick={() => setImageModel("nano-banana-pro")}
                style={{
                  padding: "0.5rem 1.25rem",
                  fontSize: "0.85rem",
                  fontWeight: 500,
                  border: "none",
                  cursor: "pointer",
                  transition: "all 0.15s",
                  background: imageModel === "nano-banana-pro" ? "var(--fal-purple-deep)" : "var(--bg-secondary)",
                  color: imageModel === "nano-banana-pro" ? "#fff" : "var(--text-secondary)",
                }}
              >
                Nano Banana Pro
              </button>
              <button
                onClick={() => setImageModel("gpt-image-2")}
                style={{
                  padding: "0.5rem 1.25rem",
                  fontSize: "0.85rem",
                  fontWeight: 500,
                  border: "none",
                  borderLeft: "1px solid var(--border-color)",
                  cursor: "pointer",
                  transition: "all 0.15s",
                  background: imageModel === "gpt-image-2" ? "var(--fal-purple-deep)" : "var(--bg-secondary)",
                  color: imageModel === "gpt-image-2" ? "#fff" : "var(--text-secondary)",
                }}
              >
                GPT-Image-2
              </button>
            </div>

            {imageModel === "gpt-image-2" && (
              <div style={{ marginTop: "0.75rem" }}>
                <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-tertiary)", marginBottom: "0.5rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>Quality</label>
                <select
                  value={gptImageQuality}
                  onChange={(e) => setGptImageQuality(e.target.value as GptImageQuality)}
                  style={{
                    padding: "0.5rem 2.25rem 0.5rem 0.75rem",
                    fontFamily: "inherit",
                    fontSize: "0.85rem",
                    fontWeight: 500,
                    color: "var(--text-primary)",
                    border: "1px solid var(--border-color)",
                    borderRadius: "8px",
                    cursor: "pointer",
                    minWidth: "160px",
                    outline: "none",
                    appearance: "none",
                    WebkitAppearance: "none",
                    MozAppearance: "none",
                    background: "var(--bg-secondary) url(\"data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6' fill='none'%3E%3Cpath d='M1 1l4 4 4-4' stroke='rgba(255,255,255,0.6)' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\") no-repeat right 0.85rem center",
                  }}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
            )}
          </div>

          {/* Visual style selector */}
          <div style={{ marginBottom: "1.5rem" }}>
            <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-tertiary)", marginBottom: "0.5rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>Visual Style Candidates</label>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "0.5rem" }}>
              {VISUAL_STYLES.map((style) => {
                const checked = selectedVisualStyleIds.includes(style.id);
                const exampleFile = STYLE_EXAMPLES[style.id];
                const exampleSrc = exampleFile ? `/api/style-example?file=${encodeURIComponent(exampleFile)}` : null;
                return (
                  <label
                    key={style.id}
                    onMouseEnter={(event) => {
                      if (exampleSrc) {
                        showFloatingPreview(event, {
                          label: style.label,
                          src: exampleSrc,
                          caption: "Style example",
                        });
                      }
                    }}
                    onMouseMove={moveFloatingPreview}
                    onMouseLeave={hideFloatingPreview}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.5rem",
                      padding: "0.65rem 0.75rem",
                      color: checked ? "var(--text-primary)" : "var(--text-secondary)",
                      border: `1px solid ${checked ? "var(--accent-color)" : "var(--border-color)"}`,
                      borderRadius: "8px",
                      background: checked ? "rgba(143, 99, 255, 0.14)" : "var(--bg-secondary)",
                      cursor: "pointer",
                      fontSize: "0.85rem",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleVisualStyleCandidate(style.id)}
                    />
                    {style.label}
                  </label>
                );
              })}
            </div>
            <p style={{ color: "var(--text-tertiary)", fontSize: "0.85rem", marginTop: "0.5rem" }}>
              Selected: {selectedVisualStyles.map((style) => style.label).join(", ")}
            </p>
            {selectedVisualStyleIds.includes("custom") && (
              <textarea
                className="text-input"
                rows={2}
                spellCheck={false}
                placeholder="Describe the style to apply everywhere, e.g. 'dark inked roguelike character art with muted watercolor shading.'"
                value={customVisualStyle}
                onChange={(e) => setCustomVisualStyle(e.target.value)}
                style={{ marginTop: "0.75rem" }}
              />
            )}
            <div style={{ marginTop: "1rem" }}>
              <h3 style={{ fontSize: "0.85rem", color: "var(--text-tertiary)", marginBottom: "0.75rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                Style Examples
              </h3>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(9, minmax(0, 1fr))", gap: "0.5rem" }}>
                {VISUAL_STYLES.filter((style) => STYLE_EXAMPLES[style.id]).map((style) => {
                  const file = STYLE_EXAMPLES[style.id]!;
                  const src = `/api/style-example?file=${encodeURIComponent(file)}`;
                  return (
                    <button
                      key={style.id}
                      onClick={() => setStylePreview({ label: style.label, src })}
                      onMouseEnter={(event) => showFloatingPreview(event, { label: style.label, src, caption: "Style example" })}
                      onMouseMove={moveFloatingPreview}
                      onMouseLeave={hideFloatingPreview}
                      style={{
                        border: "1px solid var(--border-color)",
                        borderRadius: "8px",
                        background: "var(--bg-secondary)",
                        color: "var(--text-secondary)",
                        padding: "0.4rem",
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                    >
                      <img
                        src={src}
                        alt={`${style.label} example`}
                        style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "cover", borderRadius: "6px", display: "block", marginBottom: "0.35rem" }}
                      />
                      <div style={{ fontSize: "0.68rem", fontWeight: 600, lineHeight: 1.25 }}>{style.label}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Game mode toggle — segmented control */}
          <div style={{ marginBottom: "1.5rem" }}>
            <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-tertiary)", marginBottom: "0.5rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>Game Style</label>
            <div style={{ display: "inline-flex", borderRadius: "8px", overflow: "hidden", border: "1px solid var(--border-color)" }}>
              <button
                onClick={() => setGameMode("side-scroller")}
                style={{
                  padding: "0.5rem 1.25rem",
                  fontSize: "0.85rem",
                  fontWeight: 500,
                  border: "none",
                  cursor: "pointer",
                  transition: "all 0.15s",
                  background: gameMode === "side-scroller" ? "var(--accent-color)" : "var(--bg-secondary)",
                  color: gameMode === "side-scroller" ? "#fff" : "var(--text-secondary)",
                }}
              >
                Side-Scroller
              </button>
              <button
                onClick={() => setGameMode("isometric")}
                style={{
                  padding: "0.5rem 1.25rem",
                  fontSize: "0.85rem",
                  fontWeight: 500,
                  border: "none",
                  borderLeft: "1px solid var(--border-color)",
                  cursor: "pointer",
                  transition: "all 0.15s",
                  background: gameMode === "isometric" ? "var(--accent-color)" : "var(--bg-secondary)",
                  color: gameMode === "isometric" ? "#fff" : "var(--text-secondary)",
                }}
              >
                Isometric (RPG)
              </button>
            </div>
          </div>

          {gameMode === "isometric" && (
            <div style={{ marginBottom: "1.5rem", padding: "1rem", background: "var(--bg-secondary)", border: "1px solid var(--border-color)", borderRadius: "8px" }}>
              <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-tertiary)", marginBottom: "0.75rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                Isometric Sprite Bundle
              </label>
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "0.75rem" }}>
                <button
                  className={`btn ${isoMovementMode === "4-way" ? "btn-primary" : "btn-secondary"}`}
                  onClick={() => setIsoMovementMode("4-way")}
                >
                  4-way Movement
                </button>
                <button
                  className={`btn ${isoMovementMode === "8-way" ? "btn-primary" : "btn-secondary"}`}
                  onClick={() => setIsoMovementMode("8-way")}
                >
                  8-way Movement
                </button>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "0.75rem", marginBottom: "1rem" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--text-secondary)", fontSize: "0.9rem" }}>
                  <input type="checkbox" checked={isoIncludeJump} onChange={(e) => setIsoIncludeJump(e.target.checked)} />
                  Include jump
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--text-secondary)", fontSize: "0.9rem" }}>
                  <input type="checkbox" checked={isoIncludeAttack} onChange={(e) => setIsoIncludeAttack(e.target.checked)} />
                  Include attack
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--text-secondary)", fontSize: "0.9rem" }}>
                  <input type="checkbox" checked={isoIncludeIdle} onChange={(e) => setIsoIncludeIdle(e.target.checked)} />
                  Include idle
                </label>
              </div>
              <div className="input-group" style={{ marginBottom: "0.75rem" }}>
                <label htmlFor="promptEnhancement">Prompt Enhancement</label>
                <textarea
                  id="promptEnhancement"
                  className="text-input"
                  rows={2}
                  spellCheck={false}
                  placeholder="Optional generation note, e.g. '8 leg spider movement; all legs coordinate naturally, not humanoid walking.'"
                  value={promptEnhancement}
                  onChange={(e) => setPromptEnhancement(e.target.value)}
                />
              </div>
            </div>
          )}

          {/* Input mode tabs */}
          <div style={{ display: "flex", gap: "0.5rem", marginBottom: "1rem" }}>
            <button
              className={`btn ${characterInputMode === "text" ? "btn-primary" : "btn-secondary"}`}
              onClick={() => setCharacterInputMode("text")}
            >
              Text Prompt
            </button>
            <button
              className={`btn ${characterInputMode === "image" ? "btn-primary" : "btn-secondary"}`}
              onClick={() => setCharacterInputMode("image")}
            >
              From Image
            </button>
          </div>

          {characterInputMode === "text" ? (
            <div className="input-group">
              <label htmlFor="prompt">Character Prompt</label>
              <textarea
                id="prompt"
                className="text-input"
                rows={3}
                spellCheck={false}
                placeholder="Describe your character (e.g., 'knight with sword and shield, medieval armor, bright heroic colors')"
                value={characterPrompt}
                onChange={(e) => setCharacterPrompt(e.target.value)}
              />
            </div>
          ) : (
            <>
              <div className="input-group">
                <label>Upload Image</label>
                {!inputImageUrl ? (
                  <label
                    htmlFor="imageUpload"
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: "2rem",
                      border: "2px dashed var(--border-color)",
                      borderRadius: "8px",
                      cursor: "pointer",
                      transition: "border-color 0.2s, background 0.2s",
                      background: "var(--bg-secondary)",
                    }}
                    onMouseOver={(e) => {
                      e.currentTarget.style.borderColor = "var(--accent-color)";
                      e.currentTarget.style.background = "var(--bg-tertiary)";
                    }}
                    onMouseOut={(e) => {
                      e.currentTarget.style.borderColor = "var(--border-color)";
                      e.currentTarget.style.background = "var(--bg-secondary)";
                    }}
                  >
                    <svg
                      width="48"
                      height="48"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      style={{ color: "var(--text-tertiary)", marginBottom: "0.75rem" }}
                    >
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <polyline points="17 8 12 3 7 8" />
                      <line x1="12" y1="3" x2="12" y2="15" />
                    </svg>
                    <span style={{ color: "var(--text-secondary)", fontSize: "0.95rem" }}>
                      Click to upload an image
                    </span>
                    <span style={{ color: "var(--text-tertiary)", fontSize: "0.8rem", marginTop: "0.25rem" }}>
                      PNG, JPG, WEBP supported
                    </span>
                    <input
                      id="imageUpload"
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const reader = new FileReader();
                          reader.onload = (event) => {
                            setInputImageUrl(event.target?.result as string);
                            setCharacterImageUrl(null);
                            setCharacterSourceImageUrl(null);
                            setCharacterCandidates([]);
                          };
                          reader.readAsDataURL(file);
                        }
                      }}
                      style={{ display: "none" }}
                    />
                  </label>
                ) : (
                  <div
                    style={{
                      position: "relative",
                      display: "inline-block",
                      padding: "1rem",
                      border: "2px solid var(--border-color)",
                      borderRadius: "8px",
                      background: "var(--bg-secondary)",
                    }}
                  >
                    <img
                      src={inputImageUrl}
                      alt="Uploaded preview"
                      style={{ maxWidth: "250px", maxHeight: "250px", borderRadius: "4px", display: "block" }}
                    />
                    <button
                      onClick={() => {
                        setInputImageUrl("");
                        setCharacterImageUrl(null);
                        setCharacterSourceImageUrl(null);
                        setCharacterCandidates([]);
                      }}
                      style={{
                        position: "absolute",
                        top: "0.5rem",
                        right: "0.5rem",
                        width: "28px",
                        height: "28px",
                        borderRadius: "50%",
                        border: "none",
                        background: "var(--bg-primary)",
                        color: "var(--text-secondary)",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "1.2rem",
                        lineHeight: 1,
                      }}
                      title="Remove image"
                    >
                      ×
                    </button>
                  </div>
                )}
              </div>
              <div className="input-group" style={{ marginTop: "1rem" }}>
                <label htmlFor="promptOptional">Additional Instructions (optional)</label>
                <textarea
                  id="promptOptional"
                  className="text-input"
                  rows={2}
                  spellCheck={false}
                  placeholder="Any additional instructions for the style conversion..."
                  value={characterPrompt}
                  onChange={(e) => setCharacterPrompt(e.target.value)}
                />
              </div>
            </>
          )}

          <div className="input-group" style={{ marginTop: "1rem" }}>
            <label htmlFor="attackPromptModifier">Attack Prompt Modifier (optional)</label>
            <input
              id="attackPromptModifier"
              className="text-input"
              type="text"
              spellCheck={false}
              placeholder="e.g. web shot, goo spit, poison burst, ice slash"
              value={attackPromptModifier}
              onChange={(e) => setAttackPromptModifier(e.target.value)}
            />
          </div>

          <div className="button-group">
            <button
              className="btn btn-primary"
              onClick={generateCharacter}
              disabled={
                isGeneratingCharacter ||
                (characterInputMode === "text" && !characterPrompt.trim()) ||
                (characterInputMode === "image" && !inputImageUrl.trim())
              }
            >
              {isGeneratingCharacter
                ? "Generating..."
                : characterInputMode === "image"
                ? selectedVisualStyleIds.length > 1 ? "Convert to Selected Styles" : "Convert to Chosen Style"
                : selectedVisualStyleIds.length > 1 ? "Generate Style Candidates" : "Generate Character"}
            </button>
          </div>

          <div style={{ marginTop: "0.85rem", border: "1px solid var(--border-color)", borderRadius: "10px", background: "var(--bg-secondary)", overflow: "hidden" }}>
            <div style={{ padding: "0.75rem 0.9rem", color: "var(--text-secondary)", fontSize: "0.83rem", fontWeight: 600 }}>
              Character generation estimate
            </div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.84rem" }}>
              <thead>
                <tr style={{ color: "var(--text-tertiary)", textAlign: "left" }}>
                  <th style={{ padding: "0.55rem 0.9rem", fontWeight: 500 }}>Type</th>
                  <th style={{ padding: "0.55rem 0.9rem", fontWeight: 500 }}>Quantity</th>
                  <th style={{ padding: "0.55rem 0.9rem", fontWeight: 500 }}>Cost Each</th>
                  <th style={{ padding: "0.55rem 0.9rem", fontWeight: 500 }}>Total</th>
                </tr>
              </thead>
              <tbody>
                <tr style={{ color: "var(--text-secondary)", borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                  <td style={{ padding: "0.6rem 0.9rem" }}>Style candidates ({selectedVisualStyles.map((style) => style.label).join(", ")})</td>
                  <td style={{ padding: "0.6rem 0.9rem" }}>{characterCandidateCount}</td>
                  <td style={{ padding: "0.6rem 0.9rem" }}>{perImageEstimate ? formatCost(perImageEstimate) : "?"}</td>
                  <td style={{ padding: "0.6rem 0.9rem" }}>{perImageEstimate ? formatCost(characterCandidateCost) : "pricing unavailable"}</td>
                </tr>
              </tbody>
            </table>
            <div style={{ padding: "0.8rem 0.9rem", borderTop: "1px solid rgba(255,255,255,0.06)", color: "#ff6b6b", fontSize: "0.9rem", fontWeight: 700 }}>
              Total Cost Estimate for this generation: {perImageEstimate ? formatCost(characterCandidateCost) : "pricing unavailable"}
            </div>
            <div style={{ color: "#ff9a9a", fontSize: "0.78rem", padding: "0 0.9rem 0.8rem" }}>
              Estimate only. Actual fal.ai pricing can change and may vary by output size or endpoint.
            </div>
          </div>

          {isGeneratingCharacter && (
            <div className="loading">
              <FalSpinner />
              <span className="loading-text">
                {characterInputMode === "image"
                  ? "Converting to selected style candidates..."
                  : "Generating style candidates..."}
              </span>
            </div>
          )}

          {characterCandidates.length > 1 && (
            <div style={{ marginTop: "1.25rem" }}>
              <h3 style={{ fontSize: "1rem", color: "var(--text-primary)", marginBottom: "0.75rem" }}>
                Choose Character Style
              </h3>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "1rem" }}>
                {characterCandidates.map((candidate) => {
                  const selected = characterImageUrl === candidate.imageUrl;
                  const isRegeneratingThis = regeneratingCharacterStyleId === candidate.styleId;
                  return (
                    <div
                      key={`${candidate.styleId}-${candidate.imageUrl}`}
                      style={{
                        padding: "0.75rem",
                        border: `2px solid ${selected ? "var(--accent-color)" : "var(--border-color)"}`,
                        borderRadius: "8px",
                        background: selected ? "rgba(143, 99, 255, 0.14)" : "var(--bg-secondary)",
                        color: "var(--text-primary)",
                        textAlign: "left",
                      }}
                    >
                      <button
                        onClick={() => useCharacterCandidate(candidate)}
                        style={{
                          width: "100%",
                          border: "none",
                          background: "transparent",
                          padding: 0,
                          margin: 0,
                          cursor: "pointer",
                          textAlign: "left",
                          color: "inherit",
                        }}
                      >
                        <img
                          src={candidate.imageUrl}
                          alt={`${candidate.styleLabel} character candidate`}
                          style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "contain", borderRadius: "6px", background: "#fff", marginBottom: "0.65rem" }}
                        />
                      </button>
                      <div style={{ fontWeight: 600, fontSize: "0.9rem" }}>{candidate.styleLabel}</div>
                      <div style={{ color: "var(--text-tertiary)", fontSize: "0.78rem", marginTop: "0.25rem" }}>
                        {selected ? "Selected for sprite generation" : "Use this style"}
                      </div>
                      <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.75rem" }}>
                        <button
                          className={selected ? "btn btn-success" : "btn btn-secondary"}
                          onClick={() => useCharacterCandidate(candidate)}
                          style={{ flex: 1, fontSize: "0.78rem", padding: "0.4rem 0.6rem" }}
                        >
                          {selected ? "Selected" : "Use"}
                        </button>
                        <button
                          className="btn btn-secondary"
                          onClick={() => regenerateCharacterCandidate(candidate.styleId)}
                          disabled={isGeneratingCharacter || regeneratingCharacterStyleId !== null}
                          style={{ flex: 1, fontSize: "0.78rem", padding: "0.4rem 0.6rem" }}
                        >
                          {isRegeneratingThis ? "Regenerating..." : "Regen"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {characterImageUrl && (
            <>
              <div className="image-preview">
                <img src={characterImageUrl} alt="Generated character" />
              </div>

              <div className="button-group">
                <button
                  className="btn btn-secondary"
                  onClick={generateCharacter}
                  disabled={isGeneratingCharacter}
                >
                  Regenerate
                </button>
                <button
                  className="btn btn-success"
                  onClick={generateSpriteSheet}
                  disabled={isGeneratingSpriteSheet}
                >
                  {isGeneratingSpriteSheet ? "Creating Sprite Sheet..." : "Use for Sprite Sheet →"}
                </button>
              </div>

              <div style={{ marginTop: "0.85rem", border: "1px solid var(--border-color)", borderRadius: "10px", background: "var(--bg-secondary)", overflow: "hidden" }}>
                <div style={{ padding: "0.75rem 0.9rem", color: "var(--text-secondary)", fontSize: "0.83rem", fontWeight: 600 }}>
                  Sprite generation estimate for selected style: {priceLabel}
                </div>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.84rem" }}>
                  <thead>
                    <tr style={{ color: "var(--text-tertiary)", textAlign: "left" }}>
                      <th style={{ padding: "0.55rem 0.9rem", fontWeight: 500 }}>Sheet Type</th>
                      <th style={{ padding: "0.55rem 0.9rem", fontWeight: 500 }}>Quantity</th>
                      <th style={{ padding: "0.55rem 0.9rem", fontWeight: 500 }}>Cost Each</th>
                      <th style={{ padding: "0.55rem 0.9rem", fontWeight: 500 }}>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {spriteCostLines.map((line) => (
                      <tr key={line.label} style={{ color: "var(--text-secondary)", borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                        <td style={{ padding: "0.6rem 0.9rem" }}>{line.label}</td>
                        <td style={{ padding: "0.6rem 0.9rem" }}>{line.count}</td>
                        <td style={{ padding: "0.6rem 0.9rem" }}>{perImageEstimate ? formatCost(perImageEstimate) : "?"}</td>
                        <td style={{ padding: "0.6rem 0.9rem" }}>{perImageEstimate ? formatCost(line.count * perImageEstimate) : "pricing unavailable"}</td>
                      </tr>
                    ))}
                    <tr style={{ color: "var(--text-secondary)", borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                      <td style={{ padding: "0.6rem 0.9rem" }}>Generated image count</td>
                      <td style={{ padding: "0.6rem 0.9rem" }}>{spriteGenerationCount}</td>
                      <td style={{ padding: "0.6rem 0.9rem" }}>-</td>
                      <td style={{ padding: "0.6rem 0.9rem" }}>-</td>
                    </tr>
                  </tbody>
                </table>
                {gameMode === "isometric" && (
                  <div style={{ padding: "0.75rem 0.9rem", borderTop: "1px solid rgba(255,255,255,0.06)", color: "var(--text-tertiary)", fontSize: "0.8rem", lineHeight: 1.55 }}>
                    {isoMovementMode === "8-way"
                      ? "8-way generation creates South, North, East, South-East, and North-East sheets directly. West mirrors East, South-West mirrors South-East, and North-West mirrors North-East, so those 3 mirrored directions do not add image cost."
                      : "4-way generation creates South, North, and East sheets directly. West mirrors East, so that mirrored direction does not add image cost."}
                  </div>
                )}
                <div style={{ padding: "0.8rem 0.9rem", borderTop: "1px solid rgba(255,255,255,0.06)", color: "#ff6b6b", fontSize: "0.9rem", fontWeight: 700 }}>
                  Total Cost Estimate for this generation: {perImageEstimate ? formatCost(spriteGenerationCost) : "pricing unavailable"}
                </div>
              </div>

              {isGeneratingSpriteSheet && spriteGenerationProgress && (
                <div
                  style={{
                    marginTop: "1rem",
                    padding: "1rem",
                    border: "1px solid var(--border-color)",
                    borderRadius: "10px",
                    background: "var(--bg-secondary)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem", marginBottom: "0.8rem" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                    <FalSpinner />
                    <div>
                      <div style={{ color: "var(--text-primary)", fontWeight: 700 }}>
                        Generating sprite sheets
                      </div>
                      <div style={{ color: "var(--text-tertiary)", fontSize: "0.84rem" }}>
                        {spriteGenerationProgress.completed} of {spriteGenerationProgress.total} complete
                        {spriteGenerationProgress.currentLabel ? `, now generating ${spriteGenerationProgress.currentLabel}` : ""}
                      </div>
                    </div>
                    </div>
                    {spriteGenerationProgress.currentLabel && (
                      <div
                        style={{
                          padding: "0.6rem 1rem",
                          borderRadius: "999px",
                          background: "rgba(143, 99, 255, 0.22)",
                          color: "#e3d8ff",
                          fontSize: "1.05rem",
                          fontWeight: 700,
                          minWidth: "220px",
                          textAlign: "center",
                        }}
                      >
                        {spriteGenerationProgress.currentLabel}
                      </div>
                    )}
                    <button
                      onClick={() => setShowCancelGenerationConfirm(true)}
                      style={{
                        width: "54px",
                        minWidth: "54px",
                        height: "54px",
                        borderRadius: "999px",
                        border: "1px solid rgba(255,107,107,0.35)",
                        background: "rgba(255,107,107,0.12)",
                        color: "#ff6b6b",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "1.6rem",
                        fontWeight: 700,
                      }}
                      title="Cancel remaining generations"
                      aria-label="Cancel remaining generations"
                    >
                      X
                    </button>
                  </div>
                  <div
                    style={{
                      width: "100%",
                      height: "14px",
                      borderRadius: "999px",
                      background: "rgba(255,255,255,0.08)",
                      overflow: "hidden",
                      marginBottom: "0.75rem",
                    }}
                  >
                    <div
                      style={{
                        width: `${spriteGenerationProgress.total ? ((spriteGenerationProgress.completed + (spriteGenerationProgress.currentLabel ? 0.45 : 0)) / spriteGenerationProgress.total) * 100 : 0}%`,
                        height: "100%",
                        background: "linear-gradient(90deg, var(--accent-color), #45d1ff)",
                        transition: "width 0.2s ease",
                        minWidth: spriteGenerationProgress.completed || spriteGenerationProgress.currentLabel ? "16px" : 0,
                      }}
                    />
                  </div>
                  <div style={{ color: "var(--text-tertiary)", fontSize: "0.8rem", marginBottom: "0.45rem" }}>Completed</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem" }}>
                    {spriteGenerationProgress.completedLabels.map((label) => (
                      <span
                        key={label}
                        onMouseEnter={(event) => {
                          const isoSprite = partialGeneratedSpritesRef.current.find((candidate) => candidate.label === label)
                            || isoSprites.find((candidate) => candidate.label === label);
                          const sideKey = label.toLowerCase() as "walk" | "jump" | "attack" | "idle";
                          const src = isoSprite?.cachedUrl || isoSprite?.url || generatedSideResultsRef.current[sideKey];
                          if (src) {
                            showFloatingPreview(event, { label, src, caption: "Completed sheet preview" });
                          }
                        }}
                        onMouseMove={moveFloatingPreview}
                        onMouseLeave={hideFloatingPreview}
                        style={{
                          padding: "0.25rem 0.55rem",
                          borderRadius: "999px",
                          background: "rgba(76, 211, 138, 0.15)",
                          color: "#7ff0b0",
                          fontSize: "0.78rem",
                          cursor: "default",
                        }}
                      >
                        {label}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {cancelledGenerationSummary && (
                <div style={{ marginTop: "1rem", padding: "1rem", borderRadius: "10px", border: "1px solid rgba(255,107,107,0.2)", background: "rgba(255,107,107,0.06)" }}>
                  <div style={{ color: "#ff9b9b", fontWeight: 700, marginBottom: "0.35rem" }}>
                    Generation cancelled
                  </div>
                  <div style={{ color: "var(--text-secondary)", fontSize: "0.9rem", marginBottom: "0.9rem" }}>
                    {cancelledGenerationSummary.completed} completed, {cancelledGenerationSummary.remaining} remaining out of {cancelledGenerationSummary.total}.
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
                    <button className="btn btn-secondary" onClick={proceedWithCancelledGeneration}>Proceed as is</button>
                    <button className="btn btn-primary" onClick={resumePendingSpriteGeneration}>Pick up where left off</button>
                    <button
                      className="btn btn-secondary"
                      onClick={() => {
                        setCancelledGenerationSummary(null);
                        generateSpriteSheet();
                      }}
                    >
                      Start a fresh session
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Step 2: Sprite Sheets Generated */}
      {currentStep === 2 && (
        <div className="step-container">
          <h2 className="step-title">
            <span className="step-number">2</span>
            Sprite Sheets Generated
          </h2>

          <p className="description-text">
            {gameMode === "isometric"
              ? "Selected isometric sprite sheets have been generated. If poses don't look right, add a regeneration note and retry a sheet."
              : "Walk, jump, and attack sprite sheets have been generated. If poses don\u0027t look right, try regenerating."}
          </p>

          {gameMode === "isometric" ? (
            <>
              <div className="input-group">
                <label htmlFor="regenPromptEnhancement">Regeneration Note</label>
                <textarea
                  id="regenPromptEnhancement"
                  className="text-input"
                  rows={2}
                  spellCheck={false}
                  placeholder="Optional note used only when clicking Regen on a sheet..."
                  value={regeneratePromptEnhancement}
                  onChange={(e) => setRegeneratePromptEnhancement(e.target.value)}
                />
              </div>
              <h4 style={{ marginBottom: "0.5rem", color: "var(--text-secondary)", fontSize: "0.8rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>Selected Isometric Sprites</h4>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "1rem", marginBottom: "1.25rem" }}>
                {isoSprites.map((sprite) => (
                  <div key={sprite.id}>
                    <h4 style={{ marginBottom: "0.5rem", color: "var(--text-secondary)", fontSize: "0.85rem" }}>
                      {sprite.label}{sprite.flipX ? " (flipped)" : ""}
                    </h4>
                    {sprite.url && (
                      <div
                        className="image-preview"
                        style={{ margin: 0, opacity: regeneratingSpriteSheet === sprite.id ? 0.5 : 1 }}
                        onMouseEnter={(event) => {
                          const previewSrc = sprite.cachedBgUrl || sprite.bgRemovedUrl || sprite.cachedUrl || sprite.url;
                          if (previewSrc) {
                            showFloatingPreview(event, {
                              label: `${sprite.label}${sprite.flipX ? " (flipped)" : ""}`,
                              src: previewSrc,
                              caption: "Sheet preview",
                            });
                          }
                        }}
                        onMouseMove={moveFloatingPreview}
                        onMouseLeave={hideFloatingPreview}
                      >
                        <img src={sprite.url} alt={`${sprite.label} sprite sheet`} style={sprite.flipX ? { transform: "scaleX(-1)" } : undefined} />
                      </div>
                    )}
                    <button
                      className="btn btn-secondary"
                      onClick={() => regenerateIsoSprite(sprite.id)}
                      disabled={!sprite.generated || isGeneratingSpriteSheet || regeneratingSpriteSheet !== null || isRemovingBg}
                      style={{ fontSize: "0.75rem", padding: "0.25rem 0.5rem", marginTop: "0.5rem", width: "100%" }}
                    >
                      {sprite.generated ? (regeneratingSpriteSheet === sprite.id ? "Regenerating..." : "Regen") : "Auto-flipped"}
                    </button>
                  </div>
                ))}
              </div>
              <p style={{ fontSize: "0.8rem", color: "var(--text-tertiary)", fontStyle: "italic", marginBottom: "1.25rem" }}>
                West, north-west, and south-west variants are flipped from their right-facing source sheets.
              </p>
              <div style={{ display: "none" }}>
              {/* Walk sheets */}
              <h4 style={{ marginBottom: "0.5rem", color: "var(--text-secondary)", fontSize: "0.8rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>Walk Sprites</h4>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "1rem", marginBottom: "0.5rem" }}>
                {(["walk", "jump", "attack"] as const).map((slot) => {
                  const url = slot === "walk" ? walkSpriteSheetUrl : slot === "jump" ? jumpSpriteSheetUrl : attackSpriteSheetUrl;
                  return (
                    <div key={slot}>
                      <h4 style={{ marginBottom: "0.5rem", color: "var(--text-secondary)", fontSize: "0.85rem" }}>{getSheetLabel(slot)}</h4>
                      {url && (
                        <div className="image-preview" style={{ margin: 0, opacity: regeneratingSpriteSheet === slot ? 0.5 : 1 }}>
                          <img src={url} alt={`${getSheetLabel(slot)} sprite sheet`} />
                        </div>
                      )}
                      <button
                        className="btn btn-secondary"
                        onClick={() => regenerateSpriteSheet(slot)}
                        disabled={isGeneratingSpriteSheet || regeneratingSpriteSheet !== null || isRemovingBg}
                        style={{ fontSize: "0.75rem", padding: "0.25rem 0.5rem", marginTop: "0.5rem", width: "100%" }}
                      >
                        {regeneratingSpriteSheet === slot ? "Regenerating..." : `Regen`}
                      </button>
                    </div>
                  );
                })}
              </div>
              <p style={{ fontSize: "0.8rem", color: "var(--text-tertiary)", fontStyle: "italic", marginBottom: "1.25rem" }}>
                Walk Left is auto-flipped from Walk Right.
              </p>

              {/* Idle sheet */}
              <h4 style={{ marginBottom: "0.5rem", color: "var(--text-secondary)", fontSize: "0.8rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>Idle Sprite</h4>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "1rem", marginBottom: "1.25rem" }}>
                <div>
                  <h4 style={{ marginBottom: "0.5rem", color: "var(--text-secondary)", fontSize: "0.85rem" }}>Idle</h4>
                  {isoIdleUrl && (
                    <div className="image-preview" style={{ margin: 0, opacity: regeneratingSpriteSheet === "idle-iso" ? 0.5 : 1 }}>
                      <img src={isoIdleUrl} alt="Idle sprite sheet" />
                    </div>
                  )}
                  <button
                    className="btn btn-secondary"
                    onClick={async () => {
                      if (!characterImageUrl) return;
                      setRegeneratingSpriteSheet("idle-iso");
                      try {
                        const res = await fetch("/api/generate-sprite-sheet", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ characterImageUrl, type: "idle-iso", imageModel, gptImageQuality, ...visualStyleRequest }) });
                        const data = await res.json();
                        if (!res.ok) throw new Error(data.error);
                        setIsoIdleUrl(data.imageUrl);
                      } catch (err) { setError(err instanceof Error ? err.message : "Failed to regenerate idle"); }
                      finally { setRegeneratingSpriteSheet(null); }
                    }}
                    disabled={isGeneratingSpriteSheet || regeneratingSpriteSheet !== null || isRemovingBg}
                    style={{ fontSize: "0.75rem", padding: "0.25rem 0.5rem", marginTop: "0.5rem", width: "100%" }}
                  >
                    {regeneratingSpriteSheet === "idle-iso" ? "Regenerating..." : "Regen"}
                  </button>
                </div>
              </div>

              {/* Attack sheets */}
              <h4 style={{ marginBottom: "0.5rem", color: "var(--text-secondary)", fontSize: "0.8rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>Attack Sprites</h4>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "1rem", marginBottom: "0.5rem" }}>
                {(["attack-down", "attack-up", "attack-side"] as const).map((dir) => {
                  const url = dir === "attack-down" ? isoAttackDownUrl : dir === "attack-up" ? isoAttackUpUrl : isoAttackSideUrl;
                  const label = dir === "attack-down" ? "Attack Down" : dir === "attack-up" ? "Attack Up" : "Attack Side";
                  return (
                    <div key={dir}>
                      <h4 style={{ marginBottom: "0.5rem", color: "var(--text-secondary)", fontSize: "0.85rem" }}>{label}</h4>
                      {url && (
                        <div className="image-preview" style={{ margin: 0, opacity: regeneratingSpriteSheet === dir ? 0.5 : 1 }}>
                          <img src={url} alt={`${label} sprite sheet`} />
                        </div>
                      )}
                      <button
                        className="btn btn-secondary"
                        onClick={() => regenerateIsoAttack(dir)}
                        disabled={isGeneratingSpriteSheet || regeneratingSpriteSheet !== null || isRemovingBg}
                        style={{ fontSize: "0.75rem", padding: "0.25rem 0.5rem", marginTop: "0.5rem", width: "100%" }}
                      >
                        {regeneratingSpriteSheet === dir ? "Regenerating..." : `Regen`}
                      </button>
                    </div>
                  );
                })}
              </div>
              <p style={{ fontSize: "0.8rem", color: "var(--text-tertiary)", fontStyle: "italic", marginBottom: "1rem" }}>
                Attack Left is auto-flipped from Attack Side.
              </p>
              </div>
            </>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
              {(["walk", "jump", "attack", "idle"] as const).map((slot) => (
                <div key={slot}>
                  <h4 style={{ marginBottom: "0.5rem", color: "var(--text-secondary)", fontSize: "0.85rem" }}>
                    {getSheetLabel(slot)} (4 frames)
                  </h4>
                  {(slot === "walk" ? walkSpriteSheetUrl : slot === "jump" ? jumpSpriteSheetUrl : slot === "attack" ? attackSpriteSheetUrl : idleSpriteSheetUrl) && (
                    <div className="image-preview" style={{ margin: 0, opacity: regeneratingSpriteSheet === slot ? 0.5 : 1 }}>
                      <img
                        src={(slot === "walk" ? walkSpriteSheetUrl : slot === "jump" ? jumpSpriteSheetUrl : slot === "attack" ? attackSpriteSheetUrl : idleSpriteSheetUrl)!}
                        alt={`${getSheetLabel(slot)} sprite sheet`}
                      />
                    </div>
                  )}
                  <button
                    className="btn btn-secondary"
                    onClick={() => regenerateSpriteSheet(slot)}
                    disabled={isGeneratingSpriteSheet || regeneratingSpriteSheet !== null || isRemovingBg}
                    style={{ fontSize: "0.75rem", padding: "0.25rem 0.5rem", marginTop: "0.5rem", width: "100%" }}
                  >
                    {regeneratingSpriteSheet === slot ? "Regenerating..." : `Regen ${getSheetLabel(slot)}`}
                  </button>
                </div>
              ))}
            </div>
          )}

          {(isGeneratingSpriteSheet || regeneratingSpriteSheet) && (
            <div className="loading">
              <FalSpinner />
              <span className="loading-text">
                {isGeneratingSpriteSheet && spriteGenerationProgress?.currentLabel
                  ? `Regenerating sprite sheets: ${spriteGenerationProgress.completed}/${spriteGenerationProgress.total} complete, now on ${spriteGenerationProgress.currentLabel}`
                  : isGeneratingSpriteSheet
                  ? "Regenerating all sprite sheets..."
                  : `Regenerating ${regeneratingSpriteSheet} sprite sheet...`}
              </span>
            </div>
          )}

          <div className="button-group">
            <button className="btn btn-secondary" onClick={() => setCurrentStep(1)}>
              ← Back to Character
            </button>
            <button
              className="btn btn-secondary"
              onClick={generateSpriteSheet}
              disabled={isGeneratingSpriteSheet || isRemovingBg}
            >
              Regenerate All
            </button>
            <button
              className="btn btn-success"
              onClick={removeBackground}
              disabled={
                isRemovingBg ||
                isGeneratingSpriteSheet ||
                (gameMode === "isometric"
                  ? isoSprites.filter((sprite) => sprite.generated && sprite.url).length === 0
                  : !walkSpriteSheetUrl || !jumpSpriteSheetUrl || !attackSpriteSheetUrl)
              }
            >
              {isRemovingBg ? "Removing Backgrounds..." : "Remove Backgrounds →"}
            </button>
          </div>

          {isRemovingBg && (
            <div className="loading">
              <FalSpinner />
              <span className="loading-text">Removing backgrounds from all sheets...</span>
            </div>
          )}
        </div>
      )}

      {/* Step 3: Background Removed */}
      {currentStep === 3 && (
        <div className="step-container">
          <h2 className="step-title">
            <span className="step-number">3</span>
            Backgrounds Removed
          </h2>

          <p className="description-text">
            Backgrounds have been removed. Now let&apos;s extract the individual frames.
          </p>

          {gameMode === "isometric" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "1rem", marginBottom: "1rem" }}>
              {isoSprites.map((sprite) => (
                <div key={sprite.id}>
                  <h4 style={{ marginBottom: "0.5rem", color: "var(--text-secondary)", fontSize: "0.85rem" }}>
                    {sprite.label}{sprite.flipX ? " (flipped)" : ""}
                  </h4>
                  {sprite.bgRemovedUrl && (
                    <div className="image-preview" style={{ margin: 0 }}>
                      <img src={sprite.bgRemovedUrl} alt={`${sprite.label} with background removed`} style={sprite.flipX ? { transform: "scaleX(-1)" } : undefined} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div style={{ display: gameMode === "isometric" ? "none" : "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
            {(["walk", "jump", "attack", ...(gameMode === "isometric" ? [] : ["idle"])] as ("walk" | "jump" | "attack" | "idle")[]).map((slot) => {
              const url = slot === "walk" ? walkBgRemovedUrl : slot === "jump" ? jumpBgRemovedUrl : slot === "attack" ? attackBgRemovedUrl : idleBgRemovedUrl;
              return (
                <div key={slot}>
                  <h4 style={{ marginBottom: "0.5rem", color: "var(--text-secondary)", fontSize: "0.85rem" }}>{getSheetLabel(slot)}</h4>
                  {url && (
                    <div className="image-preview" style={{ margin: 0 }}>
                      <img src={url} alt={`${getSheetLabel(slot)} sprite sheet with background removed`} />
                    </div>
                  )}
                </div>
              );
            })}
            {gameMode === "isometric" && ([
              { label: "Attack Down", url: isoAttackDownBgUrl },
              { label: "Attack Up", url: isoAttackUpBgUrl },
              { label: "Attack Side", url: isoAttackSideBgUrl },
              { label: "Idle", url: isoIdleBgUrl },
            ]).map(({ label, url }) => (
              <div key={label}>
                <h4 style={{ marginBottom: "0.5rem", color: "var(--text-secondary)", fontSize: "0.85rem" }}>{label}</h4>
                {url && (
                  <div className="image-preview" style={{ margin: 0 }}>
                    <img src={url} alt={`${label} with background removed`} />
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="button-group">
            <button className="btn btn-secondary" onClick={() => setCurrentStep(2)}>
              ← Back
            </button>
            <button className="btn btn-success" onClick={proceedToFrameExtraction}>
              Extract Frames →
            </button>
          </div>
        </div>
      )}

      {/* Step 4: Frame Extraction */}
      {currentStep === 4 && (
        <div className="step-container">
          <h2 className="step-title">
            <span className="step-number">4</span>
            Extract Frames
          </h2>

          <p className="description-text">
            Drag the dividers to adjust frame boundaries. Purple = columns, pink = rows.
          </p>

          {gameMode === "isometric" && (
            <>
              <p className="description-text">
                Isometric sheets use the standard 2x2 frame grid and are extracted automatically.
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "1rem", marginBottom: "1rem" }}>
                {isoSprites.map((sprite) => (
                  <div key={sprite.id}>
                    <h4 style={{ marginBottom: "0.5rem", color: "var(--text-secondary)", fontSize: "0.85rem" }}>
                      {sprite.label}{sprite.flipX ? " (flipped)" : ""}
                    </h4>
                    <div className="frames-preview" style={{ margin: 0, justifyContent: "flex-start" }}>
                      {sprite.frames.map((frame, index) => (
                        <div key={index} className="frame-thumb">
                          <img src={frame.dataUrl} alt={`${sprite.label} frame ${index + 1}`} style={sprite.flipX ? { transform: "scaleX(-1)" } : undefined} />
                          <span className="frame-label">{index + 1}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="button-group">
                <button className="btn btn-secondary" onClick={() => setCurrentStep(3)}>
                  ← Back
                </button>
                <button className="btn btn-success" onClick={proceedToSandbox}>
                  Try in Sandbox →
                </button>
              </div>
            </>
          )}

          {/* Tab buttons */}
          <div style={{ display: gameMode === "isometric" ? "none" : "flex", gap: "0.5rem", marginBottom: "1rem" }}>
            {(["walk", "jump", "attack", ...(gameMode === "isometric" ? [] : ["idle"])] as ("walk" | "jump" | "attack" | "idle")[]).map((slot) => (
              <button
                key={slot}
                className={`btn ${activeSheet === slot ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setActiveSheet(slot)}
              >
                {getSheetLabel(slot)}
              </button>
            ))}
          </div>

          {/* Walk frame extraction */}
          {gameMode !== "isometric" && activeSheet === "walk" && (
            <>
              <div className="frame-controls">
                <label htmlFor="walkGridCols">Columns:</label>
                <input
                  id="walkGridCols"
                  type="number"
                  className="frame-count-input"
                  min={1}
                  max={8}
                  value={walkGridCols}
                  onChange={(e) => setWalkGridCols(Math.max(1, Math.min(8, parseInt(e.target.value) || 3)))}
                />
                <label htmlFor="walkGridRows" style={{ marginLeft: "1rem" }}>Rows:</label>
                <input
                  id="walkGridRows"
                  type="number"
                  className="frame-count-input"
                  min={1}
                  max={8}
                  value={walkGridRows}
                  onChange={(e) => setWalkGridRows(Math.max(1, Math.min(8, parseInt(e.target.value) || 2)))}
                />
                <span style={{ marginLeft: "1rem", color: "var(--text-tertiary)", fontSize: "0.875rem" }}>
                  ({walkGridCols * walkGridRows} frames)
                </span>
              </div>

              {walkBgRemovedUrl && (
                <div className="frame-extractor" ref={containerRef}>
                  <div className="sprite-sheet-container">
                    <img
                      ref={walkSpriteSheetRef}
                      src={walkBgRemovedUrl}
                      alt="Walk sprite sheet"
                      onLoad={(e) => {
                        const img = e.target as HTMLImageElement;
                        setWalkSpriteSheetDimensions({ width: img.naturalWidth, height: img.naturalHeight });
                      }}
                    />
                    <div className="divider-overlay">
                      {walkVerticalDividers.map((pos, index) => (
                        <div
                          key={`wv-${index}`}
                          className="divider-line divider-vertical"
                          style={{ left: `${pos}%` }}
                          onMouseDown={(e) => handleWalkVerticalDividerDrag(index, e)}
                        />
                      ))}
                      {walkHorizontalDividers.map((pos, index) => (
                        <div
                          key={`wh-${index}`}
                          className="divider-line divider-horizontal"
                          style={{ top: `${pos}%` }}
                          onMouseDown={(e) => handleWalkHorizontalDividerDrag(index, e)}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {walkExtractedFrames.length > 0 && (
                <div className="frames-preview">
                  {walkExtractedFrames.map((frame, index) => (
                    <div key={index} className="frame-thumb">
                      <img src={frame.dataUrl} alt={`Walk frame ${index + 1}`} />
                      <div className="frame-label">{getSheetLabel("walk")} {index + 1}</div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {/* Jump frame extraction */}
          {gameMode !== "isometric" && activeSheet === "jump" && (
            <>
              <div className="frame-controls">
                <label htmlFor="jumpGridCols">Columns:</label>
                <input
                  id="jumpGridCols"
                  type="number"
                  className="frame-count-input"
                  min={1}
                  max={8}
                  value={jumpGridCols}
                  onChange={(e) => setJumpGridCols(Math.max(1, Math.min(8, parseInt(e.target.value) || 2)))}
                />
                <label htmlFor="jumpGridRows" style={{ marginLeft: "1rem" }}>Rows:</label>
                <input
                  id="jumpGridRows"
                  type="number"
                  className="frame-count-input"
                  min={1}
                  max={8}
                  value={jumpGridRows}
                  onChange={(e) => setJumpGridRows(Math.max(1, Math.min(8, parseInt(e.target.value) || 2)))}
                />
                <span style={{ marginLeft: "1rem", color: "var(--text-tertiary)", fontSize: "0.875rem" }}>
                  ({jumpGridCols * jumpGridRows} frames)
                </span>
              </div>

              {jumpBgRemovedUrl && (
                <div className="frame-extractor">
                  <div className="sprite-sheet-container">
                    <img
                      ref={jumpSpriteSheetRef}
                      src={jumpBgRemovedUrl}
                      alt="Jump sprite sheet"
                      onLoad={(e) => {
                        const img = e.target as HTMLImageElement;
                        setJumpSpriteSheetDimensions({ width: img.naturalWidth, height: img.naturalHeight });
                      }}
                    />
                    <div className="divider-overlay">
                      {jumpVerticalDividers.map((pos, index) => (
                        <div
                          key={`jv-${index}`}
                          className="divider-line divider-vertical"
                          style={{ left: `${pos}%` }}
                          onMouseDown={(e) => handleJumpVerticalDividerDrag(index, e)}
                        />
                      ))}
                      {jumpHorizontalDividers.map((pos, index) => (
                        <div
                          key={`jh-${index}`}
                          className="divider-line divider-horizontal"
                          style={{ top: `${pos}%` }}
                          onMouseDown={(e) => handleJumpHorizontalDividerDrag(index, e)}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {jumpExtractedFrames.length > 0 && (
                <div className="frames-preview">
                  {jumpExtractedFrames.map((frame, index) => (
                    <div key={index} className="frame-thumb">
                      <img src={frame.dataUrl} alt={`Jump frame ${index + 1}`} />
                      <div className="frame-label">{getSheetLabel("jump")} {index + 1}</div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {/* Attack frame extraction */}
          {gameMode !== "isometric" && activeSheet === "attack" && (
            <>
              <div className="frame-controls">
                <label htmlFor="attackGridCols">Columns:</label>
                <input
                  id="attackGridCols"
                  type="number"
                  className="frame-count-input"
                  min={1}
                  max={8}
                  value={attackGridCols}
                  onChange={(e) => setAttackGridCols(Math.max(1, Math.min(8, parseInt(e.target.value) || 2)))}
                />
                <label htmlFor="attackGridRows" style={{ marginLeft: "1rem" }}>Rows:</label>
                <input
                  id="attackGridRows"
                  type="number"
                  className="frame-count-input"
                  min={1}
                  max={8}
                  value={attackGridRows}
                  onChange={(e) => setAttackGridRows(Math.max(1, Math.min(8, parseInt(e.target.value) || 2)))}
                />
                <span style={{ marginLeft: "1rem", color: "var(--text-tertiary)", fontSize: "0.875rem" }}>
                  ({attackGridCols * attackGridRows} frames)
                </span>
              </div>

              {attackBgRemovedUrl && (
                <div className="frame-extractor">
                  <div className="sprite-sheet-container">
                    <img
                      ref={attackSpriteSheetRef}
                      src={attackBgRemovedUrl}
                      alt="Attack sprite sheet"
                      onLoad={(e) => {
                        const img = e.target as HTMLImageElement;
                        setAttackSpriteSheetDimensions({ width: img.naturalWidth, height: img.naturalHeight });
                      }}
                    />
                    <div className="divider-overlay">
                      {attackVerticalDividers.map((pos, index) => (
                        <div
                          key={`av-${index}`}
                          className="divider-line divider-vertical"
                          style={{ left: `${pos}%` }}
                          onMouseDown={(e) => handleAttackVerticalDividerDrag(index, e)}
                        />
                      ))}
                      {attackHorizontalDividers.map((pos, index) => (
                        <div
                          key={`ah-${index}`}
                          className="divider-line divider-horizontal"
                          style={{ top: `${pos}%` }}
                          onMouseDown={(e) => handleAttackHorizontalDividerDrag(index, e)}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {attackExtractedFrames.length > 0 && (
                <div className="frames-preview">
                  {attackExtractedFrames.map((frame, index) => (
                    <div key={index} className="frame-thumb">
                      <img src={frame.dataUrl} alt={`Attack frame ${index + 1}`} />
                      <div className="frame-label">{getSheetLabel("attack")} {index + 1}</div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {/* Idle frame extraction */}
          {gameMode !== "isometric" && activeSheet === "idle" && (
            <>
              <div className="frame-controls">
                <label htmlFor="idleGridCols">Columns:</label>
                <input
                  id="idleGridCols"
                  type="number"
                  className="frame-count-input"
                  min={1}
                  max={8}
                  value={idleGridCols}
                  onChange={(e) => setIdleGridCols(Math.max(1, Math.min(8, parseInt(e.target.value) || 2)))}
                />
                <label htmlFor="idleGridRows" style={{ marginLeft: "1rem" }}>Rows:</label>
                <input
                  id="idleGridRows"
                  type="number"
                  className="frame-count-input"
                  min={1}
                  max={8}
                  value={idleGridRows}
                  onChange={(e) => setIdleGridRows(Math.max(1, Math.min(8, parseInt(e.target.value) || 2)))}
                />
                <span style={{ marginLeft: "1rem", color: "var(--text-tertiary)", fontSize: "0.875rem" }}>
                  ({idleGridCols * idleGridRows} frames)
                </span>
              </div>

              {idleBgRemovedUrl && (
                <div className="frame-extractor">
                  <div className="sprite-sheet-container">
                    <img
                      ref={idleSpriteSheetRef}
                      src={idleBgRemovedUrl}
                      alt="Idle sprite sheet"
                      onLoad={(e) => {
                        const img = e.target as HTMLImageElement;
                        setIdleSpriteSheetDimensions({ width: img.naturalWidth, height: img.naturalHeight });
                      }}
                    />
                    <div className="divider-overlay">
                      {idleVerticalDividers.map((pos, index) => (
                        <div
                          key={`iv-${index}`}
                          className="divider-line divider-vertical"
                          style={{ left: `${pos}%` }}
                          onMouseDown={(e) => handleIdleVerticalDividerDrag(index, e)}
                        />
                      ))}
                      {idleHorizontalDividers.map((pos, index) => (
                        <div
                          key={`ih-${index}`}
                          className="divider-line divider-horizontal"
                          style={{ top: `${pos}%` }}
                          onMouseDown={(e) => handleIdleHorizontalDividerDrag(index, e)}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {idleExtractedFrames.length > 0 && (
                <div className="frames-preview">
                  {idleExtractedFrames.map((frame, index) => (
                    <div key={index} className="frame-thumb">
                      <img src={frame.dataUrl} alt={`Idle frame ${index + 1}`} />
                      <div className="frame-label">{getSheetLabel("idle")} {index + 1}</div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          <div className="button-group">
            <button className="btn btn-secondary" onClick={() => setCurrentStep(3)}>
              ← Back
            </button>
            <button
              className="btn btn-success"
              onClick={proceedToSandbox}
              disabled={walkExtractedFrames.length === 0 || jumpExtractedFrames.length === 0 || attackExtractedFrames.length === 0 || idleExtractedFrames.length === 0}
            >
              Try in Sandbox →
            </button>
          </div>
        </div>
      )}

      {/* Step 5: Animation Preview & Export */}
      {currentStep === 5 && (
        <div className="step-container">
          <h2 className="step-title">
            <span className="step-number">5</span>
            Preview & Export
          </h2>

          <p className="description-text">
            {gameMode === "isometric"
              ? "Walk animation preview. Test all directions in the sandbox!"
              : "Walk animation preview. Test both walk and jump in the sandbox!"}
          </p>

          <div className="animation-preview">
            <div className="animation-canvas-container">
              <canvas ref={canvasRef} className="animation-canvas" />
              <div className="direction-indicator">
                {direction === "right" ? "→ Walking Right" : "← Walking Left"}
              </div>
            </div>

            <div className="keyboard-hint">
              Hold <kbd>D</kbd> or <kbd>→</kbd> to walk right | Hold <kbd>A</kbd> or <kbd>←</kbd> to walk left | <kbd>Space</kbd> to stop
            </div>

            <div className="animation-controls">
              <button
                className={`btn ${isPlaying ? "btn-secondary" : "btn-primary"}`}
                onClick={() => setIsPlaying(!isPlaying)}
              >
                {isPlaying ? "Stop" : "Play"}
              </button>

              <div className="fps-control">
                <label>FPS: {fps}</label>
                <input
                  type="range"
                  className="fps-slider"
                  min={1}
                  max={24}
                  value={fps}
                  onChange={(e) => setFps(parseInt(e.target.value))}
                />
              </div>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "1rem", margin: "1rem 0" }}>
            {(["walk", "jump", "attack", ...(gameMode === "isometric" ? [] : ["idle"])] as ("walk" | "jump" | "attack" | "idle")[]).map((slot) => {
              const frames = slot === "walk" ? walkExtractedFrames : slot === "jump" ? jumpExtractedFrames : slot === "attack" ? attackExtractedFrames : idleExtractedFrames;
              return (
                <div key={slot}>
                  <h4 style={{ marginBottom: "0.5rem", color: "var(--text-secondary)", fontSize: "0.85rem" }}>{getSheetLabel(slot)} Frames</h4>
                  <div className="frames-preview" style={{ margin: 0, justifyContent: "flex-start" }}>
                    {frames.map((frame, index) => (
                      <div
                        key={index}
                        className={`frame-thumb ${slot === "walk" && currentFrameIndex === index ? "active" : ""}`}
                        onClick={slot === "walk" ? () => setCurrentFrameIndex(index) : undefined}
                      >
                        <img src={frame.dataUrl} alt={`${getSheetLabel(slot)} ${index + 1}`} />
                        <div className="frame-label">{index + 1}</div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
            {gameMode === "isometric" && ([
              { label: "Atk Down", frames: isoAttackDownFrames },
              { label: "Atk Up", frames: isoAttackUpFrames },
              { label: "Atk Side", frames: isoAttackSideFrames },
              { label: "Idle", frames: isoIdleFrames },
            ]).map(({ label, frames }) => (
              <div key={label}>
                <h4 style={{ marginBottom: "0.5rem", color: "var(--text-secondary)", fontSize: "0.85rem" }}>{label} Frames</h4>
                <div className="frames-preview" style={{ margin: 0, justifyContent: "flex-start" }}>
                  {frames.map((frame, index) => (
                    <div key={index} className="frame-thumb">
                      <img src={frame.dataUrl} alt={`${label} ${index + 1}`} />
                      <div className="frame-label">{index + 1}</div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="export-section">
            <h3 style={{ marginBottom: "0.75rem" }}>Export</h3>
            <div className="export-options">
              {gameMode === "isometric" && isoSprites.map((sprite) => (
                <button key={sprite.id} className="btn btn-primary" onClick={() => exportIsoSpriteSheet(sprite)} disabled={!sprite.url && !sprite.bgRemovedUrl}>
                  {sprite.label} Sheet
                </button>
              ))}
              <button className="btn btn-primary" onClick={exportWalkSpriteSheet}>
                {getSheetLabel("walk")} Sheet
              </button>
              <button className="btn btn-primary" onClick={exportJumpSpriteSheet}>
                {getSheetLabel("jump")} Sheet
              </button>
              <button className="btn btn-primary" onClick={exportAttackSpriteSheet}>
                {getSheetLabel("attack")} Sheet
              </button>
              {gameMode !== "isometric" && (
                <button className="btn btn-primary" onClick={exportIdleSpriteSheet}>
                  {getSheetLabel("idle")} Sheet
                </button>
              )}
              <button className="btn btn-secondary" onClick={exportAllFrames}>
                All Frames
              </button>
            </div>
          </div>

          <div className="button-group" style={{ marginTop: "1.5rem" }}>
            <button className="btn btn-secondary" onClick={() => setCurrentStep(4)}>
              ← Back to Frame Extraction
            </button>
            <button
              className="btn btn-success"
              onClick={() => {
                setCompletedSteps((prev) => new Set([...Array.from(prev), 5]));
                setCurrentStep(6);
              }}
            >
              Try in Sandbox →
            </button>
          </div>
        </div>
      )}

      {/* Step 6: Sandbox */}
      {currentStep === 6 && (
        <div className="step-container">
          <h2 className="step-title">
            <span className="step-number">5</span>
            Sandbox
          </h2>

          <p className="description-text">
            {gameMode === "isometric"
              ? "Explore the world with your character! Use WASD or arrow keys to move in all directions."
              : "Walk, jump, and attack with your character! Use the keyboard to control movement."}
          </p>

          {/* Side-scroller background controls */}
          {gameMode === "side-scroller" && (
            <>
              {/* Background mode tabs */}
              <div style={{ display: "flex", gap: "0.5rem", marginBottom: "1rem" }}>
                <button
                  className={`btn ${backgroundMode === "default" ? "btn-primary" : "btn-secondary"}`}
                  onClick={() => setBackgroundMode("default")}
                >
                  Default Background
                </button>
                <button
                  className={`btn ${backgroundMode === "custom" ? "btn-primary" : "btn-secondary"}`}
                  onClick={() => setBackgroundMode("custom")}
                >
                  Custom Background
                </button>
              </div>

              {/* Custom background generation UI */}
              {backgroundMode === "custom" && (
                <div style={{ marginBottom: "1rem", padding: "1rem", background: "var(--bg-secondary)", borderRadius: "8px" }}>
                  {!customBackgroundLayers.layer1Url ? (
                    <>
                      <p style={{ marginBottom: "0.75rem", color: "var(--text-secondary)", fontSize: "0.9rem" }}>
                        Generate a custom parallax background that matches your character&apos;s world.
                      </p>
                      <button
                        className="btn btn-success"
                        onClick={generateBackground}
                        disabled={isGeneratingBackground}
                      >
                        {isGeneratingBackground ? "Generating Background..." : "Generate Custom Background"}
                      </button>
                      {isGeneratingBackground && (
                        <div className="loading" style={{ marginTop: "1rem" }}>
                          <FalSpinner />
                          <span className="loading-text">Creating 3-layer parallax background (this may take a moment)...</span>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <p style={{ marginBottom: "0.75rem", color: "var(--text-secondary)", fontSize: "0.9rem" }}>
                        Custom background generated! Click on a layer to regenerate just that one.
                      </p>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "0.5rem", marginBottom: "0.75rem" }}>
                        <div>
                          <div style={{ fontSize: "0.75rem", color: "var(--text-tertiary)", marginBottom: "0.25rem" }}>Layer 1 (Sky)</div>
                          <img src={customBackgroundLayers.layer1Url} alt="Background layer" style={{ width: "100%", borderRadius: "4px", opacity: regeneratingLayer === 1 ? 0.5 : 1 }} />
                          <button
                            className="btn btn-secondary"
                            onClick={() => regenerateBackgroundLayer(1)}
                            disabled={isGeneratingBackground || regeneratingLayer !== null}
                            style={{ fontSize: "0.75rem", padding: "0.25rem 0.5rem", marginTop: "0.25rem", width: "100%" }}
                          >
                            {regeneratingLayer === 1 ? "..." : "Regen"}
                          </button>
                        </div>
                        <div>
                          <div style={{ fontSize: "0.75rem", color: "var(--text-tertiary)", marginBottom: "0.25rem" }}>Layer 2 (Mid)</div>
                          <img src={customBackgroundLayers.layer2Url!} alt="Midground layer" style={{ width: "100%", borderRadius: "4px", background: "#333", opacity: regeneratingLayer === 2 ? 0.5 : 1 }} />
                          <button
                            className="btn btn-secondary"
                            onClick={() => regenerateBackgroundLayer(2)}
                            disabled={isGeneratingBackground || regeneratingLayer !== null}
                            style={{ fontSize: "0.75rem", padding: "0.25rem 0.5rem", marginTop: "0.25rem", width: "100%" }}
                          >
                            {regeneratingLayer === 2 ? "..." : "Regen"}
                          </button>
                        </div>
                        <div>
                          <div style={{ fontSize: "0.75rem", color: "var(--text-tertiary)", marginBottom: "0.25rem" }}>Layer 3 (Front)</div>
                          <img src={customBackgroundLayers.layer3Url!} alt="Foreground layer" style={{ width: "100%", borderRadius: "4px", background: "#333", opacity: regeneratingLayer === 3 ? 0.5 : 1 }} />
                          <button
                            className="btn btn-secondary"
                            onClick={() => regenerateBackgroundLayer(3)}
                            disabled={isGeneratingBackground || regeneratingLayer !== null}
                            style={{ fontSize: "0.75rem", padding: "0.25rem 0.5rem", marginTop: "0.25rem", width: "100%" }}
                          >
                            {regeneratingLayer === 3 ? "..." : "Regen"}
                          </button>
                        </div>
                      </div>
                      <button
                        className="btn btn-secondary"
                        onClick={generateBackground}
                        disabled={isGeneratingBackground || regeneratingLayer !== null}
                        style={{ fontSize: "0.85rem" }}
                      >
                        {isGeneratingBackground ? "Regenerating All..." : "Regenerate All Layers"}
                      </button>
                    </>
                  )}
                </div>
              )}
            </>
          )}

          {/* Isometric map controls */}
          {gameMode === "isometric" && (
            <div style={{ marginBottom: "1rem", padding: "1rem", background: "var(--bg-secondary)", borderRadius: "8px" }}>
              {!isometricMapUrl ? (
                <>
                  <p style={{ marginBottom: "0.75rem", color: "var(--text-secondary)", fontSize: "0.9rem" }}>
                    Generate an isometric world map for your character to explore.
                  </p>
                  <button
                    className="btn btn-success"
                    onClick={generateIsometricMap}
                    disabled={isGeneratingBackground}
                  >
                    {isGeneratingBackground ? "Generating Map..." : "Generate Isometric Map"}
                  </button>
                  {isGeneratingBackground && (
                    <div className="loading" style={{ marginTop: "1rem" }}>
                      <FalSpinner />
                      <span className="loading-text">Creating isometric world map...</span>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <p style={{ marginBottom: "0.75rem", color: "var(--text-secondary)", fontSize: "0.9rem" }}>
                    Isometric map generated! Your character can explore the world below.
                  </p>
                  <div style={{ marginBottom: "0.75rem" }}>
                    <img src={isometricMapUrl} alt="Isometric map" style={{ width: "100%", maxWidth: "400px", borderRadius: "4px", opacity: isGeneratingBackground ? 0.5 : 1 }} />
                  </div>
                  <button
                    className="btn btn-secondary"
                    onClick={generateIsometricMap}
                    disabled={isGeneratingBackground}
                    style={{ fontSize: "0.85rem" }}
                  >
                    {isGeneratingBackground ? "Regenerating..." : "Regenerate Map"}
                  </button>
                </>
              )}
            </div>
          )}

          <div className="sandbox-container">
            <Suspense fallback={
              <div className="loading">
                <FalSpinner />
                <span className="loading-text">Loading sandbox...</span>
              </div>
            }>
              {gameMode === "isometric" ? (
                <IsometricSandbox
                  sprites={isoSprites
                    .filter((sprite) => sprite.frames.length > 0)
                    .map((sprite) => ({
                      id: sprite.id,
                      action: sprite.action,
                      direction: sprite.direction,
                      sourceDirection: sprite.sourceId ? isoSprites.find((candidate) => candidate.id === sprite.sourceId)?.direction : undefined,
                      flipX: sprite.flipX,
                      frames: sprite.frames,
                    }))}
                  movementMode={isoMovementMode}
                  walkDownFrames={walkExtractedFrames}
                  walkUpFrames={jumpExtractedFrames}
                  walkLeftFrames={attackExtractedFrames}
                  walkRightFrames={idleExtractedFrames}
                  attackDownFrames={isoAttackDownFrames}
                  attackUpFrames={isoAttackUpFrames}
                  attackSideFrames={isoAttackSideFrames}
                  idleFrames={isoIdleFrames}
                  fps={fps}
                  mapUrl={isometricMapUrl}
                  spriteScales={isometricScales}
                  mapScale={isometricMapScale}
                />
              ) : (
                <PixiSandbox
                  walkFrames={walkExtractedFrames}
                  jumpFrames={jumpExtractedFrames}
                  attackFrames={attackExtractedFrames}
                  idleFrames={idleExtractedFrames}
                  fps={fps}
                  customBackgroundLayers={backgroundMode === "custom" ? customBackgroundLayers : undefined}
                  spriteScales={sideScrollerScales}
                  customBgLayerOffsets={customBgLayerOffsets}
                />
              )}
            </Suspense>
          </div>

          <div className="keyboard-hint" style={{ marginTop: "1rem" }}>
            {gameMode === "isometric" ? (
              <>
                <kbd>WASD</kbd>/<kbd>arrows</kbd> move{isoMovementMode === "8-way" ? " in 8 directions" : ""} | <kbd>Space</kbd>/<kbd>K</kbd> jump | <kbd>J</kbd> attack
              </>
            ) : (
              <>
                <kbd>A</kbd>/<kbd>←</kbd> walk left | <kbd>D</kbd>/<kbd>→</kbd> walk right | <kbd>W</kbd>/<kbd>↑</kbd> jump | <kbd>J</kbd> attack
              </>
            )}
          </div>

          <div className="animation-controls" style={{ marginTop: "1rem" }}>
            <div className="fps-control">
              <label>Animation Speed (FPS): {fps}</label>
              <input
                type="range"
                className="fps-slider"
                min={4}
                max={16}
                value={fps}
                onChange={(e) => setFps(parseInt(e.target.value))}
              />
            </div>
          </div>

          {/* Custom Background Layer Offsets (side-scroller only, when layers exist) */}
          {gameMode === "side-scroller" && backgroundMode === "custom" && customBackgroundLayers.layer1Url && (
            <div style={{
              marginTop: "1.5rem",
              padding: "1rem 1.25rem",
              background: "var(--bg-secondary)",
              border: "1px solid var(--border-color)",
              borderRadius: "8px",
            }}>
              <div style={{
                fontSize: "0.8rem",
                color: "var(--text-tertiary)",
                textTransform: "uppercase",
                letterSpacing: "0.05em",
                marginBottom: "0.75rem",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}>
                <span>Layer Positions</span>
                <button
                  onClick={() => setCustomBgLayerOffsets([0, 0, 0])}
                  style={{
                    background: "transparent",
                    border: "1px solid var(--border-color)",
                    color: "var(--text-secondary)",
                    fontSize: "0.7rem",
                    padding: "0.2rem 0.5rem",
                    borderRadius: "4px",
                    cursor: "pointer",
                    textTransform: "none",
                    letterSpacing: 0,
                  }}
                >
                  Reset
                </button>
              </div>
              <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: "0.75rem 1.25rem",
              }}>
                {([
                  ["Layer 1 (Sky)", 0],
                  ["Layer 2 (Mid)", 1],
                  ["Layer 3 (Front)", 2],
                ] as const).map(([label, idx]) => {
                  const value = customBgLayerOffsets[idx];
                  return (
                    <div key={idx} style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                      <div style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "baseline",
                        fontSize: "0.8rem",
                      }}>
                        <span style={{ color: "var(--text-secondary)" }}>{label}</span>
                        <span style={{ color: "var(--text-tertiary)", fontFamily: "monospace", fontSize: "0.75rem" }}>
                          {value > 0 ? `+${value}` : value} px
                        </span>
                      </div>
                      <input
                        type="range"
                        className="fps-slider"
                        style={{ width: "100%", accentColor: "var(--fal-purple-light)" }}
                        min={-200}
                        max={200}
                        step={1}
                        value={value}
                        onChange={(e) => {
                          const next = parseInt(e.target.value);
                          setCustomBgLayerOffsets((prev) => {
                            const copy = [...prev] as [number, number, number];
                            copy[idx] = next;
                            return copy;
                          });
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Sprite Size controls */}
          <div style={{
            marginTop: "1.5rem",
            padding: "1rem 1.25rem",
            background: "var(--bg-secondary)",
            border: "1px solid var(--border-color)",
            borderRadius: "8px",
          }}>
            <div style={{
              fontSize: "0.8rem",
              color: "var(--text-tertiary)",
              textTransform: "uppercase",
              letterSpacing: "0.05em",
              marginBottom: "0.75rem",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}>
              <span>Sprite Sizes</span>
              <button
                onClick={() => {
                  if (gameMode === "isometric") {
                    setIsometricScales(DEFAULT_ISOMETRIC_SCALES);
                    setIsometricMapScale(1);
                  } else {
                    setSideScrollerScales(DEFAULT_SIDE_SCROLLER_SCALES);
                  }
                }}
                style={{
                  background: "transparent",
                  border: "1px solid var(--border-color)",
                  color: "var(--text-secondary)",
                  fontSize: "0.7rem",
                  padding: "0.2rem 0.5rem",
                  borderRadius: "4px",
                  cursor: "pointer",
                  textTransform: "none",
                  letterSpacing: 0,
                }}
              >
                Reset
              </button>
            </div>
            {gameMode === "isometric" && (
              <div style={{
                marginBottom: "1rem",
                paddingBottom: "1rem",
                borderBottom: "1px solid var(--border-color)",
                display: "flex",
                flexDirection: "column",
                gap: "0.25rem",
              }}>
                <div style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "baseline",
                  fontSize: "0.8rem",
                }}>
                  <span style={{ color: "var(--text-secondary)" }}>Map Size</span>
                  <span style={{ color: "var(--text-tertiary)", fontFamily: "monospace", fontSize: "0.75rem" }}>
                    {isometricMapScale.toFixed(2)}×
                  </span>
                </div>
                <input
                  type="range"
                  className="fps-slider"
                  style={{ width: "100%", accentColor: "var(--fal-purple-light)" }}
                  min={0.5}
                  max={3}
                  step={0.05}
                  value={isometricMapScale}
                  onChange={(e) => setIsometricMapScale(parseFloat(e.target.value))}
                />
              </div>
            )}

            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: "0.75rem 1.25rem",
            }}>
              {(gameMode === "side-scroller"
                ? ([
                    ["Walk", "walk"],
                    ["Jump", "jump"],
                    ["Attack", "attack"],
                    ["Idle", "idle"],
                  ] as const)
                : ([
                    ["Walk Down", "walkDown"],
                    ["Walk Up", "walkUp"],
                    ["Walk Side", "walkSide"],
                    ["Attack Down", "attackDown"],
                    ["Attack Up", "attackUp"],
                    ["Attack Side", "attackSide"],
                    ["Idle", "idle"],
                  ] as const)
              ).map(([label, key]) => {
                const value = gameMode === "side-scroller"
                  ? sideScrollerScales[key as keyof typeof sideScrollerScales]
                  : isometricScales[key as keyof typeof isometricScales];
                return (
                  <div key={key} style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                    <div style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "baseline",
                      fontSize: "0.8rem",
                    }}>
                      <span style={{ color: "var(--text-secondary)" }}>{label}</span>
                      <span style={{ color: "var(--text-tertiary)", fontFamily: "monospace", fontSize: "0.75rem" }}>
                        {value.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      className="fps-slider"
                      style={{ width: "100%", accentColor: "var(--fal-purple-light)" }}
                      min={0.5}
                      max={2.5}
                      step={0.05}
                      value={value}
                      onChange={(e) => {
                        const next = parseFloat(e.target.value);
                        if (gameMode === "side-scroller") {
                          setSideScrollerScales((prev) => ({ ...prev, [key]: next }));
                        } else {
                          setIsometricScales((prev) => ({ ...prev, [key]: next }));
                        }
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="export-section" style={{ marginTop: "1.5rem" }}>
            <h3 style={{ marginBottom: "0.75rem" }}>Export</h3>
            <div className="export-options">
              {gameMode === "isometric" && isoSprites.map((sprite) => (
                <button key={sprite.id} className="btn btn-primary" onClick={() => exportIsoSpriteSheet(sprite)} disabled={!sprite.url && !sprite.bgRemovedUrl}>
                  {sprite.label} Sheet
                </button>
              ))}
              <button className="btn btn-primary" onClick={exportWalkSpriteSheet}>
                {getSheetLabel("walk")} Sheet
              </button>
              <button className="btn btn-primary" onClick={exportJumpSpriteSheet}>
                {getSheetLabel("jump")} Sheet
              </button>
              <button className="btn btn-primary" onClick={exportAttackSpriteSheet}>
                {getSheetLabel("attack")} Sheet
              </button>
              {gameMode === "isometric" ? (
                <>
                  <button className="btn btn-primary" onClick={exportIdleSpriteSheet}>
                    {getSheetLabel("idle")} Sheet
                  </button>
                  <button className="btn btn-primary" onClick={exportIsoAttackDownSpriteSheet}>
                    Attack Down Sheet
                  </button>
                  <button className="btn btn-primary" onClick={exportIsoAttackUpSpriteSheet}>
                    Attack Up Sheet
                  </button>
                  <button className="btn btn-primary" onClick={exportIsoAttackSideSpriteSheet}>
                    Attack Side Sheet
                  </button>
                  <button className="btn btn-primary" onClick={exportIsoIdleSpriteSheet}>
                    Idle Sheet
                  </button>
                </>
              ) : (
                <button className="btn btn-primary" onClick={exportIdleSpriteSheet}>
                  {getSheetLabel("idle")} Sheet
                </button>
              )}
              <button className="btn btn-secondary" onClick={exportAllFrames}>
                All Frames
              </button>
            </div>
          </div>

          <div className="button-group" style={{ marginTop: "1.5rem" }}>
            <button className="btn btn-secondary" onClick={() => setCurrentStep(4)}>
              ← Back to Frame Extraction
            </button>
            <button className="btn btn-secondary" onClick={() => {
              // Reset everything
              setCurrentStep(1);
              setCompletedSteps(new Set());
              setCharacterImageUrl(null);
              setCharacterSourceImageUrl(null);
              setWalkSpriteSheetUrl(null);
              setJumpSpriteSheetUrl(null);
              setAttackSpriteSheetUrl(null);
              setIdleSpriteSheetUrl(null);
              setWalkBgRemovedUrl(null);
              setJumpBgRemovedUrl(null);
              setAttackBgRemovedUrl(null);
              setIdleBgRemovedUrl(null);
              setWalkExtractedFrames([]);
              setJumpExtractedFrames([]);
              setAttackExtractedFrames([]);
              setIdleExtractedFrames([]);
              setCharacterPrompt("");
              setInputImageUrl("");
              setCharacterInputMode("text");
              setGameMode("side-scroller");
              setVisualStyleId("pixel-32");
              setSelectedVisualStyleIds(["pixel-32"]);
              setCustomVisualStyle("");
              setCharacterCandidates([]);
              setIsoMovementMode("4-way");
              setIsoIncludeJump(false);
              setIsoIncludeAttack(false);
              setIsoIncludeIdle(false);
              setPromptEnhancement("");
              setRegeneratePromptEnhancement("");
              setIsoSprites([]);
              setBackgroundMode("default");
              setCustomBackgroundLayers({ layer1Url: null, layer2Url: null, layer3Url: null });
              setIsometricMapUrl(null);
              setIsoIdleUrl(null);
              setIsoIdleBgUrl(null);
              setIsoIdleFrames([]);
              setIsoAttackDownUrl(null);
              setIsoAttackUpUrl(null);
              setIsoAttackSideUrl(null);
              setIsoAttackDownBgUrl(null);
              setIsoAttackUpBgUrl(null);
              setIsoAttackSideBgUrl(null);
              setIsoAttackDownFrames([]);
              setIsoAttackUpFrames([]);
              setIsoAttackSideFrames([]);
            }}>
              Start New Sprite
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
