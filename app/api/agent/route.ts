import { NextResponse } from "next/server";
import { runAgent } from "@/lib/agent";
import { simulateAgent } from "@/lib/simulate";
import { normalizeSettings } from "@/lib/settings";
import type { AgentRequest } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

// Simple per-instance rate limit so a public demo can't burn through API credit.
const hits = new Map<string, number[]>();
const LIMIT = Number(process.env.RATE_LIMIT_PER_HOUR || 40);

function allowed(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 3600_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length <= LIMIT;
}

export async function GET() {
  return NextResponse.json({ mode: process.env.ANTHROPIC_API_KEY ? "live" : "simulation" });
}

export async function POST(req: Request) {
  let body: AgentRequest;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body?.email?.body || !Array.isArray(body.crm)) {
    return NextResponse.json({ error: "Send { email, crm }" }, { status: 400 });
  }
  if (body.email.body.length > 5000 || body.crm.length > 200) {
    return NextResponse.json({ error: "Email or CRM too large for the demo" }, { status: 413 });
  }

  body.settings = normalizeSettings(body.settings);

  // A visitor can bring their own key: used for this request only, never stored or logged.
  const userKey = req.headers.get("x-user-api-key")?.trim();
  if (userKey) {
    if (!/^sk-ant-[\w-]{20,}$/.test(userKey)) {
      return NextResponse.json({ error: "That does not look like an Anthropic API key (it starts with sk-ant-)." }, { status: 400 });
    }
    return NextResponse.json(await runAgent(body, userKey));
  }

  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return NextResponse.json(simulateAgent(body));

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowed(ip)) {
    return NextResponse.json({ error: "Demo limit reached for this hour. Try again later." }, { status: 429 });
  }
  // If the owner's key fails (no credit, revoked), the demo keeps working in simulation.
  const result = await runAgent(body, key);
  return NextResponse.json(result.error ? simulateAgent(body) : result);
}
