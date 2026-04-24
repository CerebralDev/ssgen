import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function findCreditBalance(value: unknown): number | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;

  for (const key of [
    "availableCredits",
    "available_credits",
    "availableBalance",
    "available_balance",
    "currentBalance",
    "current_balance",
    "credits",
    "balance",
    "remaining",
    "remainingCredits",
  ]) {
    const candidate = record[key];
    if (typeof candidate === "number" && Number.isFinite(candidate)) return candidate;
    if (typeof candidate === "string") {
      const parsed = Number(candidate);
      if (Number.isFinite(parsed)) return parsed;
    }
  }

  for (const nested of Object.values(record)) {
    const found = findCreditBalance(nested);
    if (found !== null) return found;
  }

  return null;
}

export async function GET() {
  const key = process.env.FAL_ADMIN_KEY || process.env.FAL_KEY;
  if (!key) {
    return NextResponse.json({
      availableCredits: null,
      currency: "USD",
      source: "manual",
      note: "No fal API key is configured for billing lookup.",
    });
  }

  try {
    const response = await fetch("https://api.fal.ai/v1/account/billing?expand=credits", {
      headers: {
        Authorization: key.startsWith("Key ") ? key : `Key ${key}`,
      },
      cache: "no-store",
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return NextResponse.json({
        availableCredits: null,
        currency: "USD",
        source: "manual",
        note: data?.detail || data?.error || `fal billing lookup returned ${response.status}.`,
      });
    }

    const availableCredits = findCreditBalance(data);
    return NextResponse.json({
      availableCredits,
      currency: "USD",
      source: availableCredits === null ? "manual" : "fal",
      note: availableCredits === null ? "fal billing responded, but a credit balance was not present." : undefined,
    });
  } catch (error) {
    return NextResponse.json({
      availableCredits: null,
      currency: "USD",
      source: "manual",
      note: error instanceof Error ? error.message : "Unable to read fal billing.",
    });
  }
}
