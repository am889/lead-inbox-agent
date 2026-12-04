"use client";

import { useEffect, useMemo, useState } from "react";
import { SEED_CRM, SEED_EMAILS } from "@/lib/data";
import { DEFAULT_SETTINGS, normalizeSettings } from "@/lib/settings";
import { systemPrompt } from "@/lib/prompt";
import type { AgentResult, Draft, Email, Lead, Settings, Step } from "@/lib/types";
import { getRunner } from "@/lib/runner";
import { useCountUp } from "./hooks";

type Tab = "approvals" | "escalations" | "crm";

const CATEGORY_LABEL: Record<string, string> = {
  new_lead: "New lead",
  existing_customer: "Customer",
  support: "Customer issue",
  spam: "Spam",
  other: "Other",
};

function tierOf(crm: Lead[], email: string) {
  return crm.find((l) => l.email === email && l.stage !== "customer")?.tier;
}

function stepSummary(s: Step): string {
  const i = (s.input ?? {}) as Record<string, any>;
  const o = (s.output ?? {}) as Record<string, any>;
  switch (s.tool) {
    case "search_crm":
      return o.found ? `Found ${o.contacts.map((c: Lead) => `${c.name} (${c.company}, ${c.stage})`).join(", ")}` : `No CRM match for ${i.query}`;
    case "get_ideal_customer_profile":
      return "Loaded ideal customer profile and scoring guide";
    case "check_calendar":
      return `Open slots: ${(o.slots ?? []).join(" · ")}`;
    case "save_lead":
      return `Saved ${i.name} — score ${o.score ?? i.score} (${o.tier ?? ""})`;
    case "draft_reply":
      return `Drafted reply (${i.language}) — ${i.purpose}. Waiting for approval.`;
    case "escalate_to_human":
      return `Routed to ${i.team}, priority ${i.priority}: ${i.reason}`;
    case "mark_spam":
      return `Marked as spam: ${i.reason}`;
    case "complete_triage":
      return `${CATEGORY_LABEL[i.category] ?? i.category} — ${i.summary}`;
    default:
      return "";
  }
}

