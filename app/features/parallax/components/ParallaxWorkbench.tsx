"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import Link from "next/link";
import {
  Bell,
  BellOff,
  Download,
  Eye,
  FileJson,
  FolderOpen,
  Image as ImageIcon,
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
const THEME_OPTIONS = ["cyan", "amber", "graphite", "noir", "contrast", "paper-dawn"] as const;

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

function downloadUrl(href: string | undefined, filename: string) {
  if (!href) return;
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  link.target = "_blank";
  link.click();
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

export function ParallaxWorkbench() {
  const [config, setConfig] = useState<ParallaxProjectConfig>(() => createDefaultParallaxProject());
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
  const [completionNotice, setCompletionNotice] = useState<string | null>(null);
  const [themeId, setThemeId] = useState<(typeof THEME_OPTIONS)[number]>("cyan");
  const [themeOpen, setThemeOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [assetBrowserOpen, setAssetBrowserOpen] = useState(false);
  const [cacheFiles, setCacheFiles] = useState<CachedFile[]>([]);
  const [cacheDir, setCacheDir] = useState("");
  const [providerKeys, setProviderKeys] = useState<Record<ProviderId, string>>({ fal: "", openai: "" });
  const [providerKeyStatus, setProviderKeyStatus] = useState<Record<ProviderId, ProviderKeyStatus>>({
    fal: { configured: false },
    openai: { configured: false },
  });
  const [regenerateMode, setRegenerateMode] = useState<RegenerateMode>("fresh");
  const [regenerateGuidance, setRegenerateGuidance] = useState("");
  const [seamGuidance, setSeamGuidance] = useState("");
  const [editingTransparencyLayerId, setEditingTransparencyLayerId] = useState<string | null>(null);
  const projectInputRef = useRef<HTMLInputElement | null>(null);
  const layerImageInputRef = useRef<HTMLInputElement | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);

  const selectedLayer = config.layers.find((layer) => layer.id === selectedLayerId) || config.layers[0];
  const activeModelOptions = MODEL_OPTIONS[provider];
  const modelSupportsQuality = supportsQuality(provider, imageModel);
  const effectiveSelectedLayerIds = selectedLayerIds.length ? selectedLayerIds : [selectedLayer.id];
  const readyCount = config.layers.filter((layer) => layer.imageUrl).length;
  const imageFiles = cacheFiles.filter(isImageFile).sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  const editedLayer = editingTransparencyLayerId ? config.layers.find((layer) => layer.id === editingTransparencyLayerId) : null;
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
  }, []);

  const addLog = (message: string, level: LogLevel = "info", detail?: string) => {
    setPipelineLogs((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, at: new Date().toLocaleTimeString(), level, message, detail },
    ].slice(-160));
  };

  const showCompletion = (message: string) => {
    if (!completionAlertsEnabled) return;
    setCompletionNotice(message);
    window.setTimeout(() => setCompletionNotice(null), 2200);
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
    setSelectedLayerId(layerId);
    setPromptMode("singleLayer");
    if (!append) setSelectedLayerIds([layerId]);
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
      if (data.providers) setProviderKeyStatus(data.providers);
    } catch {
      addLog("Provider key status unavailable", "warn");
    }
  };

  const saveProviderKey = async (providerId: ProviderId, action?: "clear") => {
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
    if (action === "clear") setProviderKeys((prev) => ({ ...prev, [providerId]: "" }));
    addLog(action === "clear" ? "Provider key cleared" : "Provider key set", "success", providerId);
  };

  const refreshCacheInfo = async () => {
    try {
      const response = await fetch("/api/cache");
      const data = await response.json();
      setCacheDir(data.dir || "");
      setCacheFiles(data.files || []);
    } catch {
      addLog("Cache browser unavailable", "warn");
    }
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
    recordPrompt(layerId, mode, prompt);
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
    updateLayer(layerId, { status: "generating", error: undefined });
    addLog("POST /api/remove-background", "info", layer.name);
    try {
      const response = await fetch("/api/remove-background", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl: layer.imageUrl }),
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
      data-font="inter"
      style={{
        "--app-font-scale": 1,
        "--app-font-color": "oklch(0.97 0.004 265)",
        "--app-muted-color": "oklch(0.72 0.02 225)",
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
          <button className="btn ghost" onClick={() => setSettingsOpen(true)}><Settings size={15} />Settings</button>
          <button className="btn ghost" onClick={exportManifest}><Download size={15} />Export</button>
          <button className="btn ghost" onClick={generateConcept} disabled={Boolean(busyMode)}><Sparkles size={15} />Concept</button>
          <button className="btn ghost" onClick={() => generateLayerBatch(effectiveSelectedLayerIds)} disabled={Boolean(busyMode)}><Wand2 size={15} />Selected</button>
          <button className="btn ghost" onClick={() => generateLayerBatch(config.layers.map((layer) => layer.id))} disabled={Boolean(busyMode)}><Layers size={15} />All</button>
          <button className="btn primary" onClick={runPipeline} disabled={Boolean(busyMode)}>
            {busyMode ? <Loader2 className="spin" size={15} /> : <Play size={15} />}
            Run
          </button>
        </div>
        {themeOpen && (
          <div className="theme-popover">
            <div className="tweaks-head"><b>Theme</b><button onClick={() => setThemeOpen(false)}>x</button></div>
            <div className="theme-grid">
              {THEME_OPTIONS.map((theme) => (
                <button key={theme} className={themeId === theme ? "on" : ""} onClick={() => setThemeId(theme)}>{theme}</button>
              ))}
            </div>
          </div>
        )}
      </header>

      <aside className="rail parallax-rail">
        <section className="rail-section parallax-left-layers">
          <div className="rail-title"><span>Layers</span><b>{readyCount}/{config.layers.length}</b></div>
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
                  <em>{layer.source || "empty"} . speed {layer.parallaxSpeed.toFixed(2)} . y {layer.yOffset || 0}</em>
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
                  {layer.imageUrl ? "img" : layer.status || "idle"}
                </span>
              </button>
            ))}
          </div>
          <div className="button-row">
            <button className="btn ghost mini" onClick={addCustomLayer}><Layers size={14} />Add</button>
            <button className="btn ghost mini" onClick={() => moveLayer(selectedLayer.id, -1)}>Up</button>
            <button className="btn ghost mini" onClick={() => moveLayer(selectedLayer.id, 1)}>Down</button>
            <button className="btn ghost mini" onClick={() => removeLayer(selectedLayer.id)} disabled={config.layers.length <= 1}><Trash2 size={14} />Remove</button>
          </div>
          <div className="button-row">
            <button className="btn primary mini" onClick={() => generateLayerBatch(effectiveSelectedLayerIds)} disabled={Boolean(busyMode)}><Wand2 size={14} />Generate selected</button>
            <button className="btn ghost mini" onClick={() => cleanupLayerBatch(effectiveSelectedLayerIds)} disabled={Boolean(busyMode)}><Sparkles size={14} />Clean selected</button>
          </div>
          <div className="button-row">
            <button className="btn ghost mini" onClick={() => setAssetBrowserOpen(true)}><FolderOpen size={14} />Browse</button>
            <button className="btn ghost mini" onClick={() => layerImageInputRef.current?.click()}><Upload size={14} />Load image</button>
            <button className="btn ghost mini" disabled={!selectedLayer.imageUrl} onClick={() => setEditingTransparencyLayerId(selectedLayer.id)}><ImageIcon size={14} />Erase</button>
          </div>
          <input ref={layerImageInputRef} type="file" accept="image/*" hidden onChange={(event) => uploadLayerImage(event.target.files?.[0])} />
        </section>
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
              onLayerChange={updateLayer}
            />
            <section className="parallax-prompt-panel">
              <div className="section-h">
                <span className="crumb">Prompt</span>
                <h2>{builtPrompt.expectedOutput}</h2>
                <span className="sub">{builtPrompt.suggestedOutputFormat}</span>
              </div>
              <pre>{builtPrompt.prompt}</pre>
            </section>
            {!consoleDocked && (
              <section className={`pipeline-console parallax-console ${busyMode ? "busy" : "idle"}`}>
                <div className="pipeline-console-head">
                  <div>
                    <span className="crumb">Parallax console</span>
                    <h3>{status}</h3>
                  </div>
                  <div className="console-actions">
                    <button className={`btn ghost mini ${autoScrollLog ? "on" : ""}`} onClick={() => setAutoScrollLog((value) => !value)}>Auto-scroll {autoScrollLog ? "on" : "off"}</button>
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
              <span className="field-label">Regenerate</span>
              <div className="seg">
                <button className={regenerateMode === "fresh" ? "on" : ""} onClick={() => setRegenerateMode("fresh")}>Fresh</button>
                <button className={regenerateMode === "tweakExisting" ? "on" : ""} onClick={() => setRegenerateMode("tweakExisting")}>Tweak existing</button>
              </div>
            </label>
            <label className="field">
              <span className="field-label">Regen guidance</span>
              <textarea className="studio-textarea compact" rows={3} value={regenerateGuidance} onChange={(event) => setRegenerateGuidance(event.target.value)} placeholder="Optional. Make this layer darker, remove the center landmark, add more moss..." />
            </label>
            <label className="field">
              <span className="field-label">Seam guidance</span>
              <textarea className="studio-textarea compact" rows={3} value={seamGuidance} onChange={(event) => setSeamGuidance(event.target.value)} placeholder="Optional. Preserve trees, only smooth the left/right join." />
            </label>
            <div className="button-row">
              <button className="btn primary" onClick={() => generateLayerBatch(effectiveSelectedLayerIds)} disabled={Boolean(busyMode)}><Wand2 size={14} />Selected</button>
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
        <span>{status}</span>
        <span>{busyMode ? "working" : "idle"}</span>
        <span>{provider} / {imageModel}</span>
      </footer>

      {settingsOpen && (
        <div className="modal-backdrop">
          <section className="modal parallax-settings-modal">
            <div className="modal-head">
              <div><span className="crumb">Settings</span><h2>Parallax Backgrounds</h2></div>
              <button className="icon-btn" onClick={() => setSettingsOpen(false)}><X size={16} /></button>
            </div>
            <div className="settings-grid">
              {PROVIDER_OPTIONS.map((option) => (
                <section key={option.id} className="settings-card">
                  <div className="rail-title"><span>{option.label}</span><b>{providerKeyStatus[option.id]?.configured ? providerKeyStatus[option.id].source || "set" : "missing"}</b></div>
                  <input className="studio-input" type="password" value={providerKeys[option.id]} onChange={(event) => setProviderKeys((prev) => ({ ...prev, [option.id]: event.target.value }))} placeholder="Runtime API key" />
                  <div className="button-row">
                    <button className="btn" onClick={() => saveProviderKey(option.id)}>Set</button>
                    <button className="btn ghost" onClick={() => saveProviderKey(option.id, "clear")}>Clear</button>
                  </div>
                </section>
              ))}
              <section className="settings-card">
                <div className="rail-title"><span>Project</span><b>json</b></div>
                <div className="button-row">
                  <button className="btn" onClick={exportProject}><Save size={14} />Export Project</button>
                  <button className="btn ghost" onClick={() => projectInputRef.current?.click()}><Upload size={14} />Import Project</button>
                </div>
                <input ref={projectInputRef} hidden type="file" accept="application/json,.json" onChange={(event) => importProject(event.target.files?.[0])} />
              </section>
              <section className="settings-card">
                <div className="rail-title"><span>Cache</span><b>{imageFiles.length}</b></div>
                <p className="field-note">{cacheDir || "Default generated-cache"}</p>
                <button className="btn ghost" onClick={refreshCacheInfo}><FolderOpen size={14} />Refresh cache</button>
              </section>
              <section className="settings-card">
                <div className="rail-title"><span>Alerts</span><b>{completionAlertsEnabled ? "on" : "off"}</b></div>
                <button className={`btn ghost ${completionAlertsEnabled ? "on" : ""}`} onClick={() => setCompletionAlertsEnabled((value) => !value)}>
                  {completionAlertsEnabled ? <Bell size={14} /> : <BellOff size={14} />}
                  Completion alerts
                </button>
              </section>
            </div>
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
