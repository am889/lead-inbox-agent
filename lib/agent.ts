import Anthropic from "@anthropic-ai/sdk";
import { emailAsUserMessage, systemPrompt } from "./prompt";
import { runTool, TOOLS, type RunContext } from "./tools";
import type { AgentRequest, AgentResult, Step } from "./types";

const MAX_TURNS = 10;

export async function runAgent(req: AgentRequest, apiKey: string): Promise<AgentResult> {
  const started = Date.now();
  const model = process.env.ANTHROPIC_MODEL || "claude-haiku-5-5";
  const client = new Anthropic({ apiKey });
  const ctx: RunContext = { email: req.email, crm: [...req.crm], settings: req.settings };
  const steps: Step[] = [];
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: emailAsUserMessage(req.email) }];
  const today = new Date(req.email.receivedAt).toDateString();

  try {
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const res = await client.messages.create({
        model,
        max_tokens: 1500,
        system: systemPrompt(today, req.settings),
        tools: TOOLS,
        messages,
      });

      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const block of res.content) {
        if (block.type === "text" && block.text.trim()) {
          steps.push({ kind: "thinking", text: block.text.trim() });
        } else if (block.type === "tool_use") {
          const output = runTool(ctx, block.name, (block.input ?? {}) as Record<string, unknown>);
          steps.push({ kind: "tool", tool: block.name, input: block.input, output });
          results.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify(output) });
        }
      }

      if (ctx.outcome || res.stop_reason !== "tool_use") break;
      messages.push({ role: "assistant", content: res.content as Anthropic.ContentBlockParam[] });
      messages.push({ role: "user", content: results });
    }
  } catch (err) {
    return {
      mode: "live",
      model,
      steps,
      crm: req.crm,
      durationMs: Date.now() - started,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  return {
    mode: "live",
    model,
    steps,
    crm: ctx.crm,
    draft: ctx.draft,
    escalation: ctx.escalation,
    spam: ctx.spam,
    outcome: ctx.outcome,
    durationMs: Date.now() - started,
  };
}
