import { NextRequest, NextResponse } from "next/server";
import { getProviderCredential } from "../../../lib/runtime-credentials";
import { isProviderId, type ProviderId } from "../../../lib/provider-config";

export const dynamic = "force-dynamic";

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function testOpenAiKey(key: string) {
  const response = await fetchWithTimeout("https://api.openai.com/v1/models", {
    headers: { Authorization: `Bearer ${key}` },
    cache: "no-store",
  });

  return {
    ok: response.ok,
    status: response.status,
    message: response.ok ? "test passed" : response.status === 401 ? "test failed: invalid key" : `test failed: HTTP ${response.status}`,
  };
}

async function testFalKey(key: string) {
  const response = await fetchWithTimeout("https://queue.fal.run/fal-ai/nano-banana-pro/requests/ssgen-key-test/status", {
    headers: { Authorization: `Key ${key}` },
    cache: "no-store",
  });

  const authFailed = response.status === 401 || response.status === 403;
  return {
    ok: !authFailed,
    status: response.status,
    message: authFailed ? "test failed: invalid key" : "test passed",
  };
}

export async function POST(request: NextRequest) {
  try {
    const { provider, key } = await request.json();
    if (!isProviderId(provider)) {
      return NextResponse.json({ error: "Provider is required" }, { status: 400 });
    }

    const testKey = typeof key === "string" && key.trim() ? key.trim() : getProviderCredential(provider as ProviderId);
    if (!testKey) {
      return NextResponse.json({ ok: false, message: "test failed: no key configured" }, { status: 400 });
    }

    const result = provider === "openai"
      ? await testOpenAiKey(testKey)
      : await testFalKey(testKey);

    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch (error) {
    const message = error instanceof Error && error.name === "AbortError"
      ? "test failed: timed out"
      : error instanceof Error && error.message
      ? `test failed: ${error.message}`
      : "test failed";
    return NextResponse.json({ ok: false, message }, { status: 500 });
  }
}
