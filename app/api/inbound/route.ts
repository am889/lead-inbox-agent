import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { runAgent } from "@/lib/agent";
import { simulateAgent } from "@/lib/simulate";
import { normalizeSettings } from "@/lib/settings";
import type { AgentRequest, Email } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

// Inbound webhook: lets any email tool (n8n, Zapier, Make, Postmark, a Gmail or
// Outlook trigger) hand one email to the agent and get the decision back as JSON.
// The tool then creates a Gmail/Outlook DRAFT or posts to Slack. This endpoint
// never sends mail. It is off until INBOUND_TOKEN is set.

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export async function POST(req: Request) {
  const token = process.env.INBOUND_TOKEN;
  if (!token) {
    return NextResponse.json({ error: "Inbound endpoint is off. Set INBOUND_TOKEN to turn it on." }, { status: 503 });
  }
  const sent = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!same(sent, token)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Accepts our own field names and Postmark's inbound format (From, FromName, Subject, TextBody).
  const fromEmail = str(b.from ?? b.From, 200);
  const body = str(b.body ?? b.TextBody ?? b.text, 20000);
  if (!/\S+@\S+\.\S+/.test(fromEmail) || !body.trim()) {
    return NextResponse.json({ error: "Send at least { from, subject, body }" }, { status: 400 });
  }
  if (body.length > 5000) return NextResponse.json({ error: "Email body too long (max 5000 characters)" }, { status: 413 });

  const email: Email = {
    id: `in-${Date.now()}`,
    fromName: str(b.fromName ?? b.FromName, 120) || fromEmail.split("@")[0],
    fromEmail,
    subject: str(b.subject ?? b.Subject, 300) || "(no subject)",
    body,
    receivedAt: new Date().toISOString(),
    lang: /[؀-ۿ]/.test(body) ? "ar" : "en",
  };

  // The caller can pass the contacts it already knows (so existing customers are recognised).
  const crm = Array.isArray(b.crm) ? (b.crm.slice(0, 200) as AgentRequest["crm"]) : [];
  const request: AgentRequest = { email, crm, settings: normalizeSettings(b.settings) };

  const key = process.env.ANTHROPIC_API_KEY;
  const result = key ? await runAgent(request, key) : simulateAgent(request);
  if (result.error) return NextResponse.json({ error: result.error }, { status: 502 });

  const lead = result.crm.find((l) => l.email === fromEmail);
  return NextResponse.json({
    mode: result.mode,
    category: result.outcome?.category ?? "other",
    summary: result.outcome?.summary ?? "",
    lead: lead && lead.score !== undefined ? { score: lead.score, tier: lead.tier, reasons: lead.reasons, company: lead.company, need: lead.need } : null,
    draft: result.draft ? { to: result.draft.to, subject: result.draft.subject, body: result.draft.body, language: result.draft.language } : null,
    escalation: result.escalation ?? null,
    spam: result.spam ?? null,
    steps: result.steps.filter((s) => s.kind === "tool").map((s) => s.tool),
  });
}
