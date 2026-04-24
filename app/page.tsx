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
type StageId = "character" | "sprites" | "bg-remove" | "frames" | "preview" | "sandbox";
type GameMode = "side-scroller" | "isometric";
type ImageModel = "nano-banana-pro" | "gpt-image-2";
type GptImageQuality = "low" | "medium" | "high";
type IsoMovementMode = "4-way" | "8-way";
type IsoAction = "walk" | "jump" | "attack" | "idle";
type IsoDirection = "N" | "NE" | "E" | "SE" | "S" | "SW" | "W" | "NW";
type StyleViewMode = "list" | "tiles";
type ThemeId = "phosphor" | "amber" | "cyan" | "graphite" | "noir" | "contrast";
type FontId = "geist" | "inter" | "ibm-plex" | "space-grotesk" | "outfit" | "work-sans" | "manrope" | "jetbrains" | "roboto-mono" | "system";
type BudgetSource = "manual" | "fal";
type PipelineLogLevel = "info" | "success" | "warn" | "error";
type PipelineStatus = "idle" | "running" | "complete" | "error";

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

interface FalBillingInfo {
  availableCredits: number | null;
  currency: string;
  source: string;
  note?: string;
}

interface PipelineLogEntry {
  id: string;
  time: string;
  level: PipelineLogLevel;
  message: string;
  detail?: string;
}

const THEME_OPTIONS: Array<{ id: ThemeId; label: string; defaultFont: FontId }> = [
  { id: "phosphor", label: "Phosphor", defaultFont: "geist" },
  { id: "amber", label: "Amber CRT", defaultFont: "ibm-plex" },
  { id: "cyan", label: "Cyan Lab", defaultFont: "space-grotesk" },
  { id: "graphite", label: "Graphite", defaultFont: "inter" },
  { id: "noir", label: "Warm Noir", defaultFont: "manrope" },
  { id: "contrast", label: "High Contrast", defaultFont: "jetbrains" },
];

const FONT_OPTIONS: Array<{ id: FontId; label: string }> = [
  { id: "geist", label: "Geist" },
  { id: "inter", label: "Inter" },
  { id: "ibm-plex", label: "IBM Plex Sans" },
  { id: "space-grotesk", label: "Space Grotesk" },
  { id: "outfit", label: "Outfit" },
  { id: "work-sans", label: "Work Sans" },
  { id: "manrope", label: "Manrope" },
  { id: "jetbrains", label: "JetBrains Mono" },
  { id: "roboto-mono", label: "Roboto Mono" },
  { id: "system", label: "System UI" },
];

const STAGE_FROM_STEP: Record<Step, StageId> = {
  1: "character",
  2: "sprites",
  3: "bg-remove",
  4: "frames",
  5: "preview",
  6: "sandbox",
};

const STEP_FROM_STAGE: Record<StageId, Step> = {
  character: 1,
  sprites: 2,
  "bg-remove": 3,
  frames: 4,
  preview: 5,
  sandbox: 6,
};

