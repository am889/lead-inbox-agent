import type { Settings } from "./types";

// Everything a non-developer can change in the Settings panel. These values are
// sent with every request, so the same deployed app can be tuned to any business.
export const DEFAULT_SETTINGS: Settings = {
  companyName: "Brightline Studio",
  whatWeDo: "a web and mobile product studio with teams in Cairo and Dubai",
  senderName: "Ali",
  senderTitle: "Partnerships, Brightline Studio",
  careersUrl: "brightline.studio/careers",
  idealCustomer:
    "B2B or consumer companies with 20 to 500 employees, mainly fintech, e-commerce, healthcare and logistics, in Egypt or the GCC",
  services: "Mobile apps (iOS/Android), Web platforms, E-commerce builds, Product design and UX",
  decisionMakers: "Founder, CEO, CTO, Head of Product, Product Manager, Marketing Director, COO",
  disqualifiers: "Job or internship requests, Agencies or vendors selling to us, Budget far below minimum, Spam or link offers",
  minBudgetUsd: 15000,
  goodTimeline: "Wants to start within 3 months",
  tone: "Plain, warm and short",
  maxWords: 120,
  extraRules: "",
};

const TEXT_KEYS = [
  "companyName", "whatWeDo", "senderName", "senderTitle", "careersUrl", "idealCustomer",
  "services", "decisionMakers", "disqualifiers", "goodTimeline", "tone",
] as const;

// Accepts anything (the browser or a stranger) and returns safe, bounded settings.
export function normalizeSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: Settings = { ...DEFAULT_SETTINGS };
  for (const k of TEXT_KEYS) {
    const v = r[k];
    if (typeof v === "string" && v.trim()) out[k] = v.trim().slice(0, 600);
  }
  out.extraRules = typeof r.extraRules === "string" ? r.extraRules.trim().slice(0, 1500) : "";
  const budget = Number(r.minBudgetUsd);
  if (Number.isFinite(budget)) out.minBudgetUsd = Math.min(10_000_000, Math.max(0, Math.round(budget)));
  const words = Number(r.maxWords);
  if (Number.isFinite(words)) out.maxWords = Math.min(300, Math.max(30, Math.round(words)));
  return out;
}

const list = (t: string) => t.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);

// What the get_ideal_customer_profile tool returns to the agent.
export function buildIcp(s: Settings) {
  return {
    idealCustomer: s.idealCustomer,
    services: list(s.services),
    minimumBudgetUsd: s.minBudgetUsd,
    goodTimeline: s.goodTimeline,
    decisionMakers: list(s.decisionMakers),
    scoringGuide: {
      "70-100 (hot)": "Clear need that matches our services, budget at or above the minimum, good timeline, sender can decide",
      "40-69 (warm)": "Good fit but budget or timeline unknown or later",
      "10-39 (cold)": "Weak fit: small budget, vague need, or far timeline",
      "0-9 (unqualified)": "Not a buyer: job seekers, vendors pitching services, students, spam",
    },
    disqualifiers: list(s.disqualifiers),
  };
}
