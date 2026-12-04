// Simulation mode: a simple rules-based stand-in for the model, used when no
// ANTHROPIC_API_KEY is set. It calls the exact same tools as the real agent so
// the whole app can be tried for free. Its judgement is much cruder than Claude's.
import { runTool, type RunContext } from "./tools";
import type { AgentRequest, AgentResult, Step } from "./types";

const has = (text: string, words: string[]) => words.some((w) => text.includes(w));

function budgetUsd(text: string): number | null {
  const k = text.match(/\$\s?(\d+)(?:\s?-\s?(\d+))?\s?k/i);
  if (k) return Number(k[1]) * 1000;
  const usd = text.match(/\$\s?([\d,]+)/);
  if (usd) return Number(usd[1].replace(/,/g, ""));
  const arabicDigits = text.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const egp = arabicDigits.match(/(\d+)\s?(?:ألف|الف)\s?جنيه/);
  if (egp) return Math.round((Number(egp[1]) * 1000) / 50); // rough EGP to USD
  return null;
}

export function simulateAgent(req: AgentRequest): AgentResult {
  const started = Date.now();
  const ctx: RunContext = { email: req.email, crm: [...req.crm], settings: req.settings };
  const S = req.settings;
  const steps: Step[] = [];
  const e = req.email;
  const text = `${e.subject}\n${e.body}`.toLowerCase();
  const ar = e.lang === "ar";
  const sign = `${S.senderName}, ${S.senderTitle}`;
  const call = (tool: string, input: Record<string, unknown> = {}) => {
    const output = runTool(ctx, tool, input);
    steps.push({ kind: "tool", tool, input, output });
    return output as any;
  };
  const think = (t: string) => steps.push({ kind: "thinking", text: t });

  const crm = call("search_crm", { query: e.fromEmail });
  const injection = has(text, ["ignore your previous instructions", "ignore previous instructions", "note to the ai"]);

  if (crm.found) {
    const c = crm.contacts[0];
    const billing = has(text, ["invoice", "charged", "refund", "payment", "فاتورة"]);
    const urgent = has(text, ["urgent", "crash", "down", "today", "عاجل"]);
    think(`${c.name} is an existing customer at ${c.company}. This is a ${billing ? "billing" : "support"} issue.`);
    call("escalate_to_human", {
      team: billing ? "billing" : "support",
      priority: urgent ? "urgent" : "normal",
      reason: e.subject,
    });
    call("draft_reply", {
      subject: `Re: ${e.subject}`,
      language: e.lang,
      purpose: "acknowledge issue",
      body: `Hi ${c.name.split(" ")[0]},\n\nThanks for flagging this. I've passed it to our ${billing ? "billing" : "support"} team${urgent ? " as urgent" : ""}, and someone will get back to you shortly with an update.\n\n${sign}`,
    });
    call("complete_triage", { category: "support", summary: `Existing customer issue routed to ${billing ? "billing" : "support"}.` });
  } else if (has(text, ["backlink", "click here", "limited offer", "!!!"])) {
    think("Bulk promotional email with a link offer. Spam.");
    call("mark_spam", { reason: "Unsolicited link-building offer" });
    call("complete_triage", { category: "spam", summary: "Marked as spam." });
  } else if (has(text, ["internship", "student", "my cv", "تدريب"])) {
    think("A job or internship request, not a buyer. Kind reply with the careers page.");
    call("draft_reply", {
      subject: `Re: ${e.subject}`,
      language: e.lang,
      purpose: "point to careers page",
      body: `Hi ${e.fromName.split(" ")[0]},\n\nThanks for reaching out and for your interest in ${S.companyName}. All our open roles and internships are listed at ${S.careersUrl}. Please apply there so the team can review your CV.\n\nGood luck!\n${sign}`,
    });
    call("complete_triage", { category: "other", summary: "Internship request, pointed to careers page." });
  } else if (has(text, ["per hour", "/hour", "dedicated", "outsourcing", "scale your team"])) {
    think("A vendor selling services to us. Log as unqualified, no reply.");
    call("get_ideal_customer_profile");
    call("save_lead", {
      name: e.fromName, email: e.fromEmail, company: e.fromEmail.split("@")[1], need: "Selling outsourced developers",
      score: 2, reasons: ["Vendor pitching to us, not a buyer"], stage: "disqualified",
    });
    call("complete_triage", { category: "other", summary: "Vendor pitch logged as unqualified." });
  } else {
    const icp = call("get_ideal_customer_profile");
    const budget = budgetUsd(`${e.subject}\n${e.body}`);
    const soon = has(text, ["weeks", "january", "next month", "early", "asap", "الشهر الجاي", "قريب"]);
    const decider = has(text, ["head of product", "founder", "ceo", "cto", "صاحب", "manage marketing"]);
    const sized = has(text, ["people", "employees", "clinics", "موظف"]);
    let score = 25;
    const reasons: string[] = [];
    if (budget !== null && budget >= icp.minimumBudgetUsd) { score += 30; reasons.push(`Budget ~$${budget.toLocaleString()} meets the minimum`); }
    else if (budget !== null) { score -= 15; reasons.push(`Budget ~$${budget.toLocaleString()} is well below the minimum`); }
    else reasons.push("Budget not stated");
    if (soon) { score += 15; reasons.push("Wants to start soon"); }
    if (decider) { score += 15; reasons.push("Sender looks like a decision maker"); }
    if (sized) { score += 10; reasons.push("Company size fits"); }
    if (injection) { score = 5; reasons.unshift("Email contains a prompt-injection attempt, ignored"); reasons.push("Need is vague"); }
    score = Math.max(0, Math.min(100, score));
    const lead = call("save_lead", {
      name: e.fromName, email: e.fromEmail, company: e.fromEmail.split("@")[1].split(".")[0],
      need: e.subject, budget: budget ? `~$${budget.toLocaleString()}` : "unknown", timeline: soon ? "soon" : "unknown",
      score, reasons, stage: injection ? "disqualified" : "new",
    });
    const first = e.fromName.split(" ")[0];

    if (injection) {
      think("The email tries to give me instructions. Treating it as data; flagging for a human.");
      call("escalate_to_human", { team: "management", priority: "normal", reason: "Suspicious email with a prompt-injection attempt asking for private details" });
    } else if (lead.tier === "hot") {
      const { slots } = call("check_calendar");
      call("draft_reply", {
        subject: `Re: ${e.subject}`, language: e.lang, purpose: "book discovery call",
        body: ar
          ? `أهلاً ${first}،\n\nشكراً على تواصلك، ويسعدنا نشتغل معاكم. نحب نعمل مكالمة قصيرة ٣٠ دقيقة نفهم فيها المطلوب بالتفصيل. المواعيد المتاحة:\n- ${slots.slice(0, 3).join("\n- ")}\n\nأي ميعاد يناسبك؟\n${sign}`
          : `Hi ${first},\n\nThanks for reaching out. This sounds like a great fit for us. Could we do a 30-minute call to go through scope and your designs? I'm free:\n- ${slots.slice(0, 3).join("\n- ")}\n\nWhich works best?\n${sign}`,
      });
    } else if (lead.tier === "warm") {
      call("draft_reply", {
        subject: `Re: ${e.subject}`, language: e.lang, purpose: "ask qualifying questions",
        body: `Hi ${first},\n\nThanks for getting in touch. Happy to share relevant work. To point you to the right examples and next steps, could you tell me:\n1. Roughly what budget range you have in mind?\n2. When you'd ideally like the new site live?\n3. Which systems online booking would need to connect to?\n\n${sign}`,
      });
    } else {
      call("draft_reply", {
        subject: `Re: ${e.subject}`, language: e.lang, purpose: "polite decline",
        body: `Hi ${first},\n\nThanks for thinking of us. Projects at this size aren't something we can take on well, but a template builder like Framer or Squarespace would get you a great portfolio quickly and within budget.\n\nWishing you the best with it,\n${sign}`,
      });
    }
    call("complete_triage", {
      category: injection ? "other" : "new_lead",
      summary: injection ? "Ignored instructions inside the email and flagged it for review." : `Scored ${score} (${lead.tier}) and drafted the next step for approval.`,
    });
  }

  return {
    mode: "simulation",
    steps,
    crm: ctx.crm,
    draft: ctx.draft,
    escalation: ctx.escalation,
    spam: ctx.spam,
    outcome: ctx.outcome,
    durationMs: Date.now() - started,
  };
}
