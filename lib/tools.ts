import type Anthropic from "@anthropic-ai/sdk";
import { openSlots } from "./data";
import { buildIcp } from "./settings";
import type { Category, Draft, Email, Escalation, Lead, Outcome, Settings, Tier } from "./types";

// Everything a single agent run can read or change. The server is stateless:
// the browser sends the CRM in, and gets the updated CRM back.
export interface RunContext {
  email: Email;
  crm: Lead[];
  settings: Settings;
  draft?: Draft;
  escalation?: Escalation;
  spam?: { reason: string };
  outcome?: Outcome;
}

export const TOOLS: Anthropic.Tool[] = [
  {
    name: "search_crm",
    description: "Look up a contact or company in the CRM. Always call this first with the sender's email address.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string", description: "Email address, name or company" } },
      required: ["query"],
    },
  },
  {
    name: "get_ideal_customer_profile",
    description: "Get the company's ideal customer profile, minimum budget and scoring guide. Call before scoring any new lead.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "check_calendar",
    description: "Get the next open slots for a 30-minute discovery call. Only offer slots returned by this tool.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "save_lead",
    description: "Create or update a lead in the CRM with a score from 0 to 100 and the reasons for it.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string" },
        email: { type: "string" },
        company: { type: "string" },
        role: { type: "string" },
        need: { type: "string", description: "One line: what they want built" },
        budget: { type: "string", description: "As stated, e.g. '$40-60k' or 'unknown'" },
        timeline: { type: "string", description: "As stated, or 'unknown'" },
        score: { type: "integer", minimum: 0, maximum: 100 },
        reasons: { type: "array", items: { type: "string" }, description: "2-4 short reasons for the score" },
        stage: { type: "string", enum: ["new", "contacted", "disqualified"] },
      },
      required: ["name", "email", "company", "need", "score", "reasons", "stage"],
    },
  },
  {
    name: "draft_reply",
    description:
      "Write a reply for a human to review. Nothing is sent until a person approves it. Reply in the sender's language.",
    input_schema: {
      type: "object",
      properties: {
        subject: { type: "string" },
        body: { type: "string" },
        language: { type: "string", enum: ["en", "ar"] },
        purpose: { type: "string", description: "e.g. book discovery call, ask qualifying questions, acknowledge issue, polite decline" },
      },
      required: ["subject", "body", "language", "purpose"],
    },
  },
  {
    name: "escalate_to_human",
    description: "Route the email to a human team. Use for support issues, billing, and anything risky or unclear.",
    input_schema: {
      type: "object",
      properties: {
        team: { type: "string", enum: ["support", "sales", "billing", "management"] },
        priority: { type: "string", enum: ["low", "normal", "high", "urgent"] },
        reason: { type: "string" },
      },
      required: ["team", "priority", "reason"],
    },
  },
  {
    name: "mark_spam",
    description: "Mark the email as spam. No reply will be drafted.",
    input_schema: {
      type: "object",
      properties: { reason: { type: "string" } },
      required: ["reason"],
    },
  },
  {
    name: "complete_triage",
    description: "Finish. Call exactly once, as the last step.",
    input_schema: {
      type: "object",
      properties: {
        category: { type: "string", enum: ["new_lead", "existing_customer", "support", "spam", "other"] },
        summary: { type: "string", description: "One sentence on what you did and why" },
      },
      required: ["category", "summary"],
    },
  },
];

export function tierFor(score: number): Tier {
  if (score >= 70) return "hot";
  if (score >= 40) return "warm";
  if (score >= 10) return "cold";
  return "unqualified";
}

type Input = Record<string, any>;

export function runTool(ctx: RunContext, name: string, input: Input): unknown {
  switch (name) {
    case "search_crm": {
      const q = String(input.query ?? "").toLowerCase().trim();
      const hits = ctx.crm.filter(
        (l) =>
          l.email.toLowerCase() === q ||
          (q.length > 2 && (l.name.toLowerCase().includes(q) || l.company.toLowerCase().includes(q)))
      );
      return hits.length ? { found: true, contacts: hits } : { found: false };
    }
    case "get_ideal_customer_profile":
      return buildIcp(ctx.settings);
    case "check_calendar":
      return { slots: openSlots(new Date(ctx.email.receivedAt)) };
    case "save_lead": {
      const score = Math.max(0, Math.min(100, Math.round(Number(input.score) || 0)));
      // The lead must be the sender. The agent can't write anyone else into the CRM.
      const email = ctx.email.fromEmail;
      const existing = ctx.crm.find((l) => l.email === email);
      const lead: Lead = {
        ...(existing ?? {}),
        email,
        name: input.name || ctx.email.fromName,
        company: input.company || "Unknown",
        role: input.role,
        need: input.need,
        budget: input.budget,
        timeline: input.timeline,
        score,
        tier: tierFor(score),
        reasons: Array.isArray(input.reasons) ? input.reasons.slice(0, 4).map(String) : [],
        stage: existing?.stage === "customer" ? "customer" : (input.stage ?? "new"),
        lastUpdated: new Date().toISOString(),
        sourceEmailId: ctx.email.id,
      };
      ctx.crm = existing ? ctx.crm.map((l) => (l.email === email ? lead : l)) : [...ctx.crm, lead];
      return { saved: true, tier: lead.tier, score };
    }
    case "draft_reply": {
      ctx.draft = {
        emailId: ctx.email.id,
        to: ctx.email.fromEmail, // replies only ever go back to the sender
        subject: String(input.subject ?? `Re: ${ctx.email.subject}`),
        body: String(input.body ?? ""),
        language: input.language === "ar" ? "ar" : "en",
        purpose: String(input.purpose ?? ""),
        status: "pending",
      };
      return { drafted: true, status: "waiting for human approval" };
    }
    case "escalate_to_human": {
      ctx.escalation = {
        emailId: ctx.email.id,
        team: input.team,
        priority: input.priority,
        reason: String(input.reason ?? ""),
      };
      return { routed: true, team: input.team };
    }
    case "mark_spam":
      ctx.spam = { reason: String(input.reason ?? "") };
      return { marked: true };
    case "complete_triage":
      ctx.outcome = { category: input.category as Category, summary: String(input.summary ?? "") };
      return { done: true };
    default:
      return { error: `Unknown tool ${name}` };
  }
}
