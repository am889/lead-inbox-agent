"use client";

import { useEffect, useMemo, useState } from "react";
import { SEED_CRM, SEED_EMAILS } from "@/lib/data";
import type { AgentResult, Draft, Email, Lead, Step } from "@/lib/types";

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

export default function Page() {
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

  useEffect(() => {
    fetch("/api/agent").then((r) => r.json()).then((d) => setMode(d.mode)).catch(() => {});
  }, []);

  async function process(email: Email, currentCrm: Lead[]): Promise<Lead[]> {
    setBusy(email.id);
    setSelected(email.id);
    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, crm: currentCrm }),
      });
      const data: AgentResult = await res.json();
      if (!res.ok) throw new Error((data as any).error || `Request failed (${res.status})`);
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
    <div className="wrap">
      <header className="top">
        <div className="title">
          <h1>Lead &amp; Inbox Agent</h1>
          <p>
            An AI agent for a fictional studio&apos;s sales inbox. It checks the CRM, qualifies and scores leads,
            offers real calendar slots, routes customer issues, ignores spam and prompt injection, and drafts replies in
            English or Arabic. Nothing is sent without human approval.
          </p>
        </div>
        <div className="actions">
          {mode && (
            <span className={`mode ${mode}`} title={mode === "simulation" ? "No API key set: a rules-based stand-in runs the same tools" : "Running on Claude"}>
              {mode === "live" ? "Live: Claude" : "Simulation mode"}
            </span>
          )}
          <button className="btn" onClick={() => setComposeOpen(true)} disabled={!!busy}>Test your own email</button>
          <button className="btn" onClick={reset} disabled={!!busy}>Reset</button>
          <button className="btn primary" onClick={processAll} disabled={!!busy || runningAll}>
            {runningAll ? "Working…" : "Run agent on inbox"}
          </button>
        </div>
      </header>

      <section className="metrics">
        <div className="metric"><div className="v">{stats.processed}/{emails.length}</div><div className="l">Emails handled</div></div>
        <div className="metric"><div className="v">{stats.hot}</div><div className="l">Hot leads</div></div>
        <div className="metric"><div className="v">{stats.pending}</div><div className="l">Drafts waiting for approval</div></div>
        <div className="metric"><div className="v">{stats.escalations}</div><div className="l">Routed to a human</div></div>
        <div className="metric"><div className="v">{stats.avg}</div><div className="l">Average agent time per email</div></div>
      </section>

      <div className="grid">
        <section className="panel inbox">
          <h2>Inbox <span>{emails.length}</span></h2>
          {emails.map((e) => {
            const r = results[e.id];
            const tier = tierOf(crm, e.fromEmail);
            return (
              <button key={e.id} className={`item ${e.id === selected ? "sel" : ""}`} onClick={() => setSelected(e.id)}>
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

      {composeOpen && <Compose onClose={() => setComposeOpen(false)} onSubmit={addEmail} />}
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
