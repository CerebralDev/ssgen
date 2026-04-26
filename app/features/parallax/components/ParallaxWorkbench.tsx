"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import Link from "next/link";
import {
  Bell,
  Circle,
  CircleCheck,
  CircleX,
  Clipboard,
  Copy,
  Download,
  FileJson,
  FolderOpen,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Loader2,
  Minimize2,
  Palette,
  Play,
  RotateCcw,
  Save,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { SharedStudioStatus, publishStudioActivity } from "../../../components/SharedStudioStatus";
import {
  MODEL_OPTIONS,
  PROVIDER_OPTIONS,
  defaultModelForProvider,
  supportsQuality,
  type GptImageQuality,
  type ImageModel,
  type ProviderId,
} from "../../../lib/provider-config";
import {
  SS_GEN_STORAGE_KEYS,
  STUDIO_FONT_OPTIONS,
  STUDIO_THEME_OPTIONS,
  isStudioFontId,
  isStudioThemeId,
  type StudioFontId,
  type StudioThemeId,
} from "../../../lib/studio-preferences";
import {
  PARALLAX_BIOMES,
  PARALLAX_MOODS,
  PARALLAX_STYLE_LABELS,
  cloneDefaultParallaxLayers,
  createDefaultParallaxProject,
} from "../defaults";
import { buildParallaxPrompt } from "../prompts/buildParallaxPrompt";
import { buildParallaxManifest, parallaxLayerFilename } from "../utils/buildParallaxManifest";
import type {
  BuiltParallaxPrompt,
  ParallaxArtStyle,
  ParallaxLayerKind,
  ParallaxLayerSpec,
  ParallaxPromptMode,
  ParallaxProjectConfig,
} from "../types";
import { ParallaxPlayground } from "./ParallaxPlayground";
import { TransparencyEditor } from "./TransparencyEditor";

type LogLevel = "info" | "success" | "warn" | "error";
type RegenerateMode = "fresh" | "tweakExisting";
type SettingsTab = "filepaths" | "preferences" | "models";
type ActiveTarget = "concept" | "layer";
type ProviderKeyTestState = "untested" | "pending" | "passed" | "failed";

interface ProviderKeyTestResult {
  state: ProviderKeyTestState;
  message: string;
}

interface PipelineLogEntry {
  id: string;
  at: string;
  level: LogLevel;
  message: string;
  detail?: string;
}

interface CachedFile {
  name: string;
  relativePath: string;
  size: number;
  modifiedAt: string;
}

interface ProviderKeyStatus {
  configured: boolean;
  source?: string;
  masked?: string | null;
}

const ART_STYLE_OPTIONS = Object.entries(PARALLAX_STYLE_LABELS) as Array<[ParallaxArtStyle, string]>;
const LAYER_KIND_OPTIONS: ParallaxLayerKind[] = [
  "sky",
  "far_background",
  "distant_background",
  "midground",
  "near_background",
  "foreground",
  "atmosphere_overlay",
  "animated_accent",
  "custom",
];
const STORAGE_KEYS = SS_GEN_STORAGE_KEYS;

function normalizeList(value: string) {
  return value.split(/\n|,/).map((item) => item.trim()).filter(Boolean);
}

function listText(items: string[]) {
  return items.join("\n");
}

function downloadText(filename: string, text: string, type = "application/json") {
  const blob = new Blob([text], { type });
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function referenceUrls(config: ParallaxProjectConfig) {
  return [
    config.references.conceptReferenceUrl,
    config.references.styleReferenceUrl,
    config.references.paletteReferenceUrl,
  ].filter((value): value is string => Boolean(value?.trim()));
}

function aspectDimensions(aspectRatio: ParallaxProjectConfig["aspectRatio"]) {
  if (aspectRatio === "16:9") return { width: 1920, height: 1080 };
  if (aspectRatio === "4:1") return { width: 4096, height: 1024 };
  return { width: 3072, height: 1024 };
}

function normalizeLayers(layers: ParallaxLayerSpec[]) {
  return layers.map((layer, index) => ({
    ...layer,
    order: index,
    zIndex: index * 10,
    visible: layer.visible ?? true,
    yOffset: layer.yOffset ?? 0,
    scale: layer.scale ?? 1,
    tileHorizontal: layer.tileHorizontal ?? layer.seamlessHorizontal ?? true,
    tileOverlapPercent: layer.tileOverlapPercent ?? 0,
    tileOverlapSide: layer.tileOverlapSide ?? "right",
  }));
}

function isImageFile(file: CachedFile) {
  return /\.(png|webp|jpe?g)$/i.test(file.name);
}

function projectPayload(config: ParallaxProjectConfig, conceptImageUrl: string | null, prompts: Array<{ layerId?: string; mode: ParallaxPromptMode; prompt: string; negativePrompt?: string }>) {
  return {
    version: 1,
    assetType: "parallax_background_project",
    config,
    conceptImageUrl,
    prompts,
    savedAt: new Date().toISOString(),
  };
}

function layerStateLabel(layer: ParallaxLayerSpec) {
  if (layer.status === "error") return "error";
  if (layer.status === "queued") return "queued";
  if (layer.status === "generating") return "generating";
  if (layer.status === "cleaning") return "cleaning";
  if (layer.status === "processing") return "processing";
  if (layer.imageUrl) return layer.source === "processed" ? "processed" : "generated";
  return "empty";
}

function statusDotState(layer: ParallaxLayerSpec) {
  if (layer.status === "error") return "error";
  if (layer.status === "queued") return "queued";
  if (layer.status === "generating" || layer.status === "cleaning" || layer.status === "processing") return "generating";
  if (layer.imageUrl || layer.status === "complete") return "complete";
  return "empty";
}

function providerLabel(providerId: ProviderId) {
  return PROVIDER_OPTIONS.find((option) => option.id === providerId)?.label || providerId;
}

function loadImageElement(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Unable to load image for canvas processing."));
    image.src = src;
  });
}

function removeMatteAndCheckerboard(imageData: ImageData, transparent: boolean) {
  if (!transparent) return "opaque layer normalized";
  const { data, width, height } = imageData;
  const cornerSamples = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
    [Math.floor(width / 2), 0],
    [Math.floor(width / 2), height - 1],
  ];
  const matte = cornerSamples.reduce((acc, [x, y]) => {
    const index = (y * width + x) * 4;
    acc.r += data[index];
    acc.g += data[index + 1];
    acc.b += data[index + 2];
    return acc;
  }, { r: 0, g: 0, b: 0 });
  matte.r /= cornerSamples.length;
  matte.g /= cornerSamples.length;
  matte.b /= cornerSamples.length;

  let removed = 0;
  for (let index = 0; index < data.length; index += 4) {
    const r = data[index];
    const g = data[index + 1];
    const b = data[index + 2];
    const a = data[index + 3];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const matteDistance = Math.abs(r - matte.r) + Math.abs(g - matte.g) + Math.abs(b - matte.b);
    const looksLikeNeutralChecker = max - min < 18 && ((max > 186 && min > 166) || (max > 102 && max < 178 && min > 90));
    if (a > 0 && (looksLikeNeutralChecker || matteDistance < 74)) {
      data[index + 3] = 0;
      removed += 1;
    } else if (a > 0 && a < 245) {
      data[index + 3] = Math.max(0, a - 12);
    }
  }
  const percent = ((removed / (width * height)) * 100).toFixed(1);
  return `normalized ${width}x${height}; removed about ${percent}% matte/checker pixels`;
}

