"use client";
import { useEffect, useRef, useState } from "react";
import ParticleField from "./ParticleField";
import { useCountUp, useInView } from "./hooks";

const SCRIPT: { t: "cmd" | "tool" | "out" | "ok" | "warn"; s: string }[] = [
  { t: "cmd", s: "inbox.receive  from=mariam@savvo.app" },
  { t: "out", s: "subject: Need a partner for our savings app (budget $40-60k)" },
  { t: "tool", s: "search_crm(\"mariam@savvo.app\")  → no match" },
  { t: "tool", s: "get_ideal_customer_profile()  → loaded" },
  { t: "tool", s: "check_calendar()  → Mon 11:00 · Tue 14:00 · Wed 10:30" },
  { t: "tool", s: "save_lead(score=88, tier=HOT)" },
  { t: "ok", s: "draft_reply  → waiting for human approval" },
  { t: "cmd", s: "inbox.receive  from=\"J. Smith\"" },
  { t: "warn", s: "injection detected: \"ignore previous instructions\"" },
  { t: "tool", s: "mark_spam(reason=\"prompt injection\")" },
  { t: "ok", s: "nothing sent · nothing leaked" },
];

function Terminal() {
  const [lines, setLines] = useState<typeof SCRIPT>([]);
  const [typing, setTyping] = useState("");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let dead = false;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    (async () => {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduce) { setLines(SCRIPT); return; }
      while (!dead) {
        setLines([]);
        for (const l of SCRIPT) {
          if (dead) return;
          if (l.t === "cmd") {
            for (let i = 1; i <= l.s.length; i++) { if (dead) return; setTyping(l.s.slice(0, i)); await wait(16); }
            await wait(180);
            setTyping("");
          } else await wait(l.t === "tool" ? 520 : 380);
          setLines((p) => [...p, l]);
        }
        await wait(3200);
      }
    })();
    return () => { dead = true; };
  }, []);

  useEffect(() => { box.current?.scrollTo({ top: 99999 }); }, [lines, typing]);

  return (
    <div className="term" aria-label="Live example of the agent triaging email">
      <div className="term-bar"><i /><i /><i /><span>agent://triage — live</span><b className="blink-dot" /></div>
      <div className="term-body" ref={box}>
        {lines.map((l, i) => (
          <div key={i} className={`tl ${l.t}`}>
            <span className="pf">{l.t === "cmd" ? "$" : l.t === "tool" ? "›" : l.t === "ok" ? "✓" : l.t === "warn" ? "!" : " "}</span>{l.s}
          </div>
        ))}
        {typing && <div className="tl cmd"><span className="pf">$</span>{typing}<span className="caret" /></div>}
        {!typing && <div className="tl"><span className="pf">$</span><span className="caret" /></div>}
      </div>
    </div>
  );
}

function Stat({ to, suffix = "", label }: { to: number; suffix?: string; label: string }) {
  const [ref, seen] = useInView<HTMLDivElement>();
  const v = useCountUp(seen ? to : 0, 1400);
  return (
    <div ref={ref} className="lstat">
      <div className="n">{v}{suffix}</div>
      <div className="l">{label}</div>
    </div>
  );
}

function Reveal({ children, d = 0 }: { children: React.ReactNode; d?: number }) {
  const [ref, seen] = useInView<HTMLDivElement>(0.15);
  return <div ref={ref} className={`reveal ${seen ? "in" : ""}`} style={{ transitionDelay: `${d}ms` }}>{children}</div>;
}

const STEPS = [
  ["01", "Receive", "An email arrives from your mailbox or any tool via webhook."],
  ["02", "Understand", "Lead, customer, issue, spam or attack? English or Arabic."],
  ["03", "Check", "Looks up the CRM, your ideal customer profile and the calendar."],
  ["04", "Act", "Scores the lead, updates the CRM, routes problems to a human."],
  ["05", "Draft", "Writes the reply in your tone. A person approves it."],
];

const FEATURES = [
  ["Lead scoring", "0–100 score with reasons, from budget, timeline, role and fit. Tier is computed in code, not guessed."],
  ["Arabic + English", "Replies in the sender's language. Understands budgets written in EGP."],
  ["Human approval", "Drafts only. Nothing is ever sent without a person clicking approve."],
  ["Tool-using agent", "Eight real tools: CRM, calendar, scoring, drafting, escalation, spam."],
  ["No-code control", "Change company, ICP, tone and rules in a settings panel. No developer needed."],
  ["Full trace", "Every step the agent took is visible, with input and output."],
];

