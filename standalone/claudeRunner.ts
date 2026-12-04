// Runner for the standalone demo page published on claude.ai. When the page can
// ask Claude (the viewer's own Claude account), the real agent runs with the same
// tools and prompt as the server version. Otherwise it falls back to simulation.
import { emailAsUserMessage, systemPrompt } from "@/lib/prompt";
import type { Runner } from "@/lib/runner";
import { simulateAgent } from "@/lib/simulate";
import { runTool, TOOLS, type RunContext } from "@/lib/tools";
import type { AgentResult, Step } from "@/lib/types";

type Sample = ((input: string, opts?: Record<string, unknown>) => Promise<{ text: string }>) | null;

let samplePromise: Promise<Sample> | null = null;

function getSample(): Promise<Sample> {
  if (!samplePromise) {
    samplePromise = (async () => {
      const w = window as any;
      for (let i = 0; i < 20 && !w.claude?.use; i++) await new Promise((r) => setTimeout(r, 250));
      if (!w.claude?.use) return null;
      try {
        return (await w.claude.use("sample")) ?? null;
      } catch {
        return null;
      }
    })();
  }
  return samplePromise;
}

let forcedSimulation = false;

export const claudeRunner: Runner = {
  async mode() {
    return (await getSample()) && !forcedSimulation ? "live" : "simulation";
  },
  async run(req) {
    const sample = await getSample();
    if (!sample || forcedSimulation) return simulateAgent(req);

    const started = Date.now();
    const ctx: RunContext = { email: req.email, crm: [...req.crm], settings: req.settings };
    const steps: Step[] = [];
    const tools = TOOLS.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.input_schema,
      execute: async (input: Record<string, unknown>) => {
        const output = runTool(ctx, t.name, input ?? {});
        steps.push({ kind: "tool", tool: t.name, input, output });
        return output;
      },
    }));
    const today = new Date(req.email.receivedAt).toDateString();
    const prompt = `${systemPrompt(today, req.settings)}\n\n${emailAsUserMessage(req.email)}\n\nUse your tools now. When complete_triage is done, reply with one short sentence.`;

    try {
      const res = await sample(prompt, { tools, modelTier: "default", cache: false });
      if (!ctx.outcome && res.text) steps.push({ kind: "thinking", text: res.text });
    } catch (err: any) {
      if (err?.code === "not_granted") {
        forcedSimulation = true;
        return simulateAgent(req);
      }
      const r: AgentResult = {
        mode: "live",
        steps,
        crm: req.crm,
        durationMs: Date.now() - started,
        error: err?.code === "rate_limited" ? "Claude is busy right now. Wait a minute and try again." : err?.message || "Claude call failed",
      };
      return r;
    }

    return {
      mode: "live",
      model: "Claude",
      steps,
      crm: ctx.crm,
      draft: ctx.draft,
      escalation: ctx.escalation,
      spam: ctx.spam,
      outcome: ctx.outcome,
      durationMs: Date.now() - started,
    };
  },
};