const isStageId = (value: string | null): value is StageId =>
  value === "character" ||
  value === "sprites" ||
  value === "bg-remove" ||
  value === "frames" ||
  value === "preview" ||
  value === "sandbox";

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
  const [stageId, setStageId] = useState<StageId>("character");
  const [activeCanvasTab, setActiveCanvasTab] = useState("editor");
  const [inspectorOpen, setInspectorOpen] = useState<Record<string, boolean>>({
    generation: true,
    style: true,
    sheet: true,
    rig: true,
    session: true,
  });
  const [tweaksOpen, setTweaksOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [cursorCoords, setCursorCoords] = useState({ x: 0, y: 0 });
  const [stageLoaded, setStageLoaded] = useState(false);
  const [completedSteps, setCompletedSteps] = useState<Set<number>>(new Set());
  const [themeId, setThemeId] = useState<ThemeId>("phosphor");
  const [fontId, setFontId] = useState<FontId>("geist");
  const [fontOverrideEnabled, setFontOverrideEnabled] = useState(false);

  // Game mode: side-scroller or isometric
  const [gameMode, setGameMode] = useState<GameMode>("side-scroller");

  // Image model: global selection applied to every generation call
  const [imageModel, setImageModel] = useState<ImageModel>("nano-banana-pro");
  // Quality tier for gpt-image-2 (ignored by nano-banana-pro)
  const [gptImageQuality, setGptImageQuality] = useState<GptImageQuality>("high");
  const [visualStyleId, setVisualStyleId] = useState<VisualStyleId>("pixel-32");
  const [selectedVisualStyleIds, setSelectedVisualStyleIds] = useState<VisualStyleId[]>(["pixel-32"]);
  const [customVisualStyle, setCustomVisualStyle] = useState("");
  const [styleSteeringPrompt, setStyleSteeringPrompt] = useState("");
  const [styleViewMode, setStyleViewMode] = useState<StyleViewMode>("list");
  const [isoMovementMode, setIsoMovementMode] = useState<IsoMovementMode>("4-way");
  const [isoIncludeJump, setIsoIncludeJump] = useState(false);
  const [isoIncludeAttack, setIsoIncludeAttack] = useState(false);
  const [isoIncludeIdle, setIsoIncludeIdle] = useState(false);
  const [promptEnhancement, setPromptEnhancement] = useState("");
  const [regeneratePromptEnhancement, setRegeneratePromptEnhancement] = useState("");
  const [costEstimate, setCostEstimate] = useState<CostEstimate | null>(null);
  const [manualBudget, setManualBudget] = useState(5);
  const [budgetSource, setBudgetSource] = useState<BudgetSource>("manual");
  const [falBillingInfo, setFalBillingInfo] = useState<FalBillingInfo | null>(null);
  const [budgetStatus, setBudgetStatus] = useState<string | null>(null);
  const [cacheInfo, setCacheInfo] = useState<CacheInfo | null>(null);
  const [cacheDirInput, setCacheDirInput] = useState("");
  const [isCachePanelOpen, setIsCachePanelOpen] = useState(false);
  const [cacheStatus, setCacheStatus] = useState<string | null>(null);
  const [generationSessionId, setGenerationSessionId] = useState("session-pending");
  const [stylePreview, setStylePreview] = useState<{ label: string; src: string } | null>(null);
  const [floatingPreview, setFloatingPreview] = useState<FloatingPreview | null>(null);
  const [attackPromptModifier, setAttackPromptModifier] = useState("");
  const [spriteGenerationProgress, setSpriteGenerationProgress] = useState<SpriteGenerationProgress | null>(null);
  const [regeneratingCharacterStyleId, setRegeneratingCharacterStyleId] = useState<VisualStyleId | null>(null);
  const [showCancelGenerationConfirm, setShowCancelGenerationConfirm] = useState(false);
  const [cancelledGenerationSummary, setCancelledGenerationSummary] = useState<CancelledGenerationSummary | null>(null);
  const [pipelineStatus, setPipelineStatus] = useState<PipelineStatus>("idle");
  const [pipelineCurrent, setPipelineCurrent] = useState("Ready");
  const [pipelineLogs, setPipelineLogs] = useState<PipelineLogEntry[]>([]);
  const [pipelineAdvanceTarget, setPipelineAdvanceTarget] = useState<StageId | null>(null);
  const [autoScrollPipelineLog, setAutoScrollPipelineLog] = useState(true);
  const [uploadDragActive, setUploadDragActive] = useState(false);
  const [selectedIsoSpriteId, setSelectedIsoSpriteId] = useState<string | null>(null);
  const [sheetPreviewModal, setSheetPreviewModal] = useState<{ label: string; src: string } | null>(null);
  const selectedVisualStyles = VISUAL_STYLES.filter((style) => selectedVisualStyleIds.includes(style.id));
  const visualStyleRequest = {
    visualStyleId,
    customVisualStyle: visualStyleId === "custom" ? customVisualStyle : "",
    styleSteering: styleSteeringPrompt,
  };
  const spriteGenerationCancelledRef = useRef(false);
  const spriteGenerationControllerRef = useRef<AbortController | null>(null);
  const pipelineLogRef = useRef<HTMLDivElement | null>(null);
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

  useEffect(() => {
    const savedStage = window.localStorage.getItem("ssgen.stage");
    if (isStageId(savedStage)) {
      setStageId(savedStage);
      setCurrentStep(STEP_FROM_STAGE[savedStage]);
    }
    setStageLoaded(true);
  }, []);

  useEffect(() => {
    if (!stageLoaded) return;
    const nextStage = STAGE_FROM_STEP[currentStep];
    setStageId(nextStage);
    window.localStorage.setItem("ssgen.stage", nextStage);
  }, [currentStep, stageLoaded]);

  useEffect(() => {
    setGenerationSessionId((current) => current === "session-pending" ? `session-${Date.now()}` : current);
  }, []);

  useEffect(() => {
    const savedStyleView = window.localStorage.getItem("ssgen.styleView");
    if (savedStyleView === "list" || savedStyleView === "tiles") setStyleViewMode(savedStyleView);

    const savedStyles = window.localStorage.getItem("ssgen.selectedStyles");
    if (savedStyles) {
      try {
        const parsed = JSON.parse(savedStyles);
        if (Array.isArray(parsed)) {
          const valid = parsed.filter((id): id is VisualStyleId => VISUAL_STYLES.some((style) => style.id === id));
          setSelectedVisualStyleIds(valid);
        }
      } catch {
        // Ignore malformed preference payloads.
      }
    }

    const savedBudget = Number(window.localStorage.getItem("ssgen.manualBudget"));
    if (Number.isFinite(savedBudget) && savedBudget > 0) setManualBudget(savedBudget);
    const savedBudgetSource = window.localStorage.getItem("ssgen.budgetSource");
    if (savedBudgetSource === "manual" || savedBudgetSource === "fal") setBudgetSource(savedBudgetSource);

    const savedTheme = window.localStorage.getItem("ssgen.theme");
    if (THEME_OPTIONS.some((theme) => theme.id === savedTheme)) setThemeId(savedTheme as ThemeId);
    const savedFont = window.localStorage.getItem("ssgen.font");
    if (FONT_OPTIONS.some((font) => font.id === savedFont)) setFontId(savedFont as FontId);
    setFontOverrideEnabled(window.localStorage.getItem("ssgen.fontOverride") === "true");
  }, []);

  useEffect(() => {
    window.localStorage.setItem("ssgen.styleView", styleViewMode);
  }, [styleViewMode]);

  useEffect(() => {
    window.localStorage.setItem("ssgen.selectedStyles", JSON.stringify(selectedVisualStyleIds));
  }, [selectedVisualStyleIds]);

  useEffect(() => {
    window.localStorage.setItem("ssgen.manualBudget", String(manualBudget));
  }, [manualBudget]);

  useEffect(() => {
    window.localStorage.setItem("ssgen.budgetSource", budgetSource);
  }, [budgetSource]);

  useEffect(() => {
    if (budgetSource === "fal") {
      refreshFalBilling();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [budgetSource]);

  useEffect(() => {
    window.localStorage.setItem("ssgen.theme", themeId);
  }, [themeId]);

  useEffect(() => {
    window.localStorage.setItem("ssgen.font", fontId);
  }, [fontId]);

  useEffect(() => {
    window.localStorage.setItem("ssgen.fontOverride", String(fontOverrideEnabled));
  }, [fontOverrideEnabled]);

  useEffect(() => {
    if (!autoScrollPipelineLog || !pipelineLogRef.current) return;
    pipelineLogRef.current.scrollTop = pipelineLogRef.current.scrollHeight;
  }, [pipelineLogs, autoScrollPipelineLog]);

  useEffect(() => {
    setInspectorOpen((prev) => ({
      ...prev,
      generation: stageId === "character" || stageId === "sprites",
      style: true,
      rig: gameMode === "isometric",
      session: true,
    }));
  }, [stageId, gameMode]);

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

  const addPipelineLog = (message: string, level: PipelineLogLevel = "info", detail?: string) => {
    const time = new Date().toLocaleTimeString([], { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
    setPipelineLogs((prev) => [
      ...prev.slice(-39),
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        time,
        level,
        message,
        detail,
      },
    ]);
  };

  const beginPipelineActivity = (message: string) => {
    setPipelineStatus("running");
    setPipelineCurrent(message);
    setPipelineAdvanceTarget(null);
    addPipelineLog(message, "info");
  };

  const completePipelineActivity = (message: string, target?: StageId) => {
    setPipelineStatus("complete");
    setPipelineCurrent(message);
    setPipelineAdvanceTarget(target || null);
    addPipelineLog(message, "success");
  };

  const failPipelineActivity = (message: string) => {
    setPipelineStatus("error");
    setPipelineCurrent(message);
    addPipelineLog(message, "error");
  };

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

  const refreshFalBilling = async () => {
    setBudgetStatus("Checking fal credits...");
    try {
      const response = await fetch("/api/fal-billing");
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to read fal billing");
      setFalBillingInfo(data);
      if (typeof data.availableCredits === "number" && Number.isFinite(data.availableCredits)) {
        setBudgetSource("fal");
        setBudgetStatus(`fal credits: ${formatCost(data.availableCredits)}`);
      } else {
        setBudgetSource("manual");
        setBudgetStatus(data.note || "fal credits unavailable; using manual budget.");
      }
    } catch (err) {
      setBudgetSource("manual");
      setBudgetStatus(err instanceof Error ? err.message : "fal credits unavailable; using manual budget.");
    }
  };

  const toggleVisualStyleCandidate = (styleId: VisualStyleId) => {
    setSelectedVisualStyleIds((prev) => {
      if (prev.includes(styleId)) {
        return prev.filter((id) => id !== styleId);
      }
      return [...prev, styleId];
    });
  };

  const removeStyleCandidate = (styleId: VisualStyleId) => {
    setSelectedVisualStyleIds((prev) => prev.filter((id) => id !== styleId));
    setCharacterCandidates((prev) => prev.filter((candidate) => candidate.styleId !== styleId));
    if (visualStyleId === styleId) {
      const fallback = selectedVisualStyleIds.find((id) => id !== styleId) || "pixel-32";
      setVisualStyleId(fallback);
      const nextCandidate = characterCandidates.find((candidate) => candidate.styleId === fallback);
      if (nextCandidate) {
        setCharacterImageUrl(nextCandidate.imageUrl);
        setCharacterSourceImageUrl(nextCandidate.sourceImageUrl);
      } else {
        setCharacterImageUrl(null);
        setCharacterSourceImageUrl(null);
      }
    }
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
    characterImageUrlOverride,
  }: {
    type: string;
    label: string;
    referenceImageUrls?: string[];
    promptText?: string;
    characterImageUrlOverride?: string;
  }) => {
    const controller = new AbortController();
    spriteGenerationControllerRef.current = controller;
    addPipelineLog(`POST /api/generate-sprite-sheet`, "info", `${label} . ${imageModel}`);
    const response = await fetch("/api/generate-sprite-sheet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        characterImageUrl: characterImageUrlOverride || characterSourceImageUrl,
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
    addPipelineLog(`${label} generated`, "success", cachedUrl ? "cached locally" : "remote image ready");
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
      return null;
    }
    if (characterInputMode === "image" && !inputImageUrl.trim()) {
      setError("Please upload an image before applying art styles");
      return null;
    }
    if (styleIds.includes("custom") && !customVisualStyle.trim()) {
      setError("Custom style candidate is selected. Fill in its style prompt before generating.");
      return null;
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
        const customStyleForRequest = style.id === "custom" ? customVisualStyle : "";
        const requestBody = characterInputMode === "image"
          ? { imageUrl: inputImageUrl, prompt: characterPrompt || undefined, imageModel, gptImageQuality, visualStyleId: style.id, customVisualStyle: customStyleForRequest, styleSteering: styleSteeringPrompt }
          : { prompt: characterPrompt, imageModel, gptImageQuality, visualStyleId: style.id, customVisualStyle: customStyleForRequest, styleSteering: styleSteeringPrompt };

        addPipelineLog(`POST /api/generate-character`, "info", `${style.label} . ${imageModel}`);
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
        addPipelineLog(`${style.label} candidate ready`, "success", cachedUrl ? "cached locally" : "remote image ready");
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
      return candidates;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate character");
      addPipelineLog(err instanceof Error ? err.message : "Failed to generate character", "error");
      return null;
    } finally {
      if (mode === "replace-all") {
        setIsGeneratingCharacter(false);
      } else {
        setRegeneratingCharacterStyleId(null);
      }
    }
  };

  const generateCharacter = async () => {
    if (selectedVisualStyleIds.length === 0) {
      setError("Select at least one visual style candidate before generating.");
      return;
    }
    const styleIds = selectedVisualStyleIds;
    const candidates = await generateCharacterCandidates(styleIds, "replace-all");
    return candidates?.[0] || null;
  };

  const regenerateCharacterCandidate = async (styleId: VisualStyleId) => {
    await generateCharacterCandidates([styleId], "replace-one");
  };

  const generateSpriteSheet = async (characterImageUrlOverride?: string) => {
    const spriteSourceImageUrl = characterImageUrlOverride || characterSourceImageUrl;
    if (!spriteSourceImageUrl) {
      addPipelineLog("Sprite sheet generation skipped", "warn", "No locked character image is available.");
      return false;
    }

    setError(null);
    setCancelledGenerationSummary(null);
    spriteGenerationCancelledRef.current = false;
    pendingIsoSpecsRef.current = [];
    partialGeneratedSpritesRef.current = [];
    pendingSideTypesRef.current = [];
    generatedSideResultsRef.current = {};
    setIsGeneratingSpriteSheet(true);
    selectStage("sprites");

    try {
      addPipelineLog("Sprite sheet generation started", "info", gameMode === "isometric" ? "isometric set" : "walk, jump, attack, idle");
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
            characterImageUrlOverride: spriteSourceImageUrl,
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
        const walkResult = await generateSpriteAsset({ type: "walk", label: "Walk", characterImageUrlOverride: spriteSourceImageUrl });
        setWalkSpriteSheetUrl(walkResult.imageUrl);
        generatedSideResultsRef.current.walk = walkResult.imageUrl;
        pendingSideTypesRef.current = ["jump", "attack", "idle"];
        advanceSpriteGenerationProgress("Walk", "Jump");

        if (spriteGenerationCancelledRef.current) throw new DOMException("Cancelled", "AbortError");
        const jumpResult = await generateSpriteAsset({
          type: "jump",
          label: "Jump",
          referenceImageUrls: [walkResult.imageUrl],
          characterImageUrlOverride: spriteSourceImageUrl,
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
          characterImageUrlOverride: spriteSourceImageUrl,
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
          characterImageUrlOverride: spriteSourceImageUrl,
        });
        setIdleSpriteSheetUrl(idleResult.imageUrl);
        generatedSideResultsRef.current.idle = idleResult.imageUrl;
        pendingSideTypesRef.current = [];
        advanceSpriteGenerationProgress("Idle", null);
      }

      setCompletedSteps((prev) => new Set([...Array.from(prev), 1]));
      setCurrentStep(2);
      addPipelineLog("Sprite sheets ready", "success", "Review the generated sheets before cut-out/background removal.");
      return true;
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
        addPipelineLog(err instanceof Error ? err.message : "Failed to generate sprite sheets", "error");
      }
      return false;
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
      if (generatedSprites.length === 0) {
        addPipelineLog("Background removal skipped", "warn", "No generated isometric sprites are available.");
        return false;
      }

      setError(null);
      setIsRemovingBg(true);

      try {
        addPipelineLog("POST /api/remove-background", "info", `${generatedSprites.length} isometric sprites`);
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
        addPipelineLog("Background removal complete", "success", `${generatedSprites.length} sprites cut out`);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to remove background");
        addPipelineLog(err instanceof Error ? err.message : "Failed to remove background", "error");
        return false;
      } finally {
        setIsRemovingBg(false);
      }
      return false;
    }

    if (!walkSpriteSheetUrl || !jumpSpriteSheetUrl || !attackSpriteSheetUrl || !idleSpriteSheetUrl) {
      addPipelineLog("Background removal skipped", "warn", "All four side-scroller sheets are required.");
      return false;
    }

    setError(null);
    setIsRemovingBg(true);

    try {
      // Build list of URLs to remove backgrounds from
      const bgRemovalUrls = [walkSpriteSheetUrl, jumpSpriteSheetUrl, attackSpriteSheetUrl, idleSpriteSheetUrl];
      addPipelineLog("POST /api/remove-background", "info", "walk, jump, attack, idle");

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
      addPipelineLog("Background removal complete", "success", "4 sheets cut out");
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove background");
      addPipelineLog(err instanceof Error ? err.message : "Failed to remove background", "error");
      return false;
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

  const exportSettingsJson = () => {
    const settings = {
      mode: gameMode,
      fps,
      visualStyle: visualStyleId,
      selectedVisualStyles: selectedVisualStyleIds,
      sideScrollerScales,
      isometricScales,
      isometricMapScale,
      customBgLayerOffsets,
      grid: {
        walk: { cols: walkGridCols, rows: walkGridRows, x: walkVerticalDividers, y: walkHorizontalDividers },
        jump: { cols: jumpGridCols, rows: jumpGridRows, x: jumpVerticalDividers, y: jumpHorizontalDividers },
        attack: { cols: attackGridCols, rows: attackGridRows, x: attackVerticalDividers, y: attackHorizontalDividers },
        idle: { cols: idleGridCols, rows: idleGridRows, x: idleVerticalDividers, y: idleHorizontalDividers },
      },
    };
    downloadBlob(
      new Blob([JSON.stringify(settings, null, 2)], { type: "application/json" }),
      "ssgen-export-settings.json"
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

  const selectStage = (nextStage: StageId) => {
    setStageId(nextStage);
    setCurrentStep(STEP_FROM_STAGE[nextStage]);
    window.localStorage.setItem("ssgen.stage", nextStage);
  };

  const toggleInspector = (id: string) => {
    setInspectorOpen((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }));
  };

  const runPipeline = async () => {
    setPipelineLogs([]);
    beginPipelineActivity("Pipeline run started");

    try {
      let activeCharacterSourceUrl = characterSourceImageUrl;

      if (!activeCharacterSourceUrl) {
        setPipelineCurrent("Generating character candidate");
        addPipelineLog("Generating missing character candidate", "info");
        const generatedCandidate = await generateCharacter();
        if (!generatedCandidate?.sourceImageUrl) {
          failPipelineActivity("Pipeline stopped before sprite sheets");
          return;
        }
        useCharacterCandidate(generatedCandidate);
        activeCharacterSourceUrl = generatedCandidate.sourceImageUrl;
        setCompletedSteps((prev) => new Set([...Array.from(prev), 1]));
      } else {
        addPipelineLog("Character candidate already locked", "success");
      }

      const sheetsReady =
        walkSpriteSheetUrl &&
        jumpSpriteSheetUrl &&
        attackSpriteSheetUrl &&
        (gameMode === "isometric" || idleSpriteSheetUrl);

      if (!sheetsReady) {
        setPipelineCurrent("Generating sprite sheets");
        selectStage("sprites");
        const generatedSheets = await generateSpriteSheet(activeCharacterSourceUrl || undefined);
        if (!generatedSheets) {
          failPipelineActivity("Pipeline stopped during sprite sheets");
          return;
        }
        completePipelineActivity("Sprite sheets are ready for review", "sprites");
        return;
      }

      const cutoutsReady =
        walkBgRemovedUrl &&
        jumpBgRemovedUrl &&
        attackBgRemovedUrl &&
        (gameMode === "isometric" || idleBgRemovedUrl);

      if (!cutoutsReady) {
        setPipelineCurrent("Removing sprite backgrounds");
        const removed = await removeBackground();
        if (!removed) {
          failPipelineActivity("Pipeline stopped during background removal");
          return;
        }
        completePipelineActivity("Cut-outs are ready for frame extraction", "frames");
        return;
      }

      proceedToSandbox();
      completePipelineActivity("Pipeline assets are ready for sandbox", "sandbox");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Pipeline failed";
      setError(message);
      failPipelineActivity(message);
    }
  };

  const stageTabs = [
    { id: "editor", label: "Editor", num: "E" },
    { id: "preview", label: "Preview", num: "P" },
    { id: "sandbox", label: "Sandbox", num: "S" },
  ];

  const stages = [
    { id: "character" as StageId, name: "Character", hint: "prompt -> portrait", icon: "person", done: Boolean(characterImageUrl), meta: characterCandidates.length ? `${characterCandidates.length}` : "new" },
    { id: "sprites" as StageId, name: "Sprite sheets", hint: "walk . jump . atk", icon: "film", done: Boolean(walkSpriteSheetUrl && jumpSpriteSheetUrl && attackSpriteSheetUrl), meta: gameMode === "isometric" ? `${isoSprites.filter((sprite) => sprite.url).length}` : "4x" },
    { id: "bg-remove" as StageId, name: "Cut-out", hint: "bria transparency", icon: "eraser", done: Boolean(walkBgRemovedUrl && jumpBgRemovedUrl && attackBgRemovedUrl), meta: "alpha" },
    { id: "frames" as StageId, name: "Frames", hint: "grid . tight bounds", icon: "grid", done: walkExtractedFrames.length > 0, meta: String(walkExtractedFrames.length || 0) },
    { id: "preview" as StageId, name: "Animation", hint: "fps & direction", icon: "play", done: walkExtractedFrames.length > 0, meta: `${fps}fps` },
    { id: "sandbox" as StageId, name: "Sandbox", hint: "playtest + map", icon: "gamepad", done: completedSteps.has(6), meta: gameMode === "isometric" ? "iso" : "2d" },
  ];

  const sheetMap = {
    walk: {
      label: getSheetLabel("walk"),
      fallback: "/assets/walk-sprite-sheet.png",
      url: walkBgRemovedUrl || walkSpriteSheetUrl,
      sheetUrl: walkSpriteSheetUrl,
      bgUrl: walkBgRemovedUrl,
      frames: walkExtractedFrames,
      gridCols: walkGridCols,
      gridRows: walkGridRows,
      setGridCols: setWalkGridCols,
      setGridRows: setWalkGridRows,
      setDividersX: setWalkVerticalDividers,
      setDividersY: setWalkHorizontalDividers,
      dividersX: walkVerticalDividers,
      dividersY: walkHorizontalDividers,
      dragX: handleWalkVerticalDividerDrag,
      dragY: handleWalkHorizontalDividerDrag,
      dimensions: walkSpriteSheetDimensions,
      setDimensions: setWalkSpriteSheetDimensions,
      ref: walkSpriteSheetRef,
    },
    jump: {
      label: getSheetLabel("jump"),
      fallback: "/assets/jump-sprite-sheet.png",
      url: jumpBgRemovedUrl || jumpSpriteSheetUrl,
      sheetUrl: jumpSpriteSheetUrl,
      bgUrl: jumpBgRemovedUrl,
      frames: jumpExtractedFrames,
      gridCols: jumpGridCols,
      gridRows: jumpGridRows,
      setGridCols: setJumpGridCols,
      setGridRows: setJumpGridRows,
      setDividersX: setJumpVerticalDividers,
      setDividersY: setJumpHorizontalDividers,
      dividersX: jumpVerticalDividers,
      dividersY: jumpHorizontalDividers,
      dragX: handleJumpVerticalDividerDrag,
      dragY: handleJumpHorizontalDividerDrag,
      dimensions: jumpSpriteSheetDimensions,
      setDimensions: setJumpSpriteSheetDimensions,
      ref: jumpSpriteSheetRef,
    },
    attack: {
      label: getSheetLabel("attack"),
      fallback: "/assets/attack-sprite-sheet.png",
      url: attackBgRemovedUrl || attackSpriteSheetUrl,
      sheetUrl: attackSpriteSheetUrl,
      bgUrl: attackBgRemovedUrl,
      frames: attackExtractedFrames,
      gridCols: attackGridCols,
      gridRows: attackGridRows,
      setGridCols: setAttackGridCols,
      setGridRows: setAttackGridRows,
      setDividersX: setAttackVerticalDividers,
      setDividersY: setAttackHorizontalDividers,
      dividersX: attackVerticalDividers,
      dividersY: attackHorizontalDividers,
      dragX: handleAttackVerticalDividerDrag,
      dragY: handleAttackHorizontalDividerDrag,
      dimensions: attackSpriteSheetDimensions,
      setDimensions: setAttackSpriteSheetDimensions,
      ref: attackSpriteSheetRef,
    },
    idle: {
      label: getSheetLabel("idle"),
      fallback: "/assets/walk-sprite-sheet.png",
      url: idleBgRemovedUrl || idleSpriteSheetUrl,
      sheetUrl: idleSpriteSheetUrl,
      bgUrl: idleBgRemovedUrl,
      frames: idleExtractedFrames,
      gridCols: idleGridCols,
      gridRows: idleGridRows,
      setGridCols: setIdleGridCols,
      setGridRows: setIdleGridRows,
      setDividersX: setIdleVerticalDividers,
      setDividersY: setIdleHorizontalDividers,
      dividersX: idleVerticalDividers,
      dividersY: idleHorizontalDividers,
      dragX: handleIdleVerticalDividerDrag,
      dragY: handleIdleHorizontalDividerDrag,
      dimensions: idleSpriteSheetDimensions,
      setDimensions: setIdleSpriteSheetDimensions,
      ref: idleSpriteSheetRef,
    },
  };

  const activeSheetData = sheetMap[activeSheet];
  const positionsForCount = (count: number) => Array.from({ length: Math.max(0, count - 1) }, (_, index) => ((index + 1) / count) * 100);
  const applyGridToActiveSheet = (cols: number, rows: number) => {
    const nextCols = Math.max(1, Math.min(12, Math.round(cols)));
    const nextRows = Math.max(1, Math.min(12, Math.round(rows)));
    activeSheetData.setGridCols(nextCols);
    activeSheetData.setGridRows(nextRows);
    activeSheetData.setDividersX(positionsForCount(nextCols));
    activeSheetData.setDividersY(positionsForCount(nextRows));
  };
  const autoGridActiveSheet = (dims = activeSheetData.dimensions) => {
    const ratio = dims.width && dims.height ? dims.width / dims.height : 1;
    const nextCols = ratio >= 1.25 ? 3 : 2;
    const nextRows = ratio <= 0.75 ? 3 : 2;
    applyGridToActiveSheet(nextCols, nextRows);
  };
  const addSlice = (axis: "x" | "y") => {
    const positions = axis === "x" ? activeSheetData.dividersX : activeSheetData.dividersY;
    const edges = [0, ...positions, 100].sort((a, b) => a - b);
    let bestStart = 0;
    let bestEnd = 100;
    for (let index = 0; index < edges.length - 1; index++) {
      if (edges[index + 1] - edges[index] > bestEnd - bestStart) {
        bestStart = edges[index];
        bestEnd = edges[index + 1];
      }
    }
    const next = [...positions, (bestStart + bestEnd) / 2].sort((a, b) => a - b);
    if (axis === "x") {
      activeSheetData.setDividersX(next);
      activeSheetData.setGridCols(next.length + 1);
    } else {
      activeSheetData.setDividersY(next);
      activeSheetData.setGridRows(next.length + 1);
    }
  };
  const removeSlice = (axis: "x" | "y") => {
    const positions = axis === "x" ? activeSheetData.dividersX : activeSheetData.dividersY;
    if (positions.length === 0) return;
    const next = positions.slice(0, -1);
    if (axis === "x") {
      activeSheetData.setDividersX(next);
      activeSheetData.setGridCols(next.length + 1);
    } else {
      activeSheetData.setDividersY(next);
      activeSheetData.setGridRows(next.length + 1);
    }
  };
  const removeSliceAt = (axis: "x" | "y", index: number) => {
    const positions = axis === "x" ? activeSheetData.dividersX : activeSheetData.dividersY;
    const next = positions.filter((_, itemIndex) => itemIndex !== index);
    if (axis === "x") {
      activeSheetData.setDividersX(next);
      activeSheetData.setGridCols(next.length + 1);
    } else {
      activeSheetData.setDividersY(next);
      activeSheetData.setGridRows(next.length + 1);
    }
  };
  const activeFrames = activeSheetData.frames;
  const visibleFrame = activeFrames[currentFrameIndex % Math.max(1, activeFrames.length)];
  const isoSpriteSpecs = gameMode === "isometric"
    ? (isoSprites.length ? isoSprites : buildIsoSprites({
        movementMode: isoMovementMode,
        includeJump: isoIncludeJump,
        includeAttack: isoIncludeAttack,
        includeIdle: isoIncludeIdle,
      }))
    : [];
  const sheetPreviewItems = gameMode === "isometric"
    ? isoSpriteSpecs
    : (["walk", "jump", "attack", "idle"] as const).map((sheet) => ({
        id: sheet,
        label: sheetMap[sheet].label,
        action: sheet,
        direction: "S",
        url: sheetMap[sheet].sheetUrl,
        bgRemovedUrl: sheetMap[sheet].bgUrl,
        frames: sheetMap[sheet].frames,
      }));
  const requiredSheetCount = gameMode === "isometric" ? Math.max(1, isoSpriteSpecs.length) : 4;
  const readySheetCount = gameMode === "isometric"
    ? isoSpriteSpecs.filter((sprite) => sprite.url).length
    : (["walk", "jump", "attack", "idle"] as const).filter((sheet) => sheetMap[sheet].sheetUrl).length;
  const removedSheetCount = gameMode === "isometric"
    ? isoSpriteSpecs.filter((sprite) => sprite.bgRemovedUrl).length
    : (["walk", "jump", "attack", "idle"] as const).filter((sheet) => sheetMap[sheet].bgUrl).length;
  const totalFrames = gameMode === "isometric"
    ? isoSprites.reduce((sum, sprite) => sum + sprite.frames.length, 0)
    : walkExtractedFrames.length + jumpExtractedFrames.length + attackExtractedFrames.length + idleExtractedFrames.length;
  const displayedCost = perImageEstimate
    ? characterCandidateCost + (readySheetCount * perImageEstimate) + (removedSheetCount * 0.02)
    : 0;
  const budgetLimit = budgetSource === "fal" && typeof falBillingInfo?.availableCredits === "number"
    ? Math.max(0, falBillingInfo.availableCredits)
    : manualBudget;
  const activeTheme = THEME_OPTIONS.find((theme) => theme.id === themeId) || THEME_OPTIONS[0];
  const effectiveFontId = fontOverrideEnabled ? fontId : activeTheme.defaultFont;
  const cacheSize = cacheInfo?.files.reduce((sum, file) => sum + file.size, 0) ?? 0;
  const cacheSizeLabel = cacheSize > 1024 * 1024 ? `${(cacheSize / 1024 / 1024).toFixed(1)}mb` : `${Math.round(cacheSize / 1024)}kb`;
  const sessionShort = generationSessionId.replace("session-", "s-").slice(0, 12);
  const selectedCandidate = characterCandidates.find((candidate) => candidate.imageUrl === characterImageUrl);
  const cutoutCount = removedSheetCount;
  const pipelineBusy = isGeneratingCharacter || isGeneratingSpriteSheet || isRemovingBg;
  const pipelineSummary = spriteGenerationProgress
    ? `${spriteGenerationProgress.completed}/${spriteGenerationProgress.total} sprite requests complete`
    : pipelineCurrent;
  const nextPipelineAction = !characterSourceImageUrl
    ? "Generate character"
    : readySheetCount < requiredSheetCount
    ? "Generate sprite sheets"
    : cutoutCount < requiredSheetCount
    ? "Remove backgrounds"
    : totalFrames === 0
    ? "Review slices"
    : "Open sandbox";
  const pipelineProgressItems = [
    {
      label: "Character",
      stageId: "character" as StageId,
      detail: characterImageUrl ? selectedCandidate?.styleLabel || "locked" : "needs candidate",
      status: isGeneratingCharacter ? "running" : characterImageUrl ? "complete" : "pending",
      completed: characterImageUrl ? 1 : 0,
      total: 1,
      tooltip: characterImageUrl ? "A character candidate is locked for the pipeline." : "Generate or upload a source character first.",
    },
    {
      label: "Sprite sheets",
      stageId: "sprites" as StageId,
      detail: spriteGenerationProgress?.currentLabel ? `generating ${spriteGenerationProgress.currentLabel}` : `${readySheetCount}/${requiredSheetCount} ready`,
      status: isGeneratingSpriteSheet ? "running" : readySheetCount > 0 ? readySheetCount >= requiredSheetCount ? "complete" : "partial" : "pending",
      completed: spriteGenerationProgress?.completed ?? readySheetCount,
      total: spriteGenerationProgress?.total ?? requiredSheetCount,
      tooltip: isGeneratingSpriteSheet ? `Currently generating ${spriteGenerationProgress?.currentLabel || "sprite sheets"}.` : `${readySheetCount} of ${requiredSheetCount} sheets are generated.`,
    },
    {
      label: "Cut-outs",
      stageId: "bg-remove" as StageId,
      detail: `${cutoutCount}/${requiredSheetCount} transparent`,
      status: isRemovingBg ? "running" : cutoutCount > 0 ? cutoutCount >= requiredSheetCount ? "complete" : "partial" : "pending",
      completed: cutoutCount,
      total: requiredSheetCount,
      tooltip: isRemovingBg ? "Background removal is running." : "Transparent cut-outs are created after sheet review.",
    },
    {
      label: "Frames",
      stageId: "frames" as StageId,
      detail: totalFrames ? `${totalFrames} extracted` : "waiting for sheet review",
      status: totalFrames ? "complete" : "pending",
      completed: totalFrames ? 1 : 0,
      total: 1,
      tooltip: totalFrames ? `${totalFrames} frames are extracted from current slices.` : "Adjust the grid/slices, then extract frames.",
    },
  ];

  const stageCrumb = stages.find((stage) => stage.id === stageId);

  const field = (label: string, control: React.ReactNode, hint?: string) => (
    <label className="field">
      <span className="field-label">{label}<b>{hint}</b></span>
      {control}
    </label>
  );

  const section = (id: string, title: string, children: React.ReactNode, right?: React.ReactNode) => {
    const open = inspectorOpen[id] ?? true;
    return (
      <section className="insp-section">
        <button className={`insp-h ${open ? "" : "collapsed"}`} onClick={() => toggleInspector(id)}>
          <span>{title}</span>
          <span className="insp-right">{right}<span className="chev">v</span></span>
        </button>
        {open && <div className="insp-body">{children}</div>}
      </section>
    );
  };

  const slider = (
    value: number,
    min: number,
    max: number,
    step: number,
    onChange: (value: number) => void,
    suffix = "",
  ) => (
    <div className="slider-field">
      <input className="slider" type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
      <span className="mono">{value.toFixed(step < 1 ? 2 : 0)}{suffix}</span>
    </div>
  );

  const checkbox = (checked: boolean, onChange: (value: boolean) => void, label: string) => (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span className="box" />
      <span>{label}</span>
    </label>
  );

  const allCandidateStyles = VISUAL_STYLES;
  const styleExampleSrc = (styleId: VisualStyleId) => {
    const exampleFile = STYLE_EXAMPLES[styleId];
    return exampleFile ? `/api/style-example?file=${encodeURIComponent(exampleFile)}` : null;
  };

  const handleUploadedImage = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Drop or choose an image file.");
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      setInputImageUrl(String(event.target?.result || ""));
      setCharacterImageUrl(null);
      setCharacterSourceImageUrl(null);
      setCharacterCandidates([]);
      setError(null);
    };
    reader.readAsDataURL(file);
  };

  const openCharacterUpload = () => {
    document.getElementById("characterUpload")?.click();
  };

  const renderCharacterStage = () => (
    <div className="char-stage">
      <div className="char-left">
        <section className="prompt-pad">
          {characterInputMode === "text" ? (
            <>
              <h3>Concept prompt</h3>
              <textarea
                className="studio-textarea"
                placeholder="Hooded adventurer with moss-green cloak, leather belt, short steel sword, determined pose."
                value={characterPrompt}
                onChange={(event) => setCharacterPrompt(event.target.value)}
                rows={5}
              />
              <div className="prompt-chips">
                {["moss-green cloak", "leather belt", "steel sword", "torchlight", "dwarven", "wizard hat"].map((chip) => (
                  <button key={chip} onClick={() => setCharacterPrompt((value) => `${value}${value.trim() ? ", " : ""}${chip}`)}>+ {chip}</button>
                ))}
              </div>
            </>
          ) : (
            <>
              <h3>Image source</h3>
              <div
                className={`upload-preview ${inputImageUrl ? "has-image" : ""} ${uploadDragActive ? "dragging" : ""}`}
                role="button"
                tabIndex={0}
                onClick={openCharacterUpload}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    openCharacterUpload();
                  }
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  setUploadDragActive(true);
                }}
                onDragLeave={() => setUploadDragActive(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setUploadDragActive(false);
                  handleUploadedImage(event.dataTransfer.files?.[0]);
                }}
              >
                {inputImageUrl ? (
                  <>
                    <img src={inputImageUrl} alt="Uploaded character source" />
                    <button
                      title="Remove uploaded image"
                      onClick={(event) => {
                        event.stopPropagation();
                        setInputImageUrl("");
                      }}
                    >
                      x
                    </button>
                  </>
                ) : (
                  <span>Click or drop a source character image to convert into the selected art styles.</span>
                )}
              </div>
              {field("Optional source note", (
                <textarea
                  className="studio-textarea compact"
                  placeholder="Optional. Describe what to preserve or adjust from the uploaded image."
                  value={characterPrompt}
                  onChange={(event) => setCharacterPrompt(event.target.value)}
                />
              ))}
            </>
          )}
          <div className="prompt-actions">
            <button className="btn ghost" onClick={() => setCharacterInputMode(characterInputMode === "text" ? "image" : "text")}>
              {characterInputMode === "text" ? "Use image" : "Use prompt"}
            </button>
            {characterInputMode === "image" && (
              <>
                <label className="btn ghost" htmlFor="characterUpload">Upload image</label>
                <input
                  id="characterUpload"
                  className="visually-hidden"
                  type="file"
                  accept="image/*"
                  onChange={(event) => handleUploadedImage(event.target.files?.[0])}
                />
              </>
            )}
            <button
              className="btn primary"
              onClick={generateCharacter}
              disabled={
                isGeneratingCharacter ||
                selectedVisualStyleIds.length === 0 ||
                (characterInputMode === "text" && !characterPrompt.trim()) ||
                (characterInputMode === "image" && !inputImageUrl.trim()) ||
                (selectedVisualStyleIds.includes("custom") && !customVisualStyle.trim())
              }
            >
              {isGeneratingCharacter && <span className="phos-loader" />}
              {characterInputMode === "image" ? "Apply selected art styles to uploaded image" : "Generate character candidates"}
            </button>
          </div>
        </section>

        <section className="prompt-pad">
          <div className="pad-head">
            <h3>Visual styles - {selectedVisualStyleIds.length} selected</h3>
            <div className="seg view-seg">
              <button className={styleViewMode === "list" ? "on" : ""} onClick={() => setStyleViewMode("list")}>list</button>
              <button className={styleViewMode === "tiles" ? "on" : ""} onClick={() => setStyleViewMode("tiles")}>tiles</button>
            </div>
          </div>
          {styleViewMode === "list" ? (
            <div className="style-list">
              {allCandidateStyles.map((style) => {
                const src = styleExampleSrc(style.id);
                const selected = selectedVisualStyleIds.includes(style.id);
                return (
                  <div key={style.id} className={`style-row ${selected ? "on" : ""}`}>
                    <button className="style-select" onClick={() => toggleVisualStyleCandidate(style.id)} aria-label={`Select ${style.label}`}>
                      <span className="radio-dot" />
                      <b>{style.id === "custom" ? "Custom style candidate" : style.label}</b>
                      <em>{style.id === "custom" ? "Roll your own art direction as its own generated candidate." : style.description}</em>
                    </button>
                    {src && (
                      <button
                        className="eye-btn"
                        title={`Preview ${style.label}`}
                        onMouseEnter={(event) => showFloatingPreview(event, { label: style.label, src, caption: "Style sample" })}
                        onMouseMove={moveFloatingPreview}
                        onMouseLeave={hideFloatingPreview}
                        onClick={() => setStylePreview({ label: style.label, src })}
                      >
                        eye
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="style-grid">
              {allCandidateStyles.map((style) => {
                const src = styleExampleSrc(style.id);
                const selected = selectedVisualStyleIds.includes(style.id);
                return (
                  <button
                    key={style.id}
                    className={`style-tile ${selected ? "on" : ""} ${style.id === "custom" ? "custom-tile" : ""}`}
                    onClick={() => toggleVisualStyleCandidate(style.id)}
                  >
                    {src ? <img src={src} alt="" /> : <span className="custom-tile-body">custom<br />style</span>}
                    <span>{style.id === "custom" ? "Custom Style" : style.label.replace("Pixel Art ", "Pixel ")}</span>
                  </button>
                );
              })}
            </div>
          )}
          {field("Style steering", (
            <textarea
              className="studio-textarea compact"
              value={styleSteeringPrompt}
              onChange={(event) => setStyleSteeringPrompt(event.target.value)}
              placeholder="Optional. Applied to every selected candidate. Example: keep the big eyes and silhouette, but add sharper ink outlines."
            />
          ), "all candidates")}
          {field("Custom style candidate", (
            <textarea
              className={`studio-textarea compact ${selectedVisualStyleIds.includes("custom") && !customVisualStyle.trim() ? "invalid" : ""}`}
              value={customVisualStyle}
              onChange={(event) => setCustomVisualStyle(event.target.value)}
              placeholder="Required when Custom Style is selected. Example: bold low-poly planes with black comic outlines and limited mint highlights."
            />
          ))}
        </section>
      </div>

      <section className="char-right">
        <div className="section-h">
          <span className="crumb">01 . Character</span>
          <h2>Candidate gallery</h2>
          <span className="sub">Pick one to lock identity for the sheet pipeline</span>
        </div>
        <div className="char-candidates">
          {characterCandidates.map((candidate) => (
            <div
              key={`${candidate.styleId}-${candidate.imageUrl}`}
              className={`candidate ${characterImageUrl === candidate.imageUrl ? "chosen" : ""}`}
            >
              <button
                className="candidate-main"
                onClick={() => {
                  setVisualStyleId(candidate.styleId);
                  useCharacterCandidate(candidate);
                }}
              >
                <img src={candidate.imageUrl} alt={candidate.styleLabel} />
                <span className="candidate-meta">
                  <b>{candidate.styleLabel}</b>
                  <span>{candidate.width || 1024}x{candidate.height || 1024}</span>
                </span>
              </button>
              <button className="candidate-remove" title="remove from candidate gallery" onClick={() => removeStyleCandidate(candidate.styleId)}>x</button>
            </div>
          ))}
          {characterCandidates.length === 0 && allCandidateStyles.filter((style) => selectedVisualStyleIds.includes(style.id)).slice(0, 6).map((style) => {
            const src = styleExampleSrc(style.id);
            return (
              <div key={style.id} className="candidate placeholder">
                {src ? <img src={src} alt="" /> : <div className="custom-candidate-preview">{customVisualStyle.trim() || "Custom style prompt required"}</div>}
                <span className="candidate-meta">
                  <b>{style.id === "custom" ? "Custom Style" : style.label}</b>
                  <span>{style.id === "custom" && !customVisualStyle.trim() ? "needs prompt" : "queued"}</span>
                </span>
                <button className="candidate-remove" title="remove from candidate gallery" onClick={() => removeStyleCandidate(style.id)}>x</button>
              </div>
            );
          })}
          <button className="candidate reroll" onClick={generateCharacter} disabled={isGeneratingCharacter}>Generate another candidate</button>
        </div>
      </section>
    </div>
  );

  const renderSpriteStage = () => (
    <div className="sheet-stage">
      <div className="section-h">
        <span className="crumb">{stageId === "bg-remove" ? "03 . Cut-out" : stageId === "frames" ? "04 . Frames" : stageId === "preview" ? "05 . Animation" : "02 . Sprite sheets"}</span>
        <h2>Sheet editor</h2>
        <span className="sub">Use Auto grid for a first pass, then drag or add slice lines for manual cuts.</span>
        <span className="pill ok"><span className="pd" />{readySheetCount} of {requiredSheetCount} generated</span>
        <button className="btn ghost" onClick={() => autoGridActiveSheet()}>Auto grid</button>
        <button className="btn ghost" onClick={() => addSlice("x")}>Add vertical slice</button>
        <button className="btn ghost" onClick={() => addSlice("y")}>Add horizontal slice</button>
        <button className="btn ghost" onClick={() => removeSlice("x")}>Remove vertical slice</button>
        <button className="btn ghost" onClick={() => removeSlice("y")}>Remove horizontal slice</button>
        <button className="btn ghost" onClick={() => generateSpriteSheet()} disabled={isGeneratingSpriteSheet}>Regenerate all</button>
      </div>

      <div className="sheet-tabs">
        {gameMode === "isometric" ? (
          sheetPreviewItems.map((sprite) => {
            const sheet = sprite.action === "jump" ? "jump" : sprite.action === "attack" ? "attack" : sprite.action === "idle" ? "idle" : "walk";
            const ready = Boolean(sprite.url);
            return (
              <button
                key={sprite.id}
                className={`sheet-tab ${selectedIsoSpriteId === sprite.id ? "on" : ""} ${ready ? "ready" : ""}`}
                onClick={() => {
                  setSelectedIsoSpriteId(sprite.id);
                  setActiveSheet(sheet as "walk" | "jump" | "attack" | "idle");
                }}
              >
                <span className="pd" />{sprite.label}<span className="num">{ready ? "ready" : "pending"}</span>
              </button>
            );
          })
        ) : (
          (["walk", "jump", "attack", "idle"] as const).map((sheet) => (
            <button key={sheet} className={`sheet-tab ${activeSheet === sheet ? "on" : ""} ${sheetMap[sheet].sheetUrl ? "ready" : ""}`} onClick={() => setActiveSheet(sheet)}>
              <span className="pd" />{sheetMap[sheet].label}<span className="num">{sheetMap[sheet].gridCols}x{sheetMap[sheet].gridRows}</span>
            </button>
          ))
        )}
      </div>

      <section className="sheet-queue">
        <div className="sheet-queue-head">
          <div>
            <span className="crumb">Generation queue</span>
            <h3>{isGeneratingSpriteSheet ? "Sprite sheets generating" : cancelledGenerationSummary ? "Queue paused" : "Sprite sheet previews"}</h3>
          </div>
          <div className="button-row">
            {isGeneratingSpriteSheet && <button className="btn danger" onClick={() => setShowCancelGenerationConfirm(true)}>Cancel queue</button>}
            {cancelledGenerationSummary && (
              <>
                <button className="btn primary" onClick={resumePendingSpriteGeneration}>Resume queue</button>
                <button className="btn ghost" onClick={() => selectStage("character")}>Reset / adjust character</button>
              </>
            )}
          </div>
        </div>
        {cancelledGenerationSummary && (
          <p className="queue-note">{cancelledGenerationSummary.completed} complete, {cancelledGenerationSummary.remaining} pending. Resume keeps completed sheets; reset returns to character options with candidates intact.</p>
        )}
        <div className="sheet-preview-grid">
          {sheetPreviewItems.map((item) => {
            const sheet = item.action === "jump" ? "jump" : item.action === "attack" ? "attack" : item.action === "idle" ? "idle" : "walk";
            const src = item.bgRemovedUrl || item.url;
            const pending = isGeneratingSpriteSheet && !src;
            return (
              <div key={item.id} className={`sheet-preview-card ${src ? "ready" : pending ? "running" : "pending"}`}>
                {src ? <img src={src} alt={item.label} onClick={() => setSheetPreviewModal({ label: item.label, src })} /> : <span className="preview-pending">{pending ? <i className="phos-loader" /> : "pending"}</span>}
                <div className="sheet-preview-meta">
                  <b>{item.label}</b>
                  <span>{src ? "ready" : pending ? "generating" : "queued"}</span>
                </div>
                <button
                  className="sheet-goto"
                  title={`Open ${item.label}`}
                  onClick={() => {
                    if (gameMode === "isometric") setSelectedIsoSpriteId(item.id);
                    setActiveSheet(sheet as "walk" | "jump" | "attack" | "idle");
                  }}
                >
                  open
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <div className="sheet-editor">
        <section className="sheet-canvas-wrap">
          <div className="sheet-canvas-head">
            <h3>{activeSheetData.label} . sheet</h3>
            <div>
              <span className="sheet-dims">{activeSheetData.dimensions.width || 1024} x {activeSheetData.dimensions.height || 1024}</span>
              <span className="pill"><span className="pd" />{activeSheetData.bgUrl ? "bg-removed" : "source"}</span>
            </div>
          </div>
          <div className="sheet-toolrow">
            <button className="btn ghost" onClick={() => autoGridActiveSheet()}>Auto grid</button>
            <button className="btn ghost" onClick={() => addSlice("x")}>+ vertical</button>
            <button className="btn ghost" onClick={() => addSlice("y")}>+ horizontal</button>
            <button className="btn ghost" onClick={() => removeSlice("x")}>- vertical</button>
            <button className="btn ghost" onClick={() => removeSlice("y")}>- horizontal</button>
          </div>
          <div className="sheet-frame">
            <div className="sheet-image-box">
              <img
                ref={activeSheetData.ref}
                src={activeSheetData.url || activeSheetData.fallback}
                alt={`${activeSheetData.label} sprite sheet`}
                onLoad={(event) => {
                  const image = event.currentTarget;
                  const dims = { width: image.naturalWidth, height: image.naturalHeight };
                  activeSheetData.setDimensions(dims);
                  if (activeSheetData.dividersX.length === 0 && activeSheetData.dividersY.length === 0) {
                    autoGridActiveSheet(dims);
                  }
                }}
              />
              <div className="sheet-overlay">
                {activeSheetData.dividersX.map((pct, index) => (
                  <div key={`x-${index}`} className="slice-control v" style={{ left: `${pct}%` }}>
                    <button className="dline v" onMouseDown={(event) => activeSheetData.dragX(index, event)}><span /></button>
                    <button className="slice-delete" title="Remove vertical slice" onClick={() => removeSliceAt("x", index)}>x</button>
                  </div>
                ))}
                {activeSheetData.dividersY.map((pct, index) => (
                  <div key={`y-${index}`} className="slice-control h" style={{ top: `${pct}%` }}>
                    <button className="dline h" onMouseDown={(event) => activeSheetData.dragY(index, event)}><span /></button>
                    <button className="slice-delete" title="Remove horizontal slice" onClick={() => removeSliceAt("y", index)}>x</button>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="sheet-foot">
            <span>grid {activeSheetData.gridCols}x{activeSheetData.gridRows} . {activeSheetData.frames.length || activeSheetData.gridCols * activeSheetData.gridRows} frames</span>
            <span>threshold alpha&gt;10</span>
            <span>autobounds enabled</span>
          </div>
        </section>

        <section className="frames-strip">
          <div className="frames-head">
            <h3>Animation preview</h3>
            <span className="mono">frame {String((currentFrameIndex % Math.max(1, activeFrames.length)) + 1).padStart(2, "0")}/{String(Math.max(1, activeFrames.length || activeSheetData.gridCols * activeSheetData.gridRows)).padStart(2, "0")}</span>
          </div>
          <div className="frames-preview-canvas">
            <span className="preview-readout">{String(fps).padStart(2, "0")}fps . {activeSheet}</span>
            <div className="preview-floor" />
            {visibleFrame ? (
              <img className="preview-sprite" src={visibleFrame.dataUrl} alt="" style={{ transform: direction === "left" ? "scaleX(-1)" : undefined }} />
            ) : (
              <img className="preview-sprite sheet-fallback" src={activeSheetData.url || activeSheetData.fallback} alt="" />
            )}
          </div>
          <div className="preview-controls">
            <button className="btn" onClick={() => setIsPlaying(!isPlaying)}>{isPlaying ? "Pause" : "Play"}</button>
            {slider(fps, 2, 24, 1, setFps, "fps")}
            <button className="btn ghost" onClick={() => setDirection(direction === "right" ? "left" : "right")}>{direction}</button>
          </div>
          <h3>Extracted frames</h3>
          <div className="frames-thumbs">
            {(activeFrames.length ? activeFrames : Array.from({ length: activeSheetData.gridCols * activeSheetData.gridRows })).map((frame, index) => (
              <button key={index} className={`frame-thumb ${index === currentFrameIndex % Math.max(1, activeFrames.length) ? "active" : ""}`} onClick={() => {
                setCurrentFrameIndex(index);
                setIsPlaying(false);
              }}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                {frame && typeof frame === "object" && "dataUrl" in frame ? <img src={(frame as Frame).dataUrl} alt="" /> : <i />}
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );

  const renderSandboxStage = () => (
    <div className="sandbox-stage">
      <div className="sandbox-hud">
        <div className="hud-card">mode <b>{gameMode}</b> . action <b>{activeSheet}</b> . fps <b>{fps}</b></div>
        <div className="hud-card keys"><span>A</span><span>D</span> walk . <span>W</span> jump . <span>J</span> attack</div>
      </div>
      <div className="sandbox-mount">
        <Suspense fallback={<div className="full-loader"><span className="phos-loader big" /><p>loading sandbox</p></div>}>
          {gameMode === "isometric" ? (
            <IsometricSandbox
              sprites={isoSprites}
              movementMode={isoMovementMode}
              fps={fps}
              mapUrl={isometricMapUrl}
              spriteScales={isometricScales}
              mapScale={isometricMapScale}
              walkDownFrames={walkExtractedFrames}
              walkUpFrames={jumpExtractedFrames}
              walkLeftFrames={attackExtractedFrames}
              attackDownFrames={isoAttackDownFrames}
              attackUpFrames={isoAttackUpFrames}
              attackSideFrames={isoAttackSideFrames}
              idleFrames={idleExtractedFrames.length ? idleExtractedFrames : isoIdleFrames}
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
      <div className="sandbox-tools">
        <button className="btn" onClick={() => setIsPlaying(!isPlaying)}>{isPlaying ? "Pause" : "Play"}</button>
        <div className="seg">
          {(["idle", "walk", "jump", "attack"] as const).map((sheet) => <button key={sheet} className={activeSheet === sheet ? "on" : ""} onClick={() => setActiveSheet(sheet)}>{sheet}</button>)}
        </div>
        {slider(fps, 2, 24, 1, setFps, "fps")}
      </div>
      <section className="sandbox-adjustments">
        <div className="section-h compact">
          <span className="crumb">Tweaks</span>
          <h3>Playback, scale, and export controls</h3>
          <span className="sub">These values are included in the exported settings file.</span>
        </div>
        <div className="adjust-grid">
          {gameMode === "isometric" ? (
            <>
              {field("Walk down", slider(isometricScales.walkDown, 0.4, 2.5, 0.05, (value) => setIsometricScales((prev) => ({ ...prev, walkDown: value })), "x"))}
              {field("Walk up", slider(isometricScales.walkUp, 0.4, 2.5, 0.05, (value) => setIsometricScales((prev) => ({ ...prev, walkUp: value })), "x"))}
              {field("Walk side", slider(isometricScales.walkSide, 0.4, 2.5, 0.05, (value) => setIsometricScales((prev) => ({ ...prev, walkSide: value })), "x"))}
              {field("Jump", slider(isometricScales.jump || 1, 0.4, 2.5, 0.05, (value) => setIsometricScales((prev) => ({ ...prev, jump: value })), "x"))}
              {field("Attack down", slider(isometricScales.attackDown, 0.4, 2.5, 0.05, (value) => setIsometricScales((prev) => ({ ...prev, attackDown: value })), "x"))}
              {field("Attack up", slider(isometricScales.attackUp, 0.4, 2.5, 0.05, (value) => setIsometricScales((prev) => ({ ...prev, attackUp: value })), "x"))}
              {field("Attack side", slider(isometricScales.attackSide, 0.4, 2.5, 0.05, (value) => setIsometricScales((prev) => ({ ...prev, attackSide: value })), "x"))}
              {field("Map scale", slider(isometricMapScale, 0.5, 3, 0.05, setIsometricMapScale, "x"))}
            </>
          ) : (
            <>
              {field("Walk scale", slider(sideScrollerScales.walk, 0.4, 2.5, 0.05, (value) => setSideScrollerScales((prev) => ({ ...prev, walk: value })), "x"))}
              {field("Jump scale", slider(sideScrollerScales.jump, 0.4, 2.5, 0.05, (value) => setSideScrollerScales((prev) => ({ ...prev, jump: value })), "x"))}
              {field("Attack scale", slider(sideScrollerScales.attack, 0.4, 2.5, 0.05, (value) => setSideScrollerScales((prev) => ({ ...prev, attack: value })), "x"))}
              {field("Idle scale", slider(sideScrollerScales.idle, 0.4, 2.5, 0.05, (value) => setSideScrollerScales((prev) => ({ ...prev, idle: value })), "x"))}
              {field("Layer 1 offset", slider(customBgLayerOffsets[0], -200, 200, 1, (value) => setCustomBgLayerOffsets((prev) => [value, prev[1], prev[2]]), "px"))}
              {field("Layer 2 offset", slider(customBgLayerOffsets[1], -200, 200, 1, (value) => setCustomBgLayerOffsets((prev) => [prev[0], value, prev[2]]), "px"))}
            </>
          )}
        </div>
        <div className="button-row export-row">
          <button className="btn primary" onClick={exportAllFrames}>Export frames</button>
          <button className="btn ghost" onClick={exportSettingsJson}>Export settings</button>
          <button className="btn ghost" onClick={() => setTweaksOpen(true)}>Open tweaks panel</button>
        </div>
      </section>
    </div>
  );

  const renderCanvasStage = () => {
    if (stageId === "character") return renderCharacterStage();
    if (stageId === "sandbox") return renderSandboxStage();
    return renderSpriteStage();
  };

  const renderPipelineConsole = () => (
    <section className={`pipeline-console ${pipelineStatus} ${pipelineBusy ? "busy" : ""}`}>
      <div className="console-top">
        <div>
          <span className="crumb">Pipeline console</span>
          <h3>{pipelineBusy ? "Running" : pipelineStatus === "complete" ? "Complete" : pipelineStatus === "error" ? "Needs attention" : "Standing by"}</h3>
        </div>
        <div className="console-summary">
          {pipelineBusy && <span className="phos-loader" />}
          <b>{pipelineSummary}</b>
          {spriteGenerationProgress?.currentLabel && <em>current: {spriteGenerationProgress.currentLabel}</em>}
        </div>
        {pipelineAdvanceTarget && !pipelineBusy && (
          <button className="btn primary" onClick={() => {
            selectStage(pipelineAdvanceTarget);
            setPipelineAdvanceTarget(null);
          }}>
            {pipelineAdvanceTarget === "frames"
              ? "Perform slices"
              : pipelineAdvanceTarget === "sandbox"
              ? "Open sandbox"
              : `Advance to ${stages.find((stage) => stage.id === pipelineAdvanceTarget)?.name || "next step"}`}
          </button>
        )}
      </div>

      <div className="pipeline-timeline" aria-label="Pipeline stage timeline">
        {pipelineProgressItems.map((item) => (
          <button
            key={item.label}
            className={`timeline-node ${item.status}`}
            onClick={() => selectStage(item.stageId)}
            title={`${item.label}: ${item.tooltip}`}
          >
            <span>{item.label}</span>
            <i style={{ width: `${item.total > 0 ? Math.min(100, (item.completed / item.total) * 100) : 0}%` }} />
          </button>
        ))}
      </div>

      <div className="console-progress">
        {pipelineProgressItems.map((item) => (
          <button key={item.label} className={`console-step ${item.status}`} onClick={() => selectStage(item.stageId)} title={item.tooltip}>
            <i />
            <span>{item.label}</span>
            <em>{item.detail}</em>
            <b className="mini-progress"><u style={{ width: `${item.total > 0 ? Math.min(100, (item.completed / item.total) * 100) : 0}%` }} /></b>
          </button>
        ))}
      </div>

      <div className="console-log-head">
        <span>Pipeline activity log</span>
        <button className={`btn ghost mini ${autoScrollPipelineLog ? "on" : ""}`} onClick={() => setAutoScrollPipelineLog((value) => !value)}>
          Auto-scroll {autoScrollPipelineLog ? "on" : "off"}
        </button>
      </div>
      <div
        ref={pipelineLogRef}
        className="console-log"
        aria-label="Pipeline activity log"
        onWheel={() => setAutoScrollPipelineLog(false)}
        onPointerDown={() => setAutoScrollPipelineLog(false)}
      >
        {pipelineLogs.length ? (
          pipelineLogs.map((entry) => (
            <div key={entry.id} className={`log-line ${entry.level}`}>
              <time>{entry.time}</time>
              <span>{entry.message}</span>
              {entry.detail && <em>{entry.detail}</em>}
            </div>
          ))
        ) : (
          <div className="log-empty">
            API calls, cache writes, generation progress, and errors will appear here while the pipeline runs.
          </div>
        )}
      </div>
    </section>
  );

  const renderInspector = () => (
    <aside className="inspect">
      {section("generation", "Generation", (
        <>
          {field("Model", (
            <select className="studio-input" value={imageModel} onChange={(event) => setImageModel(event.target.value as ImageModel)}>
              <option value="nano-banana-pro">Nano Banana Pro</option>
              <option value="gpt-image-2">GPT Image 2</option>
            </select>
          ), costEstimate ? `~${formatCost(costEstimate.perImage)}` : undefined)}
          {imageModel === "gpt-image-2" && (
            <div className="seg">
              {(["low", "medium", "high"] as const).map((quality) => <button key={quality} className={gptImageQuality === quality ? "on" : ""} onClick={() => setGptImageQuality(quality)}>{quality}</button>)}
            </div>
          )}
          {field("Attack modifier", <input className="studio-input" value={attackPromptModifier} onChange={(event) => setAttackPromptModifier(event.target.value)} placeholder="ice slash, web shot..." />)}
        </>
      ))}
      {section("style", stageId === "character" ? "Character style" : "Sheet config", (
        <>
          {stageId === "character" ? (
            <>
              {field("Chosen", <input className="studio-input" readOnly value={selectedCandidate?.styleLabel || VISUAL_STYLES.find((style) => style.id === visualStyleId)?.label || visualStyleId} />)}
              {checkbox(Boolean(styleSteeringPrompt.trim()), (checked) => {
                if (!checked) setStyleSteeringPrompt("");
                if (checked && !styleSteeringPrompt.trim()) setStyleSteeringPrompt("preserve the source identity while applying each selected visual style");
              }, "Style steering note active")}
              {field("Style steering", (
                <textarea
                  className="studio-textarea compact"
                  value={styleSteeringPrompt}
                  onChange={(event) => setStyleSteeringPrompt(event.target.value)}
                  placeholder="Optional. Applied to every selected candidate. Example: preserve round eyes and cloak shape; add stronger rim lighting."
                />
              ), "all candidates")}
              {checkbox(selectedVisualStyleIds.includes("custom"), (checked) => {
                if (checked) setSelectedVisualStyleIds((prev) => Array.from(new Set([...prev, "custom" as VisualStyleId])));
                else setSelectedVisualStyleIds((prev) => prev.filter((id) => id !== "custom"));
              }, "Custom style candidate")}
              {field("Custom style candidate", (
                <textarea
                  className={`studio-textarea compact ${selectedVisualStyleIds.includes("custom") && !customVisualStyle.trim() ? "invalid" : ""}`}
                  value={customVisualStyle}
                  onChange={(event) => setCustomVisualStyle(event.target.value)}
                  placeholder="Required for custom candidate. Example: low-poly toy sculpt with thick ink outlines and chalky edge highlights."
                />
              ), selectedVisualStyleIds.includes("custom") ? "required" : undefined)}
            </>
          ) : (
            <>
              {field("Columns", <input className="studio-input" type="number" min={1} max={12} value={activeSheetData.gridCols} onChange={(event) => activeSheetData.setGridCols(Number(event.target.value))} />)}
              {field("Rows", <input className="studio-input" type="number" min={1} max={12} value={activeSheetData.gridRows} onChange={(event) => activeSheetData.setGridRows(Number(event.target.value))} />)}
              <div className="button-row">
                <button className="btn ghost" onClick={() => autoGridActiveSheet()}>Auto grid</button>
                <button className="btn ghost" onClick={() => addSlice("x")}>+ vertical</button>
                <button className="btn ghost" onClick={() => addSlice("y")}>+ horizontal</button>
                <button className="btn ghost" onClick={() => removeSlice("x")}>- vertical</button>
                <button className="btn ghost" onClick={() => removeSlice("y")}>- horizontal</button>
              </div>
              <button className="btn primary" onClick={removeBackground} disabled={isRemovingBg || !activeSheetData.sheetUrl}>{isRemovingBg && <span className="phos-loader" />}Remove backgrounds</button>
            </>
          )}
        </>
      ))}
      {gameMode === "isometric" && section("rig", "Isometric rig", (
        <>
          <div className="seg">
            {(["4-way", "8-way"] as const).map((mode) => <button key={mode} className={isoMovementMode === mode ? "on" : ""} onClick={() => setIsoMovementMode(mode)}>{mode}</button>)}
          </div>
          {checkbox(isoIncludeJump, setIsoIncludeJump, "Include jump")}
          {checkbox(isoIncludeAttack, setIsoIncludeAttack, "Include attack")}
          {checkbox(isoIncludeIdle, setIsoIncludeIdle, "Include idle")}
          {field("Isometric rig prompt note", (
            <textarea
              className="studio-textarea compact"
              value={promptEnhancement}
              onChange={(event) => setPromptEnhancement(event.target.value)}
              placeholder="Optional. Sent only with isometric sprite generation; leave empty to omit."
            />
          ), "iso only")}
          {field("Map scale", slider(isometricMapScale, 0.5, 3, 0.05, setIsometricMapScale, "x"))}
        </>
      ))}
      {section("session", "Session", (
        <>
          <div className="session-readout">
            <span>id <b>{sessionShort}</b></span>
            <span>cache <b>{cacheInfo?.files.length || 0} files</b></span>
            <span>spent <b>{formatCost(displayedCost)}</b></span>
          </div>
          <div className="button-row">
            <button className="btn ghost" onClick={refreshCacheInfo}>Refresh cache</button>
            <button className="btn ghost" onClick={clearCacheDir}>Purge</button>
          </div>
          <button className="btn" onClick={() => {
            setGenerationSessionId(`session-${Date.now()}`);
            setCompletedSteps(new Set());
            selectStage("character");
          }}>New session</button>
        </>
      ))}
    </aside>
  );

  return (
    <main
      className="studio-app"
      data-theme={themeId}
      data-font={effectiveFontId}
      ref={containerRef}
      onMouseMove={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        setCursorCoords({ x: Math.round(event.clientX - rect.left), y: Math.round(event.clientY - rect.top) });
      }}
    >
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">{Array.from({ length: 16 }).map((_, index) => <i key={index} />)}</div>
          <div className="brand-name">ssgen<small>/ studio</small></div>
        </div>
        <div className="mode-switch">
          <button className={gameMode === "side-scroller" ? "on" : ""} onClick={() => setGameMode("side-scroller")}><span className="dot" />Side-scroller</button>
          <button className={gameMode === "isometric" ? "on" : ""} onClick={() => setGameMode("isometric")}><span className="dot" />Isometric . RPG</button>
        </div>
        <div className="top-spacer" />
        <div className="top-metrics">
          <span><b>frames</b>{totalFrames || 32}</span>
          <span><b>sheets</b>{readySheetCount}/{requiredSheetCount}</span>
          <span><b>next call</b>{costEstimate ? `~${formatCost(costEstimate.perImage)}` : "~$0.08"}</span>
        </div>
        <button className="btn ghost" onClick={() => setThemeOpen((open) => !open)}>Theme</button>
        <button className="btn ghost" onClick={() => setTweaksOpen((open) => !open)}>Tweaks</button>
        <button className="btn ghost" onClick={exportAllFrames}>Export <kbd>Cmd+E</kbd></button>
        <button className="btn primary" onClick={runPipeline} disabled={isGeneratingCharacter || isGeneratingSpriteSheet || isRemovingBg}>
          {(isGeneratingCharacter || isGeneratingSpriteSheet || isRemovingBg) && <span className="phos-loader" />}
          {pipelineBusy ? "Running pipeline" : nextPipelineAction} <kbd>Cmd+Enter</kbd>
        </button>
      </header>

      <aside className="rail">
        <section className="rail-section">
          <div className="rail-title"><span>Pipeline</span><b>{stages.filter((stage) => stage.done).length}/{stages.length}</b></div>
          <div className="stage-list">
            <div className="pipeline-track" />
            {stages.map((stage, index) => (
              <button key={stage.id} className={`stage ${stageId === stage.id ? "current" : ""} ${stage.done ? "done" : ""}`} onClick={() => selectStage(stage.id)}>
                <span className="stage-num">{stage.done ? "✓" : String(index + 1).padStart(2, "0")}</span>
                <span className="stage-body"><b>{stage.name}</b><em>{stage.hint}</em></span>
                <span className="stage-meta">{stage.meta}</span>
              </button>
            ))}
          </div>
        </section>
        <section className="rail-section">
          <div className="rail-title"><span>Budget</span><b>{budgetSource === "fal" ? "fal credits" : "manual"}</b></div>
          <div className="cost-meter">
            <div><span className="cost-num">{formatCost(displayedCost)}</span><span className="cost-budget"> / {formatCost(budgetLimit || 0)}</span></div>
            <div className="cost-bar"><i style={{ width: `${budgetLimit > 0 ? Math.min(100, (displayedCost / budgetLimit) * 100) : 0}%` }} /></div>
            <p><span>character x {characterCandidateCount}</span><b>{formatCost(characterCandidateCost)}</b></p>
            <p><span>sheets x {readySheetCount}</span><b>{formatCost(readySheetCount * perImageEstimate)}</b></p>
            <p><span>cut-outs x {removedSheetCount}</span><b>{formatCost(removedSheetCount * 0.02)}</b></p>
            <div className="budget-controls">
              <div className="seg mini-seg">
                <button className={budgetSource === "manual" ? "on" : ""} onClick={() => setBudgetSource("manual")}>manual</button>
                <button className={budgetSource === "fal" ? "on" : ""} onClick={refreshFalBilling}>fal</button>
              </div>
              <input
                className="budget-input"
                type="number"
                min={0}
                step={0.5}
                value={manualBudget}
                onChange={(event) => setManualBudget(Math.max(0, Number(event.target.value) || 0))}
                title="Manual budget limit"
              />
            </div>
            {budgetStatus && <p className="budget-note"><span>{budgetStatus}</span></p>}
          </div>
        </section>
        <section className="rail-section">
          <div className="rail-title"><span>Assets</span><b>{readySheetCount + (characterImageUrl ? 1 : 0)}/5</b></div>
          <div className="rail-asset-list">
            {[
              ["character", Boolean(characterImageUrl)],
              ["walk.png", Boolean(walkSpriteSheetUrl)],
              ["jump.png", Boolean(jumpSpriteSheetUrl)],
              ["attack.png", Boolean(attackSpriteSheetUrl)],
              ["idle.png", Boolean(idleSpriteSheetUrl)],
              ["frames.zip", totalFrames > 0],
            ].map(([label, ready]) => (
              <span key={String(label)} className={`asset-pill ${ready ? "ok" : ""}`}><i />{label}</span>
            ))}
          </div>
        </section>
      </aside>

      <section className="canvas">
        <div className="canvas-head">
          <div className="ctabs">
            {stageTabs.map((tab) => <button key={tab.id} className={activeCanvasTab === tab.id ? "on" : ""} onClick={() => setActiveCanvasTab(tab.id)}><span>{tab.num}</span>{tab.label}</button>)}
          </div>
          <div className="viewport-tools">
            {["grid", "crop", "layers", "map", "eye", "..."].map((tool) => <button key={tool} title={tool}>{tool}</button>)}
          </div>
        </div>
        <div className="canvas-body">
          {error && <div className="studio-error"><b>Pipeline error</b><span>{error}</span><button onClick={() => setError(null)}>close</button></div>}
          <div className="stage-shell">
            <div className="section-h stage-heading">
              <span className="crumb">{String(STEP_FROM_STAGE[stageId]).padStart(2, "0")} . {stageCrumb?.name}</span>
            </div>
            {renderCanvasStage()}
          </div>
          {renderPipelineConsole()}
        </div>
      </section>

      {renderInspector()}

      <footer className="statusbar">
        <span><i className="pd ok pulse" /> connected . fal.ai</span>
        <span>session <b>{sessionShort}</b></span>
        <span>model <b>{imageModel}{imageModel === "gpt-image-2" ? `:${gptImageQuality}` : ""}</b></span>
        <span>cache <b>{cacheInfo?.files.length || 0} files . {cacheSizeLabel}</b></span>
        <em />
        <span>mode <b>{gameMode}</b></span>
        <span>cursor <b>{String(cursorCoords.x).padStart(3, "0")},{String(cursorCoords.y).padStart(3, "0")}</b></span>
        <span><b>{formatCost(displayedCost)}</b> spent</span>
      </footer>

      {tweaksOpen && (
        <aside className="tweaks-panel">
          <div className="tweaks-head"><b>Tweaks</b><button onClick={() => setTweaksOpen(false)}>x</button></div>
          {field("FPS", slider(fps, 2, 24, 1, setFps, "fps"))}
          {field("Background mode", (
            <div className="seg">
              {(["default", "custom"] as const).map((mode) => <button key={mode} className={backgroundMode === mode ? "on" : ""} onClick={() => setBackgroundMode(mode)}>{mode}</button>)}
            </div>
          ))}
          {field("Layer 1", slider(customBgLayerOffsets[0], -200, 200, 1, (value) => setCustomBgLayerOffsets((prev) => [value, prev[1], prev[2]]), "px"))}
          {field("Layer 2", slider(customBgLayerOffsets[1], -200, 200, 1, (value) => setCustomBgLayerOffsets((prev) => [prev[0], value, prev[2]]), "px"))}
          {field("Layer 3", slider(customBgLayerOffsets[2], -200, 200, 1, (value) => setCustomBgLayerOffsets((prev) => [prev[0], prev[1], value]), "px"))}
          {field("Attack scale", slider(sideScrollerScales.attack, 0.5, 2.5, 0.05, (value) => setSideScrollerScales((prev) => ({ ...prev, attack: value })), "x"))}
        </aside>
      )}

      {themeOpen && (
        <aside className="theme-panel">
          <div className="tweaks-head"><b>Theme</b><button onClick={() => setThemeOpen(false)}>x</button></div>
          {field("Dark style", (
            <div className="theme-grid">
              {THEME_OPTIONS.map((theme) => (
                <button key={theme.id} className={`theme-choice ${themeId === theme.id ? "on" : ""}`} data-theme-swatch={theme.id} onClick={() => setThemeId(theme.id)}>
                  <i />
                  <span>{theme.label}</span>
                  <em>{FONT_OPTIONS.find((font) => font.id === theme.defaultFont)?.label}</em>
                </button>
              ))}
            </div>
          ))}
          {checkbox(fontOverrideEnabled, setFontOverrideEnabled, "Override theme font")}
          {field("Font", (
            <select className="studio-input" value={fontId} onChange={(event) => setFontId(event.target.value as FontId)} disabled={!fontOverrideEnabled}>
              {FONT_OPTIONS.map((font) => <option key={font.id} value={font.id}>{font.label}</option>)}
            </select>
          ), fontOverrideEnabled ? "custom" : `theme: ${FONT_OPTIONS.find((font) => font.id === activeTheme.defaultFont)?.label}`)}
        </aside>
      )}

      {stylePreview && (
        <button className="lightbox" onClick={() => setStylePreview(null)}>
          <img src={stylePreview.src} alt={`${stylePreview.label} enlarged example`} />
          <span>{stylePreview.label}</span>
        </button>
      )}

      {sheetPreviewModal && (
        <button className="lightbox" onClick={() => setSheetPreviewModal(null)}>
          <img src={sheetPreviewModal.src} alt={`${sheetPreviewModal.label} enlarged sheet`} />
          <span>{sheetPreviewModal.label}</span>
        </button>
      )}

      {floatingPreview && (
        <div className="floating-preview" style={{ left: Math.max(16, floatingPreview.x + 24), top: Math.max(16, floatingPreview.y + 24) }}>
          <img src={floatingPreview.src} alt={floatingPreview.label} />
          <b>{floatingPreview.label}</b>
        </div>
      )}

      {showCancelGenerationConfirm && (
        <div className="modal-backdrop" onClick={() => setShowCancelGenerationConfirm(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <h3>Cancel remaining generations?</h3>
            <p>Completed sheets will stay available and the queued requests will stop.</p>
            <div className="button-row">
              <button className="btn ghost" onClick={() => setShowCancelGenerationConfirm(false)}>No</button>
              <button className="btn danger" onClick={cancelSpriteGeneration}>Yes</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );

}