export default function Console({ onBack }: { onBack: () => void }) {
  const [emails, setEmails] = useState<Email[]>(SEED_EMAILS);
  const [crm, setCrm] = useState<Lead[]>(SEED_CRM);
  const [results, setResults] = useState<Record<string, AgentResult>>({});
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [selected, setSelected] = useState<string>(SEED_EMAILS[0].id);
  const [busy, setBusy] = useState<string | null>(null);
  const [runningAll, setRunningAll] = useState(false);
  const [tab, setTab] = useState<Tab>("approvals");
  const [mode, setMode] = useState<"live" | "simulation" | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [notice, setNotice] = useState<string | null>(null);
  const [keyOpen, setKeyOpen] = useState(false);
  const [hasKey, setHasKey] = useState(false);

  useEffect(() => {
    setHasKey(!!getRunner().getKey?.());
    getRunner().mode().then(setMode).catch(() => {});
    try {
      const saved = localStorage.getItem("agent-settings");
      if (saved) setSettings(normalizeSettings(JSON.parse(saved)));
    } catch {}
  }, []);

  async function process(email: Email, currentCrm: Lead[]): Promise<Lead[]> {
    setBusy(email.id);
    setSelected(email.id);
    try {
      const data: AgentResult = await getRunner().run({ email, crm: currentCrm, settings });
      if (data.mode) setMode(data.mode);
      setResults((r) => ({ ...r, [email.id]: data }));
      if (data.draft) setDrafts((d) => ({ ...d, [email.id]: data.draft! }));
      if (!data.error) {
        setCrm(data.crm);
        return data.crm;
      }
    } catch (err) {
      setResults((r) => ({
        ...r,
        [email.id]: { mode: "simulation", steps: [], crm: currentCrm, durationMs: 0, error: String((err as Error).message) },
      }));
    } finally {
      setBusy(null);
    }
    return currentCrm;
  }

  async function processAll() {
    setRunningAll(true);
    let current = crm;
    for (const e of emails) {
      if (results[e.id] && !results[e.id].error) continue;
      current = await process(e, current);
    }
    setRunningAll(false);
  }

  function reset() {
    setEmails(SEED_EMAILS);
    setCrm(SEED_CRM);
    setResults({});
    setDrafts({});
    setSelected(SEED_EMAILS[0].id);
  }

  function saveSettings(next: Settings) {
    const clean = normalizeSettings(next);
    setSettings(clean);
    try {
      localStorage.setItem("agent-settings", JSON.stringify(clean));
    } catch {}
    setResults({});
    setDrafts({});
    setCrm(SEED_CRM);
    setSettingsOpen(false);
    setNotice("Settings saved. Previous results were cleared: click \"Run agent on inbox\" to see how the agent behaves now.");
  }

  function addEmail(e: Email) {
    setEmails((list) => [e, ...list]);
    setComposeOpen(false);
    process(e, crm);
  }

  const stats = useMemo(() => {
    const done = Object.values(results).filter((r) => !r.error);
    const avg = done.length ? done.reduce((s, r) => s + r.durationMs, 0) / done.length : 0;
    return {
      processed: done.length,
      hot: crm.filter((l) => l.tier === "hot").length,
      pending: Object.values(drafts).filter((d) => d.status === "pending").length,
      escalations: done.filter((r) => r.escalation).length,
      avg: done.length && done.every((r) => r.mode === "simulation") ? "instant" : avg ? (avg < 1000 ? `${Math.round(avg)} ms` : `${(avg / 1000).toFixed(1)} s`) : "—",
    };
  }, [results, drafts, crm]);

  const email = emails.find((e) => e.id === selected)!;
  const result = results[selected];
  const escalations = emails.filter((e) => results[e.id]?.escalation);
  const draftList = emails.filter((e) => drafts[e.id]);
  const leads = [...crm].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));

  return (
    <div className="wrap console">
      <header className="top">
        <div className="title">
          <button className="back" onClick={onBack}>← Overview</button>
          <h1>Agent console</h1>
          <p>
            Live triage for the sales inbox of {settings.companyName} (fictional; change it in Settings). Nothing is sent without human approval.
          </p>
        </div>
        <div className="actions">
          {mode && (
            <span className={`mode ${mode}`} title={mode === "simulation" ? "No API key set: a rules-based stand-in runs the same tools" : "Running on Claude"}>
              <i />{mode === "live" ? (hasKey ? "Live: your key" : "Live: Claude") : "Simulation mode"}
            </span>
          )}
          {getRunner().setKey && (
            <button className="btn" onClick={() => setKeyOpen(true)} disabled={!!busy}>{hasKey ? "Your Claude key ✓" : "Use your Claude key"}</button>
          )}
          <button className="btn" onClick={() => setSettingsOpen(true)} disabled={!!busy}>Settings</button>
          <button className="btn" onClick={() => setComposeOpen(true)} disabled={!!busy}>Test your own email</button>
          <button className="btn" onClick={reset} disabled={!!busy}>Reset</button>
          <button className="btn primary" onClick={processAll} disabled={!!busy || runningAll}>
            {runningAll ? "Working…" : "Run agent on inbox"}
          </button>
        </div>
      </header>

      {notice && (
        <div className="outcome" style={{ marginBottom: 12, display: "flex", justifyContent: "space-between", gap: 12 }}>
          <span>{notice}</span>
          <button className="btn small" onClick={() => setNotice(null)}>Dismiss</button>
        </div>
      )}

      <section className="metrics">
        <Metric v={stats.processed} of={emails.length} l="Emails handled" />
        <Metric v={stats.hot} l="Hot leads" />
        <Metric v={stats.pending} l="Drafts awaiting approval" />
        <Metric v={stats.escalations} l="Routed to a human" />
        <Metric text={stats.avg} l="Avg agent time / email" />
      </section>

      <div className="grid">
        <section className="panel inbox">
          <h2>Inbox <span>{emails.length}</span></h2>
          {emails.map((e) => {
            const r = results[e.id];
            const tier = tierOf(crm, e.fromEmail);
            return (
              <button key={e.id} className={`item ${e.id === selected ? "sel" : ""} ${busy === e.id ? "working" : ""}`} onClick={() => setSelected(e.id)}>
                <div className="row1"><span dir="auto">{e.fromName}</span></div>
                <div className="subj" dir="auto">{e.subject}</div>
                <div className="row3">
                  {busy === e.id && <span className="chip busy">Agent working…</span>}
                  {r?.error && <span className="chip hot">Error</span>}
                  {r?.outcome && <span className="chip ok">{CATEGORY_LABEL[r.outcome.category]}</span>}
                  {r?.outcome && tier && r.outcome.category === "new_lead" && <span className={`chip ${tier}`}>{tier}</span>}
                  {r?.escalation && <span className="chip warm">{r.escalation.team} · {r.escalation.priority}</span>}
                  {!r && busy !== e.id && <span className="chip">Unread</span>}
                  {e.lang === "ar" && <span className="chip">Arabic</span>}
                </div>
              </button>
            );
          })}
        </section>

        <section className="panel">
          <div className="email">
            <div className="meta" dir="auto">{email.fromName} &lt;{email.fromEmail}&gt;</div>
            <h3 dir="auto">{email.subject}</h3>
            <pre dir="auto">{email.body}</pre>
          </div>
          <div className="trace">
            <div className="head">
              <strong>Agent trace</strong>
              {result && !result.error && (
                <span>{result.steps.filter((s) => s.kind === "tool").length} tool calls · {(result.durationMs / 1000).toFixed(1)} s{result.model ? ` · ${result.model}` : ""}</span>
              )}
              {!result && (
                <button className="btn small primary" disabled={!!busy} onClick={() => process(email, crm)}>Run agent on this email</button>
              )}
            </div>
            {busy === email.id && <div className="empty">The agent is working on this email…</div>}
            {!result && busy !== email.id && <div className="empty">Not processed yet.</div>}
            {result?.error && <div className="error">{result.error}</div>}
            {result?.steps.map((s, i) =>
              s.kind === "thinking" ? (
                <div className="step think" key={i}><span className="dot" /><div className="say" dir="auto">{s.text}</div></div>
              ) : (
                <div className="step" key={i}>
                  <span className="dot" />
                  <div className="name">{s.tool}</div>
                  <div className="sum" dir="auto">{stepSummary(s)}</div>
                  <details>
                    <summary>Input and output</summary>
                    <pre className="json" dir="auto">{JSON.stringify({ input: s.input, output: s.output }, null, 2)}</pre>
                  </details>
                </div>
              )
            )}
            {result?.outcome && <div className="outcome" dir="auto"><strong>Result:</strong> {result.outcome.summary}</div>}
          </div>
        </section>

        <section className="panel">
          <div className="tabs">
            <button className={tab === "approvals" ? "on" : ""} onClick={() => setTab("approvals")}>Approvals ({stats.pending})</button>
            <button className={tab === "escalations" ? "on" : ""} onClick={() => setTab("escalations")}>Escalations ({escalations.length})</button>
            <button className={tab === "crm" ? "on" : ""} onClick={() => setTab("crm")}>CRM ({crm.length})</button>
          </div>

          <div className="scroll">
          {tab === "approvals" && (draftList.length === 0
            ? <div className="empty">Reply drafts appear here for a person to edit and approve.</div>
            : draftList.map((e) => {
              const d = drafts[e.id];
              const set = (patch: Partial<Draft>) => setDrafts((all) => ({ ...all, [e.id]: { ...d, ...patch } }));
              return (
                <div className="card" key={e.id}>
                  <div className="top"><strong dir="auto">{e.fromName}</strong><span className="chip">{d.purpose}</span></div>
                  <div className="to">To: {d.to}</div>
                  <input dir="auto" value={d.subject} disabled={d.status !== "pending"} onChange={(ev) => set({ subject: ev.target.value })} />
                  <textarea dir="auto" value={d.body} disabled={d.status !== "pending"} onChange={(ev) => set({ body: ev.target.value })} />
                  <div className="btns">
                    {d.status === "pending" && (<>
                      <button className="btn small danger" onClick={() => set({ status: "rejected" })}>Reject</button>
                      <button className="btn small primary" onClick={() => set({ status: "approved" })}>Approve</button>
                    </>)}
                    {d.status === "approved" && <span className="done">Approved — would be sent from your mailbox</span>}
                    {d.status === "rejected" && <span className="rej">Rejected</span>}
                  </div>
                </div>
              );
            }))}

          {tab === "escalations" && (escalations.length === 0
            ? <div className="empty">Customer issues and anything risky get routed here.</div>
            : escalations.map((e) => {
              const x = results[e.id].escalation!;
              return (
                <div className="card" key={e.id}>
                  <div className="top"><strong dir="auto">{e.fromName}</strong><span className={`chip ${x.priority === "urgent" ? "hot" : "warm"}`}>{x.team} · {x.priority}</span></div>
                  <div className="sum" dir="auto" style={{ fontSize: 13, marginTop: 4 }}>{x.reason}</div>
                </div>
              );
            }))}

          {tab === "crm" && (
            <table className="crm">
              <thead><tr><th>Contact</th><th>Score</th><th>Stage</th></tr></thead>
              <tbody>
                {leads.map((l) => (
                  <tr key={l.email}>
                    <td>
                      <div className="who" dir="auto">{l.name}</div>
                      <div className="sub" dir="auto">{l.company}{l.role ? ` · ${l.role}` : ""}</div>
                      {l.need && <div className="sub" dir="auto">{l.need}</div>}
                      {l.reasons && l.reasons.length > 0 && <ul className="reasons">{l.reasons.map((r, i) => <li key={i} dir="auto">{r}</li>)}</ul>}
                    </td>
                    <td>
                      {l.score !== undefined ? (<>
                        <span className={`chip ${l.tier}`}>{l.score} · {l.tier}</span>
                        <div className="bar"><span style={{ width: `${l.score}%` }} /></div>
                      </>) : <span className="sub">—</span>}
                    </td>
                    <td><span className="chip">{l.stage}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          </div>
        </section>
      </div>

      <footer className="note">
        Demo data only: the company, people and emails are fictional. Approving a draft does not send anything.
      </footer>

      {settingsOpen && <SettingsModal initial={settings} today={new Date().toDateString()} onClose={() => setSettingsOpen(false)} onSave={saveSettings} />}
      {keyOpen && (
        <KeyModal
          has={hasKey}
          onClose={() => setKeyOpen(false)}
          onSave={(k) => {
            const r = getRunner();
            r.setKey?.(k);
            setHasKey(!!k);
            setKeyOpen(false);
            setResults({}); setDrafts({}); setCrm(SEED_CRM);
            setMode(k ? "live" : null);
            r.mode().then(setMode).catch(() => {});
            setNotice(k ? "Your key is set for this browser tab. Click \"Run agent on inbox\" to run the real Claude agent." : "Key removed. Back to the free simulation.");
          }}
        />
      )}
      {composeOpen && <Compose onClose={() => setComposeOpen(false)} onSubmit={addEmail} />}
    </div>
  );
}

function KeyModal({ has, onClose, onSave }: { has: boolean; onClose: () => void; onSave: (k: string | null) => void }) {
  const [k, setK] = useState("");
  const ok = /^sk-ant-[\w-]{20,}$/.test(k.trim());
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>Run it with your own Claude key</h3>
        <p className="hint" style={{ marginTop: -4, lineHeight: 1.6 }}>
          By default this demo runs a free rules-based simulation. Paste your Anthropic API key to run the real Claude agent instead.
          The key stays in this browser tab (cleared when you close it), is sent only to run your requests, and is never saved or logged.
          Each full run of the 10 emails costs a few cents on your account.
        </p>
        <label>Anthropic API key</label>
        <input type="password" autoComplete="off" placeholder="sk-ant-..." value={k} onChange={(e) => setK(e.target.value)} />
        <div className="btns">
          {has && <button className="btn danger" onClick={() => onSave(null)}>Remove key</button>}
          <span style={{ flex: 1 }} />
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={!ok} onClick={() => onSave(k.trim())}>Use this key</button>
        </div>
      </div>
    </div>
  );
}

function Metric({ v, of, text, l }: { v?: number; of?: number; text?: string; l: string }) {
  const n = useCountUp(v ?? 0);
  return (
    <div className="metric">
      <div className="v">{text ?? (of !== undefined ? `${n}/${of}` : n)}</div>
      <div className="l">{l}</div>
    </div>
  );
}

function Compose({ onClose, onSubmit }: { onClose: () => void; onSubmit: (e: Email) => void }) {
  const [fromName, setName] = useState("");
  const [fromEmail, setFrom] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const ok = fromName && /\S+@\S+\.\S+/.test(fromEmail) && subject && body.length > 10;
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>Send the agent a test email</h3>
        <label>Your name</label>
        <input dir="auto" value={fromName} onChange={(e) => setName(e.target.value)} />
        <label>Your email</label>
        <input value={fromEmail} onChange={(e) => setFrom(e.target.value)} placeholder="you@company.com" />
        <label>Subject</label>
        <input dir="auto" value={subject} onChange={(e) => setSubject(e.target.value)} />
        <label>Message (English or Arabic)</label>
        <textarea dir="auto" value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} />
        <div className="btns">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button
            className="btn primary"
            disabled={!ok}
            onClick={() =>
              onSubmit({
                id: `u${Date.now()}`,
                fromName, fromEmail, subject, body,
                receivedAt: new Date().toISOString(),
                lang: /[؀-ۿ]/.test(body) ? "ar" : "en",
              })
            }
          >
            Send to agent
          </button>
        </div>
      </div>
    </div>
  );
}

function SettingsModal({ initial, today, onClose, onSave }: { initial: Settings; today: string; onClose: () => void; onSave: (s: Settings) => void }) {
  const [v, setV] = useState<Settings>(initial);
  const set = <K extends keyof Settings>(k: K, val: Settings[K]) => setV((p) => ({ ...p, [k]: val }));
  const text = (k: keyof Settings, label: string, hint?: string) => (
    <div>
      <label>{label}</label>
      <input dir="auto" value={String(v[k])} onChange={(e) => set(k, e.target.value as never)} />
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
  const area = (k: keyof Settings, label: string, hint?: string, rows = 2) => (
    <div>
      <label>{label}</label>
      <textarea dir="auto" style={{ minHeight: 0 }} rows={rows} value={String(v[k])} onChange={(e) => set(k, e.target.value as never)} />
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal wide" onClick={(e) => e.stopPropagation()}>
        <h3>Agent settings</h3>
        <p className="hint" style={{ marginTop: -6 }}>Change how the agent behaves, then save and run it again. Settings stay in this browser.</p>

        <div className="sec">Company</div>
        <div className="row2">
          {text("companyName", "Company name")}
          {text("careersUrl", "Careers page (for job seekers)")}
        </div>
        {text("whatWeDo", "What the company does (one line)")}
        <div className="row2">
          {text("senderName", "Reply signed by")}
          {text("senderTitle", "Their title")}
        </div>

        <div className="sec">Who is a good lead</div>
        {area("idealCustomer", "Ideal customer")}
        {area("services", "Services offered", "Separate with commas")}
        {area("decisionMakers", "Decision makers (job titles)", "Separate with commas")}
        {area("disqualifiers", "Not a fit", "Separate with commas")}
        <div className="row2">
          <div>
            <label>Minimum budget (USD)</label>
            <input type="number" min={0} value={v.minBudgetUsd} onChange={(e) => set("minBudgetUsd", Number(e.target.value))} />
          </div>
          {text("goodTimeline", "Ideal timeline")}
        </div>

        <div className="sec">How it replies</div>
        <div className="row2">
          {text("tone", "Tone", "e.g. Formal and polite, Friendly and casual")}
          <div>
            <label>Max words per reply</label>
            <input type="number" min={30} max={300} value={v.maxWords} onChange={(e) => set("maxWords", Number(e.target.value))} />
          </div>
        </div>
        {area("extraRules", "Extra rules, one per line", "e.g. Never mention competitors. Always offer a free 30-minute audit to warm leads.", 3)}

        <details className="peek">
          <summary>See the full instructions the agent receives</summary>
          <pre className="json">{systemPrompt(today, normalizeSettings(v))}</pre>
        </details>

        <div className="btns">
          <button className="btn" onClick={() => setV(DEFAULT_SETTINGS)}>Restore defaults</button>
          <span style={{ flex: 1 }} />
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" onClick={() => onSave(v)}>Save settings</button>
        </div>
      </div>
    </div>
  );
}
