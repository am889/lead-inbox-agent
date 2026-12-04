export type Lang = "en" | "ar";

export interface Email {
  id: string;
  fromName: string;
  fromEmail: string;
  subject: string;
  body: string;
  receivedAt: string; // ISO
  lang: Lang;
}

export type Tier = "hot" | "warm" | "cold" | "unqualified";
export type Stage = "new" | "contacted" | "customer" | "disqualified";

export interface Lead {
  email: string;
  name: string;
  company: string;
  role?: string;
  need?: string;
  budget?: string;
  timeline?: string;
  score?: number;
  tier?: Tier;
  reasons?: string[];
  stage: Stage;
  lastUpdated: string;
  sourceEmailId?: string;
}

export interface Draft {
  emailId: string;
  to: string;
  subject: string;
  body: string;
  language: Lang;
  purpose: string;
  status: "pending" | "approved" | "rejected";
}

export interface Escalation {
  emailId: string;
  team: "support" | "sales" | "billing" | "management";
  priority: "low" | "normal" | "high" | "urgent";
  reason: string;
}

export type Category =
  | "new_lead"
  | "existing_customer"
  | "support"
  | "spam"
  | "other";

export interface Outcome {
  category: Category;
  summary: string;
}

export interface Step {
  kind: "thinking" | "tool";
  text?: string;
  tool?: string;
  input?: unknown;
  output?: unknown;
}

export interface Settings {
  companyName: string;
  whatWeDo: string;
  senderName: string;
  senderTitle: string;
  careersUrl: string;
  idealCustomer: string;
  services: string;
  decisionMakers: string;
  disqualifiers: string;
  minBudgetUsd: number;
  goodTimeline: string;
  tone: string;
  maxWords: number;
  extraRules: string;
}

export interface AgentRequest {
  email: Email;
  crm: Lead[];
  settings: Settings;
}

export interface AgentResult {
  mode: "live" | "simulation";
  model?: string;
  steps: Step[];
  crm: Lead[];
  draft?: Draft;
  escalation?: Escalation;
  spam?: { reason: string };
  outcome?: Outcome;
  durationMs: number;
  error?: string;
}
