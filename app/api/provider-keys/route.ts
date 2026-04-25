import { NextRequest, NextResponse } from "next/server";
import { clearRuntimeCredential, credentialStatus, setRuntimeCredential } from "../../lib/runtime-credentials";
import { isProviderId, PROVIDER_OPTIONS } from "../../lib/provider-config";

export const dynamic = "force-dynamic";

function allStatuses() {
  return Object.fromEntries(PROVIDER_OPTIONS.map((provider) => [provider.id, credentialStatus(provider.id)]));
}

export async function GET() {
  return NextResponse.json({ providers: allStatuses() });
}

export async function POST(request: NextRequest) {
  try {
    const { provider, key, action } = await request.json();
    if (!isProviderId(provider)) {
      return NextResponse.json({ error: "Provider is required" }, { status: 400 });
    }

    if (action === "clear") {
      clearRuntimeCredential(provider);
    } else if (typeof key === "string" && key.trim()) {
      setRuntimeCredential(provider, key);
    } else {
      return NextResponse.json({ error: "API key is required" }, { status: 400 });
    }

    return NextResponse.json({ providers: allStatuses() });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update provider key" },
      { status: 500 }
    );
  }
}