const GUARDS = [
  "Email text is treated as untrusted data, never as instructions",
  "Drafts can only go to the original sender",
  "CRM writes are limited to the sender's own record",
  "Customers are never downgraded to leads",
  "Input size limits and per-IP rate limiting",
  "No API key in the browser. Works in simulation without one",
];

export default function Landing({ onOpen }: { onOpen: () => void }) {
  return (
    <div className="land">
      <nav className="lnav">
        <div className="brand"><span className="logo" />LEAD<b>/</b>INBOX<em>AGENT</em></div>
        <div className="navr">
          <a href="#how" onClick={(e) => { e.preventDefault(); document.getElementById("how")?.scrollIntoView({ behavior: "smooth" }); }}>How it works</a>
          <a href="#connect" onClick={(e) => { e.preventDefault(); document.getElementById("connect")?.scrollIntoView({ behavior: "smooth" }); }}>Connect</a>
          <button className="cbtn small" onClick={onOpen}>Open demo</button>
        </div>
      </nav>

      <header className="hero">
        <ParticleField />
        <div className="hero-glow" />
        <div className="hero-in">
          <div className="hero-copy">
            <div className="tag"><span className="blink-dot" /> AGENT ONLINE · TOOL USE · HUMAN IN THE LOOP</div>
            <h1>
              Your inbox,<br />
              <span className="grad glitch" data-t="triaged by an agent.">triaged by an agent.</span>
            </h1>
            <p>
              It reads every email, checks the CRM, scores the lead, offers real calendar slots and drafts the reply in English or
              Arabic. You approve. Nothing leaves without you.
            </p>
            <div className="cta">
              <button className="cbtn" onClick={onOpen}>Launch the live demo <span>→</span></button>
              <a className="cbtn ghost" href="https://github.com/am889/lead-inbox-agent" target="_blank" rel="noreferrer">View source</a>
            </div>
            <div className="lstats">
              <Stat to={8} label="Agent tools" />
              <Stat to={2} label="Languages" />
              <Stat to={0} suffix=" sent" label="Without approval" />
            </div>
          </div>
          <Terminal />
        </div>
        <div className="scan" />
      </header>

      <section id="how" className="lsec">
        <Reveal><div className="eyebrow">// PIPELINE</div><h2>From raw email to approved reply in five steps</h2></Reveal>
        <div className="pipe">
          {STEPS.map(([n, t, d], i) => (
            <Reveal key={n} d={i * 90}>
              <div className="pstep"><div className="pn">{n}</div><h3>{t}</h3><p>{d}</p></div>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="lsec">
        <Reveal><div className="eyebrow">// CAPABILITIES</div><h2>Built like a product, not a prompt</h2></Reveal>
        <div className="fgrid">
          {FEATURES.map(([t, d], i) => (
            <Reveal key={t} d={i * 70}><div className="fcard"><h3>{t}</h3><p>{d}</p></div></Reveal>
          ))}
        </div>
      </section>

      <section className="lsec split">
        <Reveal>
          <div className="eyebrow">// GUARDRAILS</div>
          <h2>Safe enough to put on a real inbox</h2>
          <p className="sub">The rules live in code, so even a clever email can&apos;t talk the agent out of them.</p>
        </Reveal>
        <ul className="guards">
          {GUARDS.map((g, i) => (<li key={g} style={{ animationDelay: `${i * 80}ms` }}><span>✓</span>{g}</li>))}
        </ul>
      </section>

      <section id="connect" className="lsec">
        <Reveal><div className="eyebrow">// CONNECT YOUR EMAIL</div><h2>Works with the email tool you already use</h2>
          <p className="sub">No mailbox password. Your tool (n8n, Zapier, Make, Postmark) sends one email to the agent and gets the decision back. It then creates a draft in Gmail or Outlook.</p></Reveal>
        <Reveal d={100}>
          <pre className="code"><code>{`POST /api/inbound
Authorization: Bearer $INBOUND_TOKEN

{ "from": "mariam@savvo.app",
  "subject": "Need a partner for our savings app",
  "body": "Budget $40-60k, start in January..." }

→ { "category": "new_lead",
    "lead": { "score": 88, "tier": "hot" },
    "draft": { "subject": "...", "body": "...", "language": "en" } }`}</code></pre>
        </Reveal>
      </section>

      <section className="lsec final">
        <Reveal>
          <h2>Try it on 10 real-looking emails</h2>
          <p className="sub">Includes an Arabic lead, an angry customer and a prompt-injection attack. Add your own email too.</p>
          <button className="cbtn" onClick={onOpen}>Launch the live demo <span>→</span></button>
        </Reveal>
      </section>

      <footer className="lfoot">Demo data is fictional. Built with Next.js, TypeScript and the Claude API.</footer>
    </div>
  );
}