export function ParallaxWorkbench() {
  const [config, setConfig] = useState<ParallaxProjectConfig>(() => createDefaultParallaxProject());
  const [activeTarget, setActiveTarget] = useState<ActiveTarget>("concept");
  const [selectedLayerId, setSelectedLayerId] = useState("midground");
  const [selectedLayerIds, setSelectedLayerIds] = useState<string[]>(["midground"]);
  const [dragLayerId, setDragLayerId] = useState<string | null>(null);
  const [promptMode, setPromptMode] = useState<ParallaxPromptMode>("concept");
  const [provider, setProvider] = useState<ProviderId>("fal");
  const [imageModel, setImageModel] = useState<ImageModel>("nano-banana-pro");
  const [gptImageQuality, setGptImageQuality] = useState<GptImageQuality>("high");
  const [conceptImageUrl, setConceptImageUrl] = useState<string | null>(null);
  const [status, setStatus] = useState("Ready");
  const [busyMode, setBusyMode] = useState<string | null>(null);
  const [lastPrompts, setLastPrompts] = useState<Array<{ layerId?: string; mode: ParallaxPromptMode; prompt: string; negativePrompt?: string }>>([]);
  const [pipelineLogs, setPipelineLogs] = useState<PipelineLogEntry[]>([]);
  const [autoScrollLog, setAutoScrollLog] = useState(true);
  const [consoleDocked, setConsoleDocked] = useState(false);
  const [completionAlertsEnabled, setCompletionAlertsEnabled] = useState(true);
  const [completionSoundEnabled, setCompletionSoundEnabled] = useState(true);
  const [completionNotice, setCompletionNotice] = useState<string | null>(null);
  const [themeId, setThemeId] = useState<StudioThemeId>("cyan");
  const [fontId, setFontId] = useState<StudioFontId>("inter");
  const [fontOverrideEnabled, setFontOverrideEnabled] = useState(false);
  const [fontScale, setFontScale] = useState(1);
  const [primaryFontColor, setPrimaryFontColor] = useState("oklch(0.97 0.004 265)");
  const [mutedFontColor, setMutedFontColor] = useState("oklch(0.72 0.02 225)");
  const [themeOpen, setThemeOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("filepaths");
  const [highlightProvider, setHighlightProvider] = useState<ProviderId | null>(null);
  const [assetBrowserOpen, setAssetBrowserOpen] = useState(false);
  const [cacheFiles, setCacheFiles] = useState<CachedFile[]>([]);
  const [cacheDir, setCacheDir] = useState("");
  const [cacheDirInput, setCacheDirInput] = useState("");
  const [defaultSaveLocation, setDefaultSaveLocation] = useState("");
  const [providerKeys, setProviderKeys] = useState<Record<ProviderId, string>>({ fal: "", openai: "" });
  const [providerKeyStatus, setProviderKeyStatus] = useState<Record<ProviderId, ProviderKeyStatus>>({
    fal: { configured: false },
    openai: { configured: false },
  });
  const [providerKeyTests, setProviderKeyTests] = useState<Record<ProviderId, ProviderKeyTestResult>>({
    fal: { state: "untested", message: "untested" },
    openai: { state: "untested", message: "untested" },
  });
  const [providerKeyMessage, setProviderKeyMessage] = useState("");
  const [regenerateMode, setRegenerateMode] = useState<RegenerateMode>("fresh");
  const [regenerateGuidance, setRegenerateGuidance] = useState("");
  const [seamGuidance, setSeamGuidance] = useState("");
  const [promptEditable, setPromptEditable] = useState(false);
  const [promptOverride, setPromptOverride] = useState("");
  const [showGroundLine, setShowGroundLine] = useState(true);
  const [editingTransparencyLayerId, setEditingTransparencyLayerId] = useState<string | null>(null);
  const projectInputRef = useRef<HTMLInputElement | null>(null);
  const layerImageInputRef = useRef<HTMLInputElement | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);

  const selectedLayer = config.layers.find((layer) => layer.id === selectedLayerId) || config.layers[0];
  const activeTheme = STUDIO_THEME_OPTIONS.find((theme) => theme.id === themeId) || STUDIO_THEME_OPTIONS[0];
  const effectiveFontId = fontOverrideEnabled ? fontId : activeTheme.defaultFont;
  const activeModelOptions = MODEL_OPTIONS[provider];
  const modelSupportsQuality = supportsQuality(provider, imageModel);
  const effectiveSelectedLayerIds = selectedLayerIds.length ? selectedLayerIds : [selectedLayer.id];
  const readyCount = config.layers.filter((layer) => layer.imageUrl).length;
  const imageFiles = cacheFiles.filter(isImageFile).sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  const editedLayer = editingTransparencyLayerId ? config.layers.find((layer) => layer.id === editingTransparencyLayerId) : null;
  const activeProviderOption = PROVIDER_OPTIONS.find((option) => option.id === provider) || PROVIDER_OPTIONS[0];
  const selectedProviderModelLabel = activeModelOptions.find((option) => option.id === imageModel)?.label || imageModel;
  const providerConfigured = Boolean(providerKeyStatus[provider]?.configured);
  const generationButtonLabel = activeTarget === "concept" ? "Generate Concept" : "Generate selected";
  const builtPrompt = useMemo(() => buildParallaxPrompt({
    mode: promptMode,
    config,
    selectedLayerId,
    variantInstructions: promptMode === "seamlessFix" ? seamGuidance : regenerateGuidance,
    regenerateMode,
  }), [config, promptMode, selectedLayerId, seamGuidance, regenerateGuidance, regenerateMode]);
  useEffect(() => {
    if (!autoScrollLog || !logRef.current) return;
    logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [pipelineLogs, autoScrollLog]);

  useEffect(() => {
    refreshProviderKeyStatus();
    refreshCacheInfo();
    const savedTheme = window.localStorage.getItem(STORAGE_KEYS.theme);
    if (isStudioThemeId(savedTheme)) setThemeId(savedTheme);
    const savedFont = window.localStorage.getItem(STORAGE_KEYS.font);
    if (isStudioFontId(savedFont)) setFontId(savedFont);
    setFontOverrideEnabled(window.localStorage.getItem(STORAGE_KEYS.fontOverride) === "true");
    const savedFontScale = Number(window.localStorage.getItem(STORAGE_KEYS.fontScale));
    if (Number.isFinite(savedFontScale) && savedFontScale >= 0.85 && savedFontScale <= 1.35) setFontScale(savedFontScale);
    const savedPrimary = window.localStorage.getItem(STORAGE_KEYS.primaryFontColor);
    if (savedPrimary) setPrimaryFontColor(savedPrimary);
    const savedMuted = window.localStorage.getItem(STORAGE_KEYS.mutedFontColor);
    if (savedMuted) setMutedFontColor(savedMuted);
    const savedProvider = window.localStorage.getItem(STORAGE_KEYS.imageProvider);
    if (savedProvider === "fal" || savedProvider === "openai") {
      setProvider(savedProvider);
      const savedModel = window.localStorage.getItem(STORAGE_KEYS.imageModel);
      const model = MODEL_OPTIONS[savedProvider].some((option) => option.id === savedModel)
        ? (savedModel as ImageModel)
        : defaultModelForProvider(savedProvider);
      setImageModel(model);
    }
    setDefaultSaveLocation(window.localStorage.getItem(STORAGE_KEYS.defaultSaveLocation) || "");
    setCompletionAlertsEnabled(window.localStorage.getItem(STORAGE_KEYS.completionAlerts) !== "false");
    setCompletionSoundEnabled(window.localStorage.getItem(STORAGE_KEYS.completionSound) !== "false");
  }, []);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.theme, themeId);
  }, [themeId]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.font, fontId);
  }, [fontId]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.fontOverride, String(fontOverrideEnabled));
  }, [fontOverrideEnabled]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.fontScale, String(fontScale));
  }, [fontScale]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.primaryFontColor, primaryFontColor);
  }, [primaryFontColor]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.mutedFontColor, mutedFontColor);
  }, [mutedFontColor]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.imageProvider, provider);
    window.localStorage.setItem(STORAGE_KEYS.imageModel, imageModel);
  }, [provider, imageModel]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.defaultSaveLocation, defaultSaveLocation);
  }, [defaultSaveLocation]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.completionAlerts, String(completionAlertsEnabled));
  }, [completionAlertsEnabled]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.completionSound, String(completionSoundEnabled));
  }, [completionSoundEnabled]);

  useEffect(() => {
    if (!promptEditable) setPromptOverride(builtPrompt.prompt);
  }, [builtPrompt.prompt, promptEditable]);

  const addLog = (message: string, level: LogLevel = "info", detail?: string) => {
    setPipelineLogs((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, at: new Date().toLocaleTimeString(), level, message, detail },
    ].slice(-160));
  };

  const showCompletion = (message: string) => {
    if (!completionAlertsEnabled) return;
    setCompletionNotice(message);
    publishStudioActivity({
      id: `parallax-complete-${Date.now()}`,
      area: "parallax",
      title: message,
      detail: `${readyCount}/${config.layers.length} layers ready`,
      state: "complete",
      href: "/parallax",
      pulse: true,
    });
    window.setTimeout(() => setCompletionNotice(null), 2200);
  };

  useEffect(() => {
    publishStudioActivity({
      id: "parallax-active-run",
      area: "parallax",
      title: busyMode ? status : "Parallax workbench idle",
      detail: `${readyCount}/${config.layers.length} layers ready`,
      state: busyMode ? "running" : readyCount ? "info" : "complete",
      href: "/parallax",
      pulse: false,
    });
  }, [busyMode, status, readyCount, config.layers.length]);

  const openSettings = (tab: SettingsTab = "filepaths", providerToHighlight?: ProviderId) => {
    setSettingsTab(tab);
    setHighlightProvider(providerToHighlight || null);
    setSettingsOpen(true);
  };

  const applyTheme = (nextTheme: StudioThemeId) => {
    setThemeId(nextTheme);
    if (nextTheme === "blind-me" || nextTheme === "paper-dawn") {
      setPrimaryFontColor("#17202a");
      setMutedFontColor("#5d6672");
    } else {
      setPrimaryFontColor("oklch(0.97 0.004 265)");
      setMutedFontColor("oklch(0.72 0.02 225)");
    }
  };

  const runPrimaryGeneration = () => {
    if (activeTarget === "concept") return generateConcept();
    return generateLayerBatch(effectiveSelectedLayerIds);
  };

  const setConfigField = <K extends keyof ParallaxProjectConfig>(field: K, value: ParallaxProjectConfig[K]) => {
    setConfig((prev) => ({ ...prev, [field]: value }));
  };

  const setReferenceField = (field: keyof ParallaxProjectConfig["references"], value: string) => {
    setConfig((prev) => ({ ...prev, references: { ...prev.references, [field]: value } }));
  };

  const updateLayer = (layerId: string, patch: Partial<ParallaxLayerSpec>) => {
    setConfig((prev) => ({
      ...prev,
      layers: prev.layers.map((layer) => (layer.id === layerId ? { ...layer, ...patch } : layer)),
    }));
  };

  const updateSelectedLayers = (patch: Partial<ParallaxLayerSpec>) => {
    effectiveSelectedLayerIds.forEach((layerId) => updateLayer(layerId, patch));
  };

  const replaceLayerCount = (count: number) => {
    const layerCount = Math.max(1, Math.min(7, Math.round(count)));
    setConfig((prev) => ({ ...prev, layerCount, layers: cloneDefaultParallaxLayers(layerCount) }));
    setSelectedLayerId("sky");
    setSelectedLayerIds(["sky"]);
  };

  const setAspectRatio = (aspectRatio: ParallaxProjectConfig["aspectRatio"]) => {
    const dims = aspectDimensions(aspectRatio);
    setConfig((prev) => ({ ...prev, aspectRatio, ...dims }));
  };

  const toggleLayerSelected = (layerId: string) => {
    setSelectedLayerIds((prev) => prev.includes(layerId) ? prev.filter((id) => id !== layerId) : [...prev, layerId]);
  };

  const selectLayer = (layerId: string, append = false) => {
    setActiveTarget("layer");
    setSelectedLayerId(layerId);
    setPromptMode("singleLayer");
    if (!append) setSelectedLayerIds([layerId]);
  };

  const selectConceptLayer = () => {
    setActiveTarget("concept");
    setPromptMode("concept");
  };

  const reorderLayer = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    setConfig((prev) => {
      const layers = prev.layers.slice().sort((a, b) => a.order - b.order);
      const fromIndex = layers.findIndex((layer) => layer.id === fromId);
      const toIndex = layers.findIndex((layer) => layer.id === toId);
      if (fromIndex < 0 || toIndex < 0) return prev;
      const [moved] = layers.splice(fromIndex, 1);
      layers.splice(toIndex, 0, moved);
      return { ...prev, layers: normalizeLayers(layers) };
    });
  };

  const moveLayer = (layerId: string, direction: -1 | 1) => {
    const sorted = config.layers.slice().sort((a, b) => a.order - b.order);
    const index = sorted.findIndex((layer) => layer.id === layerId);
    const target = sorted[index + direction];
    if (target) reorderLayer(layerId, target.id);
  };

  const addCustomLayer = () => {
    setConfig((prev) => {
      const order = prev.layers.length;
      const layer: ParallaxLayerSpec = {
        id: `custom-${Date.now()}`,
        name: `Custom Layer ${order + 1}`,
        kind: "custom",
        order,
        zIndex: order * 10,
        parallaxSpeed: 0.65,
        yOffset: 0,
        scale: 1,
        opacity: 1,
        visible: true,
        contents: ["custom depth-plane elements"],
        exclusions: ["characters", "UI", "text"],
        transparent: true,
        seamlessHorizontal: prev.seamlessHorizontal,
        tileHorizontal: true,
        tileOverlapPercent: 2,
        tileOverlapSide: "right",
        status: "idle",
      };
      return { ...prev, layerCount: prev.layers.length + 1, layers: [...prev.layers, layer] };
    });
  };

  const removeLayer = (layerId: string) => {
    setConfig((prev) => {
      const layers = normalizeLayers(prev.layers.filter((layer) => layer.id !== layerId));
      return { ...prev, layerCount: layers.length, layers };
    });
    setSelectedLayerIds((prev) => prev.filter((id) => id !== layerId));
    if (selectedLayerId === layerId) setSelectedLayerId(config.layers.find((layer) => layer.id !== layerId)?.id || "sky");
  };

  const recordPrompt = (layerId: string | undefined, mode: ParallaxPromptMode, prompt: BuiltParallaxPrompt) => {
    setLastPrompts((prev) => [
      { layerId, mode, prompt: prompt.prompt, negativePrompt: prompt.negativePrompt },
      ...prev.filter((item) => !(item.layerId === layerId && item.mode === mode)),
    ].slice(0, 32));
  };

  const refreshProviderKeyStatus = async () => {
    try {
      const response = await fetch("/api/provider-keys");
      const data = await response.json();
      if (data.providers) {
        setProviderKeyStatus(data.providers);
        setProviderKeyTests((prev) => {
          const next = { ...prev };
          PROVIDER_OPTIONS.forEach((providerOption) => {
            if (!data.providers[providerOption.id]?.configured) {
              next[providerOption.id] = { state: "untested", message: "key needed" };
            }
          });
          return next;
        });
      }
    } catch {
      addLog("Provider key status unavailable", "warn");
    }
  };

  const testProviderKey = async (providerId: ProviderId, keyOverride?: string) => {
    setProviderKeyTests((prev) => ({ ...prev, [providerId]: { state: "pending", message: "pending" } }));
    setProviderKeyMessage("");
    try {
      const response = await fetch("/api/provider-keys/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: providerId, key: keyOverride || providerKeys[providerId] || undefined }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || data.error || "test failed");
      setProviderKeyTests((prev) => ({ ...prev, [providerId]: { state: "passed", message: data.message || "test passed" } }));
      return true;
    } catch (error) {
      setProviderKeyTests((prev) => ({
        ...prev,
        [providerId]: { state: "failed", message: error instanceof Error ? error.message : "test failed" },
      }));
      return false;
    }
  };

  const saveProviderKey = async (providerId: ProviderId, action?: "clear") => {
    setProviderKeyMessage("");
    const response = await fetch("/api/provider-keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: providerId, key: providerKeys[providerId], action }),
    });
    const data = await response.json();
    if (!response.ok) {
      addLog(data.error || "Failed to update provider key", "error", providerId);
      return;
    }
    if (data.providers) setProviderKeyStatus(data.providers);
    if (action === "clear") {
      setProviderKeys((prev) => ({ ...prev, [providerId]: "" }));
      setProviderKeyTests((prev) => ({ ...prev, [providerId]: { state: "untested", message: "key needed" } }));
      setProviderKeyMessage(`${providerLabel(providerId)} runtime key cleared.`);
    } else {
      const passed = await testProviderKey(providerId, providerKeys[providerId]);
      setProviderKeyMessage(passed ? `${providerLabel(providerId)} key configured and tested.` : `${providerLabel(providerId)} key saved, but the test failed.`);
    }
    addLog(action === "clear" ? "Provider key cleared" : "Provider key set", "success", providerId);
  };

  const refreshCacheInfo = async () => {
    try {
      const response = await fetch("/api/cache");
      const data = await response.json();
      setCacheDir(data.dir || "");
      setCacheDirInput(data.dir || "");
      setCacheFiles(data.files || []);
    } catch {
      addLog("Cache browser unavailable", "warn");
    }
  };

  const setCacheDirectory = async () => {
    try {
      const response = await fetch("/api/cache", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set-dir", dir: cacheDirInput }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to set cache directory");
      setCacheDir(data.dir || cacheDirInput);
      setCacheFiles(data.files || []);
      addLog("Cache directory updated", "success", data.dir || cacheDirInput);
    } catch (error) {
      addLog(error instanceof Error ? error.message : "Failed to set cache directory", "error");
    }
  };

  const copyConsoleLogs = async () => {
    const text = pipelineLogs.map((entry) => `[${entry.at}] ${entry.level.toUpperCase()} ${entry.message}${entry.detail ? ` - ${entry.detail}` : ""}`).join("\n");
    await navigator.clipboard?.writeText(text || "Parallax console is empty.");
    addLog("Console copied", "success");
  };

  const exportConsoleLogs = () => {
    const text = pipelineLogs.map((entry) => `[${entry.at}] ${entry.level.toUpperCase()} ${entry.message}${entry.detail ? ` - ${entry.detail}` : ""}`).join("\n");
    downloadText(`${config.title || "parallax"}-console.log`, text || "Parallax console is empty.", "text/plain");
    addLog("Console exported", "success");
  };

  const cacheImage = async (imageUrl: string, layerId: string, stage: string) => {
    try {
      const response = await fetch("/api/cache", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          imageUrl,
          sessionId: `parallax-${config.title || "project"}`,
          provider,
          model: imageModel,
          spriteId: layerId,
          stage,
        }),
      });
      if (!response.ok) return imageUrl;
      const data = await response.json();
      refreshCacheInfo();
      return data.url || imageUrl;
    } catch {
      return imageUrl;
    }
  };

  const postGeneration = async (
    mode: "concept" | "singleLayer" | "seamlessFix",
    layerId?: string,
    options?: { guidance?: string; regenerateMode?: RegenerateMode },
  ) => {
    const prompt = buildParallaxPrompt({
      mode,
      config,
      selectedLayerId: layerId,
      variantInstructions: options?.guidance,
      regenerateMode: options?.regenerateMode,
    });
    const actualPrompt = promptEditable && promptOverride.trim() ? { ...prompt, prompt: promptOverride.trim() } : prompt;
    recordPrompt(layerId, mode, actualPrompt);
    const layer = config.layers.find((item) => item.id === layerId);
    const response = await fetch("/api/generate-parallax", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode,
        config,
        selectedLayerId: layerId,
        provider,
        imageModel,
        gptImageQuality,
        variantInstructions: options?.guidance,
        regenerateMode: options?.regenerateMode,
        promptOverride: promptEditable ? promptOverride : undefined,
        referenceImageUrl:
          mode === "seamlessFix" || options?.regenerateMode === "tweakExisting"
            ? layer?.imageUrl
            : undefined,
      }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Generation failed");
    return data as { imageUrl: string; width: number; height: number; elapsedMs?: number; prompt?: string; negativePrompt?: string };
  };

  const generateConcept = async () => {
    setBusyMode("concept");
    setStatus("Generating concept");
    addLog("POST /api/generate-parallax", "info", "concept");
    try {
      const data = await postGeneration("concept");
      const cachedUrl = await cacheImage(data.imageUrl, "concept", "parallax-concept");
      setConceptImageUrl(cachedUrl);
      setStatus(`Concept ready${data.elapsedMs ? ` in ${(data.elapsedMs / 1000).toFixed(1)}s` : ""}`);
      addLog("Concept ready", "success", data.elapsedMs ? `${(data.elapsedMs / 1000).toFixed(1)}s` : undefined);
      showCompletion("Concept ready");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Concept generation failed";
      setStatus(message);
      addLog(message, "error");
    } finally {
      setBusyMode(null);
    }
  };

  const generateLayer = async (layerId: string, mode: "singleLayer" | "seamlessFix" = "singleLayer") => {
    const layerName = config.layers.find((layer) => layer.id === layerId)?.name || layerId;
    updateLayer(layerId, { status: "generating", error: undefined });
    setBusyMode(layerId);
    setStatus(mode === "seamlessFix" ? `Fixing seam: ${layerName}` : `Generating ${layerName}`);
    addLog("POST /api/generate-parallax", "info", `${mode} . ${layerName}`);
    try {
      const data = await postGeneration(mode, layerId, {
        guidance: mode === "seamlessFix" ? seamGuidance : regenerateGuidance,
        regenerateMode: mode === "singleLayer" ? regenerateMode : undefined,
      });
      const cachedUrl = await cacheImage(data.imageUrl, layerId, mode === "seamlessFix" ? "parallax-seam" : "parallax-layer");
      const prompt = buildParallaxPrompt({
        mode,
        config,
        selectedLayerId: layerId,
        variantInstructions: mode === "seamlessFix" ? seamGuidance : regenerateGuidance,
        regenerateMode: mode === "singleLayer" ? regenerateMode : undefined,
      });
      updateLayer(layerId, {
        originalImageUrl: mode === "seamlessFix" ? config.layers.find((layer) => layer.id === layerId)?.originalImageUrl : config.layers.find((layer) => layer.id === layerId)?.imageUrl,
        imageUrl: cachedUrl,
        width: data.width,
        height: data.height,
        prompt: prompt.prompt,
        negativePrompt: prompt.negativePrompt,
        status: "complete",
        source: "generated",
      });
      setStatus(`${layerName} ready`);
      addLog(`${layerName} ready`, "success", data.elapsedMs ? `${(data.elapsedMs / 1000).toFixed(1)}s` : undefined);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Generation failed";
      updateLayer(layerId, { status: "error", error: message });
      setStatus(message);
      addLog(message, "error", layerName);
    } finally {
      setBusyMode(null);
    }
  };

  const generateLayerBatch = async (layerIds: string[]) => {
    setBusyMode("batch-generate");
    addLog("Layer batch started", "info", `${layerIds.length} layer${layerIds.length === 1 ? "" : "s"}`);
    for (const layerId of layerIds) updateLayer(layerId, { status: "queued", error: undefined });
    for (const layerId of layerIds) await generateLayer(layerId);
    setBusyMode(null);
    setStatus("Layer batch complete");
    showCompletion("Layer batch complete");
  };

  const cleanupLayer = async (layerId: string) => {
    const layer = config.layers.find((item) => item.id === layerId);
    if (!layer?.imageUrl) {
      addLog("Cleanup skipped", "warn", `${layer?.name || layerId} has no image`);
      return;
    }
    setBusyMode(`cleanup-${layerId}`);
    updateLayer(layerId, { status: "cleaning", error: undefined });
    addLog("POST /api/remove-background", "info", `${layer.name} . ${provider}`);
    try {
      const response = await fetch("/api/remove-background", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageUrl: layer.imageUrl,
          provider,
          imageModel,
          gptImageQuality,
          guidance: regenerateGuidance,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Background cleanup failed");
      const cachedUrl = await cacheImage(data.imageUrl, layerId, "parallax-cleaned");
      updateLayer(layerId, {
        originalImageUrl: layer.originalImageUrl || layer.imageUrl,
        cleanedImageUrl: cachedUrl,
        imageUrl: cachedUrl,
        width: data.width,
        height: data.height,
        transparent: true,
        status: "complete",
        source: "cleaned",
      });
      addLog("Background cleanup complete", "success", layer.name);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Background cleanup failed";
      updateLayer(layerId, { status: "error", error: message });
      addLog(message, "error", layer.name);
    } finally {
      setBusyMode(null);
    }
  };

  const cleanupLayerBatch = async (layerIds: string[]) => {
    setBusyMode("batch-cleanup");
    for (const layerId of layerIds) await cleanupLayer(layerId);
    setBusyMode(null);
    setStatus("Cleanup complete");
    showCompletion("Cleanup complete");
  };

  const autoProcessLayer = async (layerId: string) => {
    const layer = config.layers.find((item) => item.id === layerId);
    if (!layer?.imageUrl) {
      addLog("Auto process skipped", "warn", `${layer?.name || layerId} has no image`);
      return;
    }
    setBusyMode(`process-${layerId}`);
    updateLayer(layerId, { status: "processing", error: undefined });
    try {
      const image = await loadImageElement(layer.imageUrl);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(16, config.width);
      canvas.height = Math.max(16, config.height);
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Canvas processing is unavailable.");
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const sourceRatio = image.naturalWidth / Math.max(1, image.naturalHeight);
      const targetRatio = canvas.width / Math.max(1, canvas.height);
      const drawWidth = sourceRatio > targetRatio ? canvas.width : canvas.height * sourceRatio;
      const drawHeight = sourceRatio > targetRatio ? canvas.width / sourceRatio : canvas.height;
      const drawX = (canvas.width - drawWidth) / 2;
      const drawY = canvas.height - drawHeight;
      ctx.drawImage(image, drawX, drawY, drawWidth, drawHeight);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const report = removeMatteAndCheckerboard(imageData, layer.transparent);
      ctx.putImageData(imageData, 0, 0);
      const processedUrl = canvas.toDataURL("image/png");
      updateLayer(layerId, {
        originalImageUrl: layer.originalImageUrl || layer.imageUrl,
        imageUrl: processedUrl,
        width: canvas.width,
        height: canvas.height,
        scale: 1,
        yOffset: 0,
        status: "complete",
        source: "processed",
        processingReport: report,
      });
      addLog("Auto process complete", "success", `${layer.name} . ${report}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Auto process failed";
      updateLayer(layerId, { status: "error", error: message });
      addLog(message, "error", layer.name);
    } finally {
      setBusyMode(null);
    }
  };

  const autoProcessLayerBatch = async (layerIds: string[]) => {
    setBusyMode("batch-process");
    addLog("Auto process batch started", "info", `${layerIds.length} layer${layerIds.length === 1 ? "" : "s"}`);
    for (const layerId of layerIds) await autoProcessLayer(layerId);
    setBusyMode(null);
    setStatus("Auto process complete");
    showCompletion("Auto process complete");
  };

  const runPipeline = async () => {
    setPipelineLogs([]);
    addLog("Parallax pipeline started", "info");
    if (!conceptImageUrl) await generateConcept();
    await generateLayerBatch(config.layers.map((layer) => layer.id));
  };

  const createLayerPlan = () => {
    const prompt = buildParallaxPrompt({ mode: "layerPlan", config });
    recordPrompt(undefined, "layerPlan", prompt);
    setPromptMode("layerPlan");
    setStatus("Layer plan prompt ready");
    addLog("Layer plan prompt ready", "success");
  };

  const exportManifest = () => {
    const manifest = buildParallaxManifest({ config, provider, model: imageModel, prompts: lastPrompts });
    downloadText(`${config.title || "parallax-background"}-manifest.json`, JSON.stringify(manifest, null, 2));
    addLog("Manifest exported", "success");
  };

  const exportProject = () => {
    downloadText(`${config.title || "parallax-background"}-project.json`, JSON.stringify(projectPayload(config, conceptImageUrl, lastPrompts), null, 2));
    addLog("Project exported", "success");
  };

  const importProject = async (file?: File | null) => {
    if (!file) return;
    try {
      const payload = JSON.parse(await file.text());
      if (payload?.config?.assetType !== "parallax_background") throw new Error("Not a parallax project.");
      const nextConfig = payload.config as ParallaxProjectConfig;
      setConfig({ ...nextConfig, layers: normalizeLayers(nextConfig.layers || []) });
      setConceptImageUrl(typeof payload.conceptImageUrl === "string" ? payload.conceptImageUrl : null);
      setLastPrompts(Array.isArray(payload.prompts) ? payload.prompts : []);
      const firstLayer = nextConfig.layers?.[0]?.id || "sky";
      setSelectedLayerId(firstLayer);
      setSelectedLayerIds([firstLayer]);
      addLog("Project loaded", "success", file.name);
    } catch (error) {
      addLog(error instanceof Error ? error.message : "Project import failed", "error");
    }
  };

  const uploadReference = (field: keyof ParallaxProjectConfig["references"], file?: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => setReferenceField(field, String(event.target?.result || ""));
    reader.readAsDataURL(file);
  };

  const uploadLayerImage = (file?: File | null) => {
    if (!file || !selectedLayer) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const url = String(event.target?.result || "");
      updateLayer(selectedLayer.id, { imageUrl: url, originalImageUrl: url, source: "loaded", status: "complete" });
      addLog("Layer image loaded", "success", selectedLayer.name);
    };
    reader.readAsDataURL(file);
  };

  const loadCachedIntoLayer = (file: CachedFile, layerId = selectedLayer.id) => {
    const url = `/api/cache/file?path=${encodeURIComponent(file.relativePath)}`;
    updateLayer(layerId, { imageUrl: url, originalImageUrl: url, source: "loaded", status: "complete" });
    addLog("Cached asset loaded", "success", file.name);
  };

  const applyTransparencyEdit = (dataUrl: string) => {
    if (!editedLayer) return;
    updateLayer(editedLayer.id, { imageUrl: dataUrl, source: "edited", status: "complete" });
    setEditingTransparencyLayerId(null);
    addLog("Manual transparency edit applied", "success", editedLayer.name);
  };

  const selectedLayerControls = (
    <>
      <label className="field">
        <span className="field-label">Name</span>
        <input className="studio-input" value={selectedLayer.name} onChange={(event) => updateLayer(selectedLayer.id, { name: event.target.value })} />
      </label>
      <label className="field">
        <span className="field-label">Kind</span>
        <select className="studio-input" value={selectedLayer.kind} onChange={(event) => updateLayer(selectedLayer.id, { kind: event.target.value as ParallaxLayerKind })}>
          {LAYER_KIND_OPTIONS.map((kind) => <option key={kind}>{kind}</option>)}
        </select>
      </label>
      {[
        ["parallaxSpeed", "Speed", 0, 1.5, 0.01],
        ["yOffset", "Y offset", -240, 240, 1],
        ["scale", "Scale", 0.2, 3, 0.01],
        ["opacity", "Opacity", 0, 1, 0.01],
        ["tileOverlapPercent", "Tile overlap", 0, 30, 1],
      ].map(([field, label, min, max, step]) => (
        <label key={field as string} className="field">
          <span className="field-label">{label}<b>{Number(selectedLayer[field as keyof ParallaxLayerSpec] || 0).toFixed(Number(step) < 1 ? 2 : 0)}</b></span>
          <input className="slider" type="range" min={Number(min)} max={Number(max)} step={Number(step)} value={Number(selectedLayer[field as keyof ParallaxLayerSpec] || 0)} onChange={(event) => updateLayer(selectedLayer.id, { [field as string]: Number(event.target.value) } as Partial<ParallaxLayerSpec>)} />
        </label>
      ))}
      <label className="field">
        <span className="field-label">Overlap side</span>
        <div className="seg">
          <button className={selectedLayer.tileOverlapSide === "left" ? "on" : ""} onClick={() => updateLayer(selectedLayer.id, { tileOverlapSide: "left" })}>Left</button>
          <button className={selectedLayer.tileOverlapSide === "right" ? "on" : ""} onClick={() => updateLayer(selectedLayer.id, { tileOverlapSide: "right" })}>Right</button>
        </div>
      </label>
      <label className="field">
        <span className="field-label">Contents</span>
        <textarea className="studio-textarea compact" rows={4} value={listText(selectedLayer.contents)} onChange={(event) => updateLayer(selectedLayer.id, { contents: normalizeList(event.target.value) })} />
      </label>
      <label className="field">
        <span className="field-label">Exclusions</span>
        <textarea className="studio-textarea compact" rows={4} value={listText(selectedLayer.exclusions)} onChange={(event) => updateLayer(selectedLayer.id, { exclusions: normalizeList(event.target.value) })} />
      </label>
      {[
        ["visible", "Visible"],
        ["transparent", "Transparent"],
        ["seamlessHorizontal", "Seamless"],
        ["tileHorizontal", "Tile horizontally"],
        ["locked", "Locked"],
      ].map(([key, label]) => (
        <label key={key} className="check">
          <input type="checkbox" checked={Boolean(selectedLayer[key as keyof ParallaxLayerSpec])} onChange={(event) => updateLayer(selectedLayer.id, { [key]: event.target.checked } as Partial<ParallaxLayerSpec>)} />
          <span className="box" />
          <span>{label}</span>
        </label>
      ))}
      {selectedLayer.error && <p className="field-note error-text">{selectedLayer.error}</p>}
    </>
  );

  return (
    <main
      className={`studio-app parallax-app ${consoleDocked ? "parallax-console-docked" : ""}`}
      data-theme={themeId}
      data-font={effectiveFontId}
      style={{
        "--app-font-scale": fontScale,
        "--app-font-color": primaryFontColor,
        "--app-muted-color": mutedFontColor,
      } as CSSProperties}
    >
      <header className="topbar parallax-topbar">
        <div className="brand">
          <div className="brand-mark">{Array.from({ length: 16 }).map((_, index) => <i key={index} />)}</div>
          <div className="brand-name">ssgen</div>
        </div>
        <div className="mode-switch">
          <Link href="/">Sprite Sheets</Link>
          <button className="on"><span className="dot" />Parallax Backgrounds</button>
        </div>
        <div className="parallax-titlebar">
          <Layers size={15} />
          <input className="studio-input title-input" value={config.title} onChange={(event) => setConfigField("title", event.target.value)} />
        </div>
        <div className="top-metrics">
          <span><b>layers</b>{config.layers.length}</span>
          <span><b>ready</b>{readyCount}/{config.layers.length}</span>
          <span><b>selected</b>{effectiveSelectedLayerIds.length}</span>
        </div>
        <div className="parallax-top-actions">
          <button className="btn ghost" onClick={() => setThemeOpen((value) => !value)}><Palette size={15} />Theme</button>
          <button className="btn ghost" onClick={exportManifest}><Download size={15} />Export</button>
          <button className="btn ghost" onClick={generateConcept} disabled={Boolean(busyMode)}><Sparkles size={15} />Concept</button>
          <button className="btn ghost" onClick={runPrimaryGeneration} disabled={Boolean(busyMode)}><Wand2 size={15} />{activeTarget === "concept" ? "Generate Concept" : "Selected"}</button>
          <button className="btn ghost" onClick={() => generateLayerBatch(config.layers.map((layer) => layer.id))} disabled={Boolean(busyMode)}><Layers size={15} />All</button>
          <button className="btn primary" onClick={runPipeline} disabled={Boolean(busyMode)}>
            {busyMode ? <Loader2 className="spin" size={15} /> : <Play size={15} />}
            Run
          </button>
          <button className="icon-btn topbar-settings-cog" onClick={() => openSettings()} title="Settings">
            <Settings size={17} />
          </button>
        </div>
        {themeOpen && (
          <div className="theme-popover">
            <div className="tweaks-head"><b>Theme</b><button onClick={() => setThemeOpen(false)}>x</button></div>
            <div className="theme-grid">
              {STUDIO_THEME_OPTIONS.map((theme) => (
                <button key={theme.id} className={themeId === theme.id ? "on" : ""} onClick={() => applyTheme(theme.id)}>{theme.label}</button>
              ))}
            </div>
          </div>
        )}
      </header>

      <aside className="rail parallax-rail">
        <section className="rail-section parallax-left-layers">
          <div className="rail-title"><span>Layers</span><b>{readyCount}/{config.layers.length}</b></div>
          <button
            className={`parallax-layer-card concept-layer-card ${activeTarget === "concept" ? "selected" : ""} ${conceptImageUrl ? "complete" : "idle"}`}
            onClick={selectConceptLayer}
            title="Select the concept layer. This creates the full-scene guide image used by the stack."
          >
            <span className="layer-order">00</span>
            <span className="layer-main">
              <b>Concept Layer</b>
              <em>{conceptImageUrl ? "concept image ready" : "full-scene concept guide"}</em>
            </span>
            <span className={`layer-status-dot ${conceptImageUrl ? "complete" : busyMode === "concept" ? "generating" : "empty"}`} title={conceptImageUrl ? "Concept image ready" : "Concept image empty"} />
          </button>
          <div className="parallax-layer-list">
            {config.layers.slice().sort((a, b) => a.order - b.order).map((layer) => (
              <button
                key={layer.id}
                draggable
                className={`parallax-layer-card ${selectedLayer.id === layer.id ? "selected" : ""} ${selectedLayerIds.includes(layer.id) ? "multi-selected" : ""} ${layer.status || "idle"}`}
                onClick={(event) => selectLayer(layer.id, event.shiftKey)}
                onDragStart={() => setDragLayerId(layer.id)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  if (dragLayerId) reorderLayer(dragLayerId, layer.id);
                  setDragLayerId(null);
                }}
              >
                <span className="layer-order">{String(layer.order + 1).padStart(2, "0")}</span>
                <span className="layer-main">
                  <b>{layer.name}</b>
                  <em>{layerStateLabel(layer)} . speed {layer.parallaxSpeed.toFixed(2)} . y {layer.yOffset || 0}</em>
                </span>
                <span className="layer-state">
                  <input
                    type="checkbox"
                    checked={selectedLayerIds.includes(layer.id)}
                    onChange={(event) => {
                      event.stopPropagation();
                      toggleLayerSelected(layer.id);
                    }}
                    onClick={(event) => event.stopPropagation()}
                    title="Select for batch actions"
                  />
                  <i className={`layer-status-dot ${statusDotState(layer)}`} title={layerStateLabel(layer)} />
                </span>
              </button>
            ))}
          </div>
          <div className="parallax-layer-actions">
            <div className="seg compact regen-toggle" aria-label="Regeneration mode">
              <button className={regenerateMode === "fresh" ? "on" : ""} onClick={() => setRegenerateMode("fresh")} title="Generate a fresh image without using the existing layer as reference">Fresh</button>
              <button className={regenerateMode === "tweakExisting" ? "on" : ""} onClick={() => setRegenerateMode("tweakExisting")} title="Use the existing layer image as a reference and apply the guidance below">Tweak existing</button>
            </div>
            {regenerateMode === "tweakExisting" && (
              <textarea
                className="studio-textarea compact"
                rows={3}
                value={regenerateGuidance}
                onChange={(event) => setRegenerateGuidance(event.target.value)}
                placeholder="Tweak guidance for regeneration..."
                title="Prompt guidance used when tweaking an existing layer"
              />
            )}
            <div className="button-row">
              <button className="btn ghost mini" onClick={addCustomLayer} title="Add a new custom parallax layer" aria-label="Add layer"><Layers size={14} />Add</button>
              <button className="btn ghost mini" onClick={() => moveLayer(selectedLayer.id, -1)} disabled={activeTarget === "concept"} title="Move the selected layer up in the stack" aria-label="Move selected layer up">Up</button>
              <button className="btn ghost mini" onClick={() => moveLayer(selectedLayer.id, 1)} disabled={activeTarget === "concept"} title="Move the selected layer down in the stack" aria-label="Move selected layer down">Down</button>
              <button className="btn ghost mini" onClick={() => removeLayer(selectedLayer.id)} disabled={activeTarget === "concept" || config.layers.length <= 1} title="Remove the selected layer" aria-label="Remove selected layer"><Trash2 size={14} />Remove</button>
            </div>
            <div className="button-row">
              <button className="btn primary mini" onClick={runPrimaryGeneration} disabled={Boolean(busyMode)} title={activeTarget === "concept" ? "Generate the concept image" : "Generate every checked layer"} aria-label={generationButtonLabel}><Wand2 size={14} />{generationButtonLabel}</button>
              <button className="btn ghost mini" onClick={() => generateLayerBatch(config.layers.map((layer) => layer.id))} disabled={Boolean(busyMode)} title="Generate every layer in the list" aria-label="Generate all layers"><Layers size={14} />All</button>
              <button className="btn ghost mini" onClick={() => generateLayer(selectedLayer.id, "seamlessFix")} disabled={Boolean(busyMode) || activeTarget === "concept" || !selectedLayer.imageUrl} title="Regenerate the selected layer edges for a better horizontal seam" aria-label="Fix selected layer seam"><RotateCcw size={14} />Fix Seam</button>
            </div>
            <div className="button-row">
              <button className="btn ghost mini" onClick={() => cleanupLayerBatch(effectiveSelectedLayerIds)} disabled={Boolean(busyMode) || activeTarget === "concept"} title={`Clean backgrounds from checked layers using ${providerLabel(provider)}`} aria-label="Clean selected layers"><Sparkles size={14} />Clean selected</button>
              <button className="btn ghost mini" onClick={() => cleanupLayerBatch(config.layers.map((layer) => layer.id))} disabled={Boolean(busyMode)} title={`Clean backgrounds from all layers using ${providerLabel(provider)}`} aria-label="Clean all layers">Clean all</button>
            </div>
            <div className="button-row">
              <button className="btn ghost mini" onClick={() => autoProcessLayerBatch(effectiveSelectedLayerIds)} disabled={Boolean(busyMode) || activeTarget === "concept"} title="Normalize selected layers and remove obvious fake transparency locally" aria-label="Auto process selected layers">Auto Process selected</button>
              <button className="btn ghost mini" onClick={() => autoProcessLayerBatch(config.layers.map((layer) => layer.id))} disabled={Boolean(busyMode)} title="Normalize all generated or loaded layers locally" aria-label="Auto process all layers">Auto Process all</button>
            </div>
            <div className="button-row">
              <button className="btn ghost mini" onClick={() => setAssetBrowserOpen(true)} title="Browse cached generated images and load one into the selected layer" aria-label="Browse generated backgrounds"><FolderOpen size={14} />Browse</button>
              <button className="btn ghost mini" onClick={() => layerImageInputRef.current?.click()} disabled={activeTarget === "concept"} title="Load an image file into the selected layer" aria-label="Load image into selected layer"><Upload size={14} />Load image</button>
              <button className="btn ghost mini" disabled={activeTarget === "concept" || !selectedLayer.imageUrl} onClick={() => setEditingTransparencyLayerId(selectedLayer.id)} title="Open the manual transparency eraser for the selected layer" aria-label="Erase spots from selected layer"><ImageIcon size={14} />Erase</button>
            </div>
          </div>
          <input ref={layerImageInputRef} type="file" accept="image/*" hidden onChange={(event) => uploadLayerImage(event.target.files?.[0])} />
          <input ref={projectInputRef} type="file" accept="application/json,.json" hidden onChange={(event) => importProject(event.target.files?.[0])} />
        </section>
        <SharedStudioStatus currentArea="parallax" />
      </aside>

      <section className="canvas parallax-canvas">
        <div className="canvas-head">
          <div className="ctabs">
            {(["concept", "layerPlan", "singleLayer", "seamlessFix"] as ParallaxPromptMode[]).map((mode, index) => (
              <button key={mode} className={promptMode === mode ? "on" : ""} onClick={() => setPromptMode(mode)}>
                <span>{index + 1}</span>{mode}
              </button>
            ))}
          </div>
          <div className="viewport-tools">
            <button title="Create layer plan prompt" onClick={createLayerPlan}><FileJson size={14} /></button>
            <button title="Clean all generated layers" onClick={() => cleanupLayerBatch(config.layers.map((layer) => layer.id))} disabled={Boolean(busyMode)}><Sparkles size={14} /></button>
            <button title="Export project" onClick={exportProject}><Save size={14} /></button>
          </div>
        </div>
        <div className="canvas-body parallax-body">
          <div className="parallax-workbench enhanced">
            <ParallaxPlayground
              layers={config.layers}
              width={config.width}
              height={config.height}
              conceptImageUrl={conceptImageUrl}
              showGroundLine={showGroundLine}
              onShowGroundLineChange={setShowGroundLine}
              onLayerChange={updateLayer}
            />
            <section className="parallax-prompt-panel">
              <div className="section-h">
                <div>
                  <span className="crumb">Prompt</span>
                  <h2>{builtPrompt.expectedOutput}</h2>
                </div>
                <span className="sub prompt-info">{builtPrompt.suggestedOutputFormat} . Dynamic prompt from scene, style, technical, and layer controls. Toggle edit to override.</span>
                <button className={`btn ghost mini ${promptEditable ? "on" : ""}`} onClick={() => setPromptEditable((value) => !value)} title="Enable manual prompt editing"><Clipboard size={14} />{promptEditable ? "Editing" : "Edit"}</button>
              </div>
              {promptEditable ? (
                <textarea className="studio-textarea prompt-override" value={promptOverride} onChange={(event) => setPromptOverride(event.target.value)} />
              ) : (
                <pre className="annotated-prompt">
                  {builtPrompt.parts.map((part, index) => part.dynamic ? (
                    <strong key={`${part.text}-${index}`} title={`Injected by ${part.source || "interface selection"}`}>{part.text}</strong>
                  ) : (
                    <span key={`${part.text}-${index}`}>{part.text}</span>
                  ))}
                </pre>
              )}
            </section>
            {!consoleDocked && (
              <section className={`pipeline-console parallax-console ${busyMode ? "busy" : "idle"}`}>
                <div className="pipeline-console-head">
                  <div>
                    <span className="crumb">Parallax console</span>
                    <h3>{status}</h3>
                    <p>{readyCount}/{config.layers.length} ready . {providerLabel(provider)} . {selectedProviderModelLabel}</p>
                  </div>
                  <div className="console-actions">
                    <button className={`btn ghost mini ${autoScrollLog ? "on" : ""}`} onClick={() => setAutoScrollLog((value) => !value)}>Auto-scroll {autoScrollLog ? "on" : "off"}</button>
                    <button className="icon-btn mini" onClick={copyConsoleLogs} title="Copy console logs"><Copy size={14} /></button>
                    <button className="icon-btn mini" onClick={exportConsoleLogs} title="Export console logs"><Download size={14} /></button>
                    <button className="icon-btn mini" onClick={() => setPipelineLogs([])} title="Clear console"><Trash2 size={14} /></button>
                    <button className="icon-btn mini" onClick={() => setConsoleDocked(true)} title="Dock console"><Minimize2 size={14} /></button>
                  </div>
                </div>
                <div className="pipeline-log" ref={logRef} onWheel={() => setAutoScrollLog(false)} onPointerDown={() => setAutoScrollLog(false)}>
                  {pipelineLogs.length ? pipelineLogs.map((entry) => (
                    <p key={entry.id} className={entry.level}>
                      <span>{entry.at}</span>
                      <b>{entry.message}</b>
                      {entry.detail && <em>{entry.detail}</em>}
                    </p>
                  )) : <p className="info"><span>--</span><b>Ready</b><em>Run generation, cleanup, or export to populate logs.</em></p>}
                </div>
              </section>
            )}
          </div>
        </div>
      </section>

      <aside className="inspector parallax-inspector">
        <section className="insp-section">
          <div className="insp-h static"><span>Generation</span><span className="insp-right">{provider}</span></div>
          <div className="insp-body">
            <label className="field">
              <span className="field-label">Provider <b>{providerKeyStatus[provider]?.configured ? providerKeyStatus[provider].source || "set" : "key needed"}</b></span>
              <select className="studio-input" value={provider} onChange={(event) => {
                const next = event.target.value as ProviderId;
                setProvider(next);
                setImageModel(defaultModelForProvider(next));
              }}>
                {PROVIDER_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Model</span>
              <select className="studio-input" value={imageModel} onChange={(event) => setImageModel(event.target.value as ImageModel)}>
                {activeModelOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </label>
            {modelSupportsQuality && (
              <div className="seg">
                {(["low", "medium", "high"] as const).map((quality) => (
                  <button key={quality} className={gptImageQuality === quality ? "on" : ""} onClick={() => setGptImageQuality(quality)}>{quality}</button>
                ))}
              </div>
            )}
            <label className="field">
              <span className="field-label">Seam guidance</span>
              <textarea className="studio-textarea compact" rows={3} value={seamGuidance} onChange={(event) => setSeamGuidance(event.target.value)} placeholder="Optional. Preserve trees, only smooth the left/right join." />
            </label>
            <div className="button-row">
              <button className="btn primary" onClick={runPrimaryGeneration} disabled={Boolean(busyMode)}><Wand2 size={14} />{generationButtonLabel}</button>
              <button className="btn ghost" onClick={() => generateLayer(selectedLayer.id, "seamlessFix")} disabled={Boolean(busyMode) || !selectedLayer.imageUrl}><RotateCcw size={14} />Fix seam</button>
            </div>
          </div>
        </section>

        <section className="insp-section">
          <div className="insp-h static"><span>Scene</span><span className="insp-right">{config.aspectRatio}</span></div>
          <div className="insp-body">
            <label className="field"><span className="field-label">Description</span><textarea className="studio-textarea compact" rows={5} value={config.sceneDescription} onChange={(event) => setConfigField("sceneDescription", event.target.value)} /></label>
            <label className="field"><span className="field-label">Biome</span><select className="studio-input" value={config.biome} onChange={(event) => setConfigField("biome", event.target.value)}>{PARALLAX_BIOMES.map((biome) => <option key={biome}>{biome}</option>)}</select></label>
            <label className="field"><span className="field-label">Mood</span><select className="studio-input" value={config.mood} onChange={(event) => setConfigField("mood", event.target.value)}>{PARALLAX_MOODS.map((mood) => <option key={mood}>{mood}</option>)}</select></label>
            <div className="dual-input">
              <label className="field"><span className="field-label">Time</span><input className="studio-input" value={config.timeOfDay} onChange={(event) => setConfigField("timeOfDay", event.target.value)} /></label>
              <label className="field"><span className="field-label">Weather</span><input className="studio-input" value={config.weather} onChange={(event) => setConfigField("weather", event.target.value)} /></label>
            </div>
            <label className="field"><span className="field-label">Genre</span><input className="studio-input" value={config.gameGenre} onChange={(event) => setConfigField("gameGenre", event.target.value)} /></label>
          </div>
        </section>

        <section className="insp-section">
          <div className="insp-h static"><span>Style</span><span className="insp-right">{PARALLAX_STYLE_LABELS[config.artStyle]}</span></div>
          <div className="insp-body">
            <label className="field"><span className="field-label">Art style</span><select className="studio-input" value={config.artStyle} onChange={(event) => setConfigField("artStyle", event.target.value as ParallaxArtStyle)}>{ART_STYLE_OPTIONS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
            {config.artStyle === "custom" && <textarea className="studio-textarea compact" rows={4} value={config.customStyleText} onChange={(event) => setConfigField("customStyleText", event.target.value)} />}
            <label className="field"><span className="field-label">Palette</span><textarea className="studio-textarea compact" rows={3} value={config.palette} onChange={(event) => setConfigField("palette", event.target.value)} /></label>
            <label className="field"><span className="field-label">Lighting</span><input className="studio-input" value={config.lighting} onChange={(event) => setConfigField("lighting", event.target.value)} /></label>
            <div className="dual-input">
              <label className="field"><span className="field-label">Texture</span><select className="studio-input" value={config.textureDensity} onChange={(event) => setConfigField("textureDensity", event.target.value as ParallaxProjectConfig["textureDensity"])}><option value="low">low</option><option value="medium">medium</option><option value="high">high</option></select></label>
              <label className="field"><span className="field-label">Outline</span><select className="studio-input" value={config.outlineStyle} onChange={(event) => setConfigField("outlineStyle", event.target.value as ParallaxProjectConfig["outlineStyle"])}><option value="none">none</option><option value="soft">soft</option><option value="clean">clean</option><option value="bold">bold</option><option value="pixel">pixel</option></select></label>
            </div>
          </div>
        </section>

        <section className="insp-section">
          <div className="insp-h static"><span>Technical</span><span className="insp-right">{config.width}x{config.height}</span></div>
          <div className="insp-body">
            <label className="field"><span className="field-label">Aspect</span><div className="seg">{(["16:9", "3:1", "4:1"] as const).map((ratio) => <button key={ratio} className={config.aspectRatio === ratio ? "on" : ""} onClick={() => setAspectRatio(ratio)}>{ratio}</button>)}</div></label>
            <div className="dual-input">
              <label className="field"><span className="field-label">Width</span><input className="studio-input" type="number" value={config.width} onChange={(event) => setConfigField("width", Number(event.target.value))} /></label>
              <label className="field"><span className="field-label">Height</span><input className="studio-input" type="number" value={config.height} onChange={(event) => setConfigField("height", Number(event.target.value))} /></label>
            </div>
            <label className="field"><span className="field-label">Layer count</span><input className="studio-input" type="number" min={1} max={7} value={config.layerCount} onChange={(event) => replaceLayerCount(Number(event.target.value))} /></label>
            {[
              ["transparentLayers", "Transparent layers"],
              ["seamlessHorizontal", "Horizontal seamless"],
              ["gameplayReadability", "Gameplay readability"],
              ["leaveGameplayCorridor", "Gameplay corridor"],
              ["avoidCenterFocalObject", "Avoid centered focal object"],
              ["noCharacters", "No characters"],
              ["noText", "No text"],
              ["noUi", "No UI"],
              ["noWatermark", "No watermark"],
            ].map(([key, label]) => (
              <label key={key} className="check">
                <input type="checkbox" checked={Boolean(config[key as keyof ParallaxProjectConfig])} onChange={(event) => setConfigField(key as keyof ParallaxProjectConfig, event.target.checked as never)} />
                <span className="box" /><span>{label}</span>
              </label>
            ))}
          </div>
        </section>

        <section className="insp-section">
          <div className="insp-h static"><span>Selected Layer</span><span className="insp-right">{selectedLayer.kind}</span></div>
          <div className="insp-body">{selectedLayerControls}</div>
        </section>

        <section className="insp-section">
          <div className="insp-h static"><span>References</span><span className="insp-right">{referenceUrls(config).length}</span></div>
          <div className="insp-body">
            {([
              ["styleReferenceUrl", "Style"],
              ["conceptReferenceUrl", "Concept"],
              ["paletteReferenceUrl", "Palette"],
            ] as Array<[keyof ParallaxProjectConfig["references"], string]>).map(([field, label]) => (
              <label key={field} className="field">
                <span className="field-label">{label}</span>
                <div className="stacked-control">
                  <input className="studio-input" value={config.references[field] || ""} onChange={(event) => setReferenceField(field, event.target.value)} />
                  <label className="btn ghost mini"><Upload size={13} />Upload<input type="file" accept="image/*" hidden onChange={(event) => uploadReference(field, event.target.files?.[0])} /></label>
                </div>
              </label>
            ))}
          </div>
        </section>
      </aside>

      {consoleDocked && (
        <section className="pipeline-console docked parallax-docked-console">
          <button className="dock-restore" onClick={() => setConsoleDocked(false)} title="Restore pipeline console">Console . {status}</button>
        </section>
      )}

      <footer className="statusbar">
        <button
          className={`status-provider ${providerConfigured ? "ok" : "needs-key"}`}
          onClick={() => !providerConfigured && openSettings("models", provider)}
          title={providerConfigured ? `${activeProviderOption.label} connected` : `Open settings to configure ${activeProviderOption.label} API key`}
        >
          <i className={`pd ${providerConfigured ? "ok" : ""} pulse`} />
          {providerConfigured ? `${activeProviderOption.label} connected` : `${activeProviderOption.label} key needed`}
        </button>
        <span>{status}</span>
        <span>{busyMode ? "working" : "idle"}</span>
        <span>model <b>{selectedProviderModelLabel}{modelSupportsQuality ? `:${gptImageQuality}` : ""}</b></span>
      </footer>

      {settingsOpen && (
        <div className="modal-backdrop">
          <section className="modal settings-modal parallax-settings-modal">
            <div className="settings-title">
              <div>
                <b>Settings</b>
                <span>Shared ssgen preferences for Sprite Sheets and Parallax Backgrounds</span>
              </div>
              <button className="icon-btn" onClick={() => setSettingsOpen(false)} title="Close settings"><X size={18} /></button>
            </div>
            <div className="settings-tabs">
              {(["filepaths", "preferences", "models"] as SettingsTab[]).map((tab) => (
                <button key={tab} className={settingsTab === tab ? "on" : ""} onClick={() => setSettingsTab(tab)}>{tab}</button>
              ))}
            </div>

            {settingsTab === "filepaths" && (
              <section className="settings-section">
                <h3><FolderOpen size={16} /> File paths</h3>
                <div className="settings-grid two">
                  <label className="field">
                    <span className="field-label">Generated cache</span>
                    <input className="studio-input" value={cacheDirInput} onChange={(event) => setCacheDirInput(event.target.value)} placeholder={cacheDir || "generated-cache"} />
                  </label>
                  <label className="field">
                    <span className="field-label">Default save location</span>
                    <input className="studio-input" value={defaultSaveLocation} onChange={(event) => setDefaultSaveLocation(event.target.value)} placeholder="Optional export folder note" />
                  </label>
                </div>
                <div className="button-row">
                  <button className="btn" onClick={setCacheDirectory}><Save size={14} />Set cache directory</button>
                  <button className="btn ghost" onClick={refreshCacheInfo}><FolderOpen size={14} />Refresh cache</button>
                </div>
              </section>
            )}

            {settingsTab === "preferences" && (
              <>
                <section className="settings-section compact">
                  <h3><Palette size={16} /> Appearance</h3>
                  <div className="settings-grid two">
                    <label className="field">
                      <span className="field-label">Theme</span>
                      <select className="studio-input" value={themeId} onChange={(event) => applyTheme(event.target.value as StudioThemeId)}>
                        {STUDIO_THEME_OPTIONS.map((theme) => <option key={theme.id} value={theme.id}>{theme.label}</option>)}
                      </select>
                    </label>
                    <label className="field">
                      <span className="field-label">Font</span>
                      <select className="studio-input" value={fontId} onChange={(event) => setFontId(event.target.value as StudioFontId)} disabled={!fontOverrideEnabled}>
                        {STUDIO_FONT_OPTIONS.map((font) => <option key={font.id} value={font.id}>{font.label}</option>)}
                      </select>
                    </label>
                    <label className="check">
                      <input type="checkbox" checked={fontOverrideEnabled} onChange={(event) => setFontOverrideEnabled(event.target.checked)} />
                      <span className="box" /><span>Override theme font</span>
                    </label>
                    <label className="field">
                      <span className="field-label">Font size <b>{fontScale.toFixed(2)}x</b></span>
                      <input className="slider" type="range" min={0.85} max={1.35} step={0.01} value={fontScale} onChange={(event) => setFontScale(Number(event.target.value))} />
                    </label>
                    <label className="field"><span className="field-label">Primary text color</span><input className="studio-input color-input" type="color" value={primaryFontColor.startsWith("#") ? primaryFontColor : "#f3f6ef"} onChange={(event) => setPrimaryFontColor(event.target.value)} /></label>
                    <label className="field"><span className="field-label">Muted text color</span><input className="studio-input color-input" type="color" value={mutedFontColor.startsWith("#") ? mutedFontColor : "#9aa3a0"} onChange={(event) => setMutedFontColor(event.target.value)} /></label>
                  </div>
                </section>
                <section className="settings-section compact">
                  <h3><Bell size={16} /> App alerts</h3>
                  <div className="settings-grid two">
                    <label className="check"><input type="checkbox" checked={completionAlertsEnabled} onChange={(event) => setCompletionAlertsEnabled(event.target.checked)} /><span className="box" /><span>Completion alerts</span></label>
                    <label className="check"><input type="checkbox" checked={completionSoundEnabled} onChange={(event) => setCompletionSoundEnabled(event.target.checked)} /><span className="box" /><span>Completion sound</span></label>
                  </div>
                </section>
              </>
            )}

            {settingsTab === "models" && (
              <section className="settings-section">
                <h3><KeyRound size={16} /> Providers</h3>
                <div className="settings-grid two">
                  {PROVIDER_OPTIONS.map((option) => {
                    const keyStatus = providerKeyStatus[option.id];
                    const test = providerKeyTests[option.id];
                    return (
                      <div key={option.id} className={`provider-key-card ${highlightProvider === option.id ? "highlight" : ""}`}>
                        <div className="provider-key-head">
                          <b>{option.label}</b>
                          <span className={keyStatus?.configured ? "ok" : ""}>{keyStatus?.configured ? `${keyStatus.source || "set"} . ${keyStatus.masked || ""}` : "not configured"}</span>
                        </div>
                        <input
                          className="studio-input"
                          type="password"
                          value={providerKeys[option.id]}
                          onChange={(event) => {
                            setProviderKeys((prev) => ({ ...prev, [option.id]: event.target.value }));
                            setProviderKeyTests((prev) => ({ ...prev, [option.id]: { state: "untested", message: "untested" } }));
                          }}
                          placeholder={`Paste ${option.label} API key for this server session`}
                        />
                        <div className="button-row">
                          <button className="btn" onClick={() => saveProviderKey(option.id)}><KeyRound size={14} />Set key</button>
                          <button className="btn ghost" onClick={() => saveProviderKey(option.id, "clear")}><Trash2 size={14} />Clear runtime</button>
                        </div>
                        <div className="provider-test-row">
                          <button className="btn ghost test-key" onClick={() => testProviderKey(option.id)} disabled={test.state === "pending"}>test key</button>
                          <span className={`provider-test-icon ${test.state}`}>
                            {test.state === "passed" ? <CircleCheck size={16} /> : test.state === "failed" ? <CircleX size={16} /> : <Circle size={16} />}
                          </span>
                          <em>{test.message}</em>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {providerKeyMessage && <p className="field-note">{providerKeyMessage}</p>}
                <p className="field-note">Runtime API keys are stored only in the running Next server process and apply to both Sprite Sheets and Parallax Backgrounds.</p>
              </section>
            )}
          </section>
        </div>
      )}

      {assetBrowserOpen && (
        <div className="modal-backdrop">
          <section className="modal parallax-asset-modal">
            <div className="modal-head">
              <div><span className="crumb">Asset Browser</span><h2>Generated backgrounds</h2></div>
              <button className="icon-btn" onClick={() => setAssetBrowserOpen(false)}><X size={16} /></button>
            </div>
            <div className="button-row">
              <button className="btn ghost" onClick={refreshCacheInfo}><FolderOpen size={14} />Refresh</button>
              <button className="btn ghost" onClick={() => projectInputRef.current?.click()}><Upload size={14} />Import Project</button>
            </div>
            <div className="parallax-cache-grid">
              {imageFiles.map((file) => {
                const src = `/api/cache/file?path=${encodeURIComponent(file.relativePath)}`;
                return (
                  <button key={file.relativePath} className="cache-candidate" onClick={() => loadCachedIntoLayer(file)} title={file.relativePath}>
                    <img src={src} alt={file.name} />
                    <span>{file.name.replace(/\.[^.]+$/, "")}</span>
                  </button>
                );
              })}
              {!imageFiles.length && <p className="field-note">No cached generated images found yet.</p>}
            </div>
          </section>
        </div>
      )}

      {editedLayer?.imageUrl && (
        <TransparencyEditor
          imageUrl={editedLayer.imageUrl}
          layerName={editedLayer.name}
          onApply={applyTransparencyEdit}
          onClose={() => setEditingTransparencyLayerId(null)}
        />
      )}

      {completionNotice && (
        <div className="completion-notice" role="status" aria-live="polite">
          <div className="completion-ring"><Sparkles size={26} /></div>
          <b>{completionNotice}</b>
          <span>Parallax task complete</span>
        </div>
      )}
    </main>
  );
}
