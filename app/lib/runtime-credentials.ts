import { ProviderId } from "./provider-config";

type RuntimeCredentialStore = Partial<Record<ProviderId, string>>;

const globalStore = globalThis as typeof globalThis & {
  __ssgenRuntimeCredentials?: RuntimeCredentialStore;
};

function store() {
  if (!globalStore.__ssgenRuntimeCredentials) {
    globalStore.__ssgenRuntimeCredentials = {};
  }
  return globalStore.__ssgenRuntimeCredentials;
}

export function setRuntimeCredential(provider: ProviderId, key: string) {
  const trimmed = key.trim();
  if (!trimmed) {
    delete store()[provider];
    return;
  }
  store()[provider] = trimmed;
}

export function clearRuntimeCredential(provider: ProviderId) {
  delete store()[provider];
}

export function getRuntimeCredential(provider: ProviderId) {
  return store()[provider];
}

export function getProviderCredential(provider: ProviderId) {
  return getRuntimeCredential(provider) || process.env[provider === "fal" ? "FAL_KEY" : "OPENAI_API_KEY"];
}

export function maskCredential(key?: string) {
  if (!key) return null;
  const compact = key.replace(/^Bearer\s+/i, "").replace(/^Key\s+/i, "");
  if (compact.length <= 8) return "*".repeat(compact.length);
  return `${compact.slice(0, 4)}...${compact.slice(-4)}`;
}

export function credentialStatus(provider: ProviderId) {
  const runtime = getRuntimeCredential(provider);
  const env = process.env[provider === "fal" ? "FAL_KEY" : "OPENAI_API_KEY"];
  const key = runtime || env;
  return {
    configured: Boolean(key),
    source: runtime ? "runtime" : env ? "env" : "missing",
    masked: maskCredential(key),
  };
}

