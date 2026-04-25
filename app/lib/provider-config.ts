export type ProviderId = "fal" | "openai";

export type FalImageModel = "nano-banana-pro" | "gpt-image-2";
export type OpenAiImageModel = "gpt-image-2" | "gpt-image-1.5" | "gpt-image-1" | "gpt-image-1-mini";
export type ImageModel = FalImageModel | OpenAiImageModel;
export type GptImageQuality = "low" | "medium" | "high";

export interface ProviderModelOption {
  id: ImageModel;
  label: string;
  detail: string;
  supportsQuality: boolean;
}

export const PROVIDER_OPTIONS: Array<{ id: ProviderId; label: string; detail: string }> = [
  { id: "fal", label: "fal.ai", detail: "Hosted fal image endpoints" },
  { id: "openai", label: "OpenAI", detail: "Direct OpenAI Image API" },
];

export const MODEL_OPTIONS: Record<ProviderId, ProviderModelOption[]> = {
  fal: [
    {
      id: "nano-banana-pro",
      label: "Nano Banana Pro",
      detail: "fal-ai/nano-banana-pro",
      supportsQuality: false,
    },
    {
      id: "gpt-image-2",
      label: "GPT Image 2 via fal",
      detail: "openai/gpt-image-2 on fal",
      supportsQuality: true,
    },
  ],
  openai: [
    {
      id: "gpt-image-2",
      label: "GPT Image 2",
      detail: "Latest direct OpenAI image model",
      supportsQuality: true,
    },
    {
      id: "gpt-image-1.5",
      label: "GPT Image 1.5",
      detail: "Previous high-quality GPT Image model",
      supportsQuality: true,
    },
    {
      id: "gpt-image-1",
      label: "GPT Image 1",
      detail: "Earlier GPT Image model",
      supportsQuality: true,
    },
    {
      id: "gpt-image-1-mini",
      label: "GPT Image 1 Mini",
      detail: "Lower-cost GPT Image model",
      supportsQuality: true,
    },
  ],
};

export function defaultModelForProvider(provider: ProviderId): ImageModel {
  return MODEL_OPTIONS[provider][0].id;
}

export function isProviderId(value: unknown): value is ProviderId {
  return value === "fal" || value === "openai";
}

export function modelBelongsToProvider(provider: ProviderId, model: unknown): model is ImageModel {
  return typeof model === "string" && MODEL_OPTIONS[provider].some((option) => option.id === model);
}

export function getModelLabel(provider: ProviderId, model: ImageModel) {
  return MODEL_OPTIONS[provider].find((option) => option.id === model)?.label || model;
}

export function supportsQuality(provider: ProviderId, model: ImageModel) {
  return MODEL_OPTIONS[provider].find((option) => option.id === model)?.supportsQuality ?? false;
}

export function normalizeProviderSelection(input: {
  provider?: unknown;
  imageProvider?: unknown;
  model?: unknown;
  imageModel?: unknown;
}): { provider: ProviderId; model: ImageModel } {
  const provider = isProviderId(input.provider)
    ? input.provider
    : isProviderId(input.imageProvider)
    ? input.imageProvider
    : "fal";
  const rawModel = input.model ?? input.imageModel;
  const model = modelBelongsToProvider(provider, rawModel)
    ? rawModel
    : defaultModelForProvider(provider);
  return { provider, model };
}

