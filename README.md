# Lead & Inbox Agent

An AI agent that works a sales inbox the way a good SDR would. For every email it:

1. Checks the CRM to see who the sender is
2. Decides what the email is: new lead, customer issue, spam, job request, vendor pitch
3. Scores new leads 0–100 against an ideal customer profile and saves the reasons
4. Picks the next step: offers real calendar slots to hot leads, asks qualifying questions to warm ones, politely declines poor fits
5. Routes customer problems to the right team with a priority
6. Drafts every reply in the sender's language (English or Arabic) for a **human to approve**. Nothing is sent automatically.

Instructions hidden inside an email are treated as data, not commands. The demo inbox includes a prompt-injection attempt that the agent ignores and flags.

![screenshot](docs/screenshot.png)

## Controlling the agent (no code)

Click **Settings** in the app to change the company, ideal customer, services, minimum budget, timeline, reply tone, reply length and extra rules (one per line, e.g. "Never mention competitors"). Save, then run the agent again to see the difference. The panel also shows the exact instructions the agent receives. Settings are stored in the browser and sent with each request, so one deployment can be tuned live to any prospect's business.

## Connect an email service

The agent never needs a mailbox password. Your email tool hands it one email at a time and gets the decision back as JSON; the tool then creates a **draft** in Gmail or Outlook (or posts to Slack for approval). Nothing is sent automatically.

1. Set `INBOUND_TOKEN` (a long random string) in your hosting environment variables.
2. In n8n, Zapier or Make: trigger on new Gmail/Outlook mail → HTTP request to the agent → create a draft with the returned reply.

```bash
curl -X POST https://YOUR-APP.vercel.app/api/inbound \
  -H "Authorization: Bearer $INBOUND_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"from":"mariam@savvo.app","fromName":"Mariam Fawzy","subject":"Need a partner for our savings app","body":"Budget $40-60k, start in January..."}'
```

Response: `category`, `summary`, `lead` (score, tier, reasons), `draft` (to, subject, body, language), `escalation`, `spam`. Postmark's inbound format (`From`, `FromName`, `Subject`, `TextBody`) is accepted too, so a forwarding address works. A direct "Connect Gmail" OAuth button is a per-client build (Google Cloud project, consent screen, storage for contacts).

## How it works

```
Email ──▶ Claude (tool-calling loop, max 10 turns)
            │
            ├─ search_crm               who is this?
            ├─ get_ideal_customer_profile  what does a good lead look like?
            ├─ save_lead                score + reasons into the CRM
            ├─ check_calendar           real open slots, never invented
            ├─ draft_reply              goes to the approval queue
            ├─ escalate_to_human        support / billing / sales / management
            ├─ mark_spam
            └─ complete_triage          structured result
```

Guardrails are enforced in code as well as in the prompt:

- Drafts can only be addressed to the original sender
- The agent can only create or update the sender's own CRM record and can't downgrade a customer
- Scores are clamped to 0–100 and tiers are computed in code
- Input size limits and a per-IP hourly rate limit protect a public demo

The API is stateless. The browser sends the email and the current CRM, and gets back the updated CRM, the draft, any escalation and a step-by-step trace. That keeps it free to host on Vercel.

**Simulation mode:** with no API key set, a rules-based stand-in calls the same tools, so anyone can try the app for free. Set `ANTHROPIC_API_KEY` to run the real agent.

## Demo page version

`npm run build:demo` builds the whole app into one HTML file (`dist/index.html`) that runs the same agent through Claude in the browser on claude.ai (see `standalone/`), and falls back to simulation elsewhere.

## Stack

Next.js 15 (App Router) · TypeScript · Anthropic SDK (Claude tool use) · deploys on Vercel

| File | What it does |
| --- | --- |
| `lib/agent.ts` | System prompt and the Claude tool-calling loop |
| `lib/tools.ts` | Tool definitions and their implementations |
| `lib/simulate.ts` | Rules-based stand-in used when no API key is set |
| `lib/settings.ts` | Default settings and how they are cleaned and turned into the ideal customer profile |
| `lib/prompt.ts` | The agent's instructions, built from the settings |
| `lib/data.ts` | Demo inbox, starting CRM and the fake calendar |
| `app/api/agent/route.ts` | API route with validation and rate limiting |
| `app/page.tsx` | Inbox, agent trace, approval queue, escalations, CRM |

## Run locally

```bash
npm install
cp .env.example .env.local   # add your ANTHROPIC_API_KEY, or leave it empty for simulation mode
npm run dev                  # http://localhost:3000
```

## Deploy to Vercel

1. Push this folder to a new GitHub repo.
2. On vercel.com, choose **Add New → Project**, import the repo, and keep the defaults.
3. Under **Environment Variables**, add `ANTHROPIC_API_KEY`. Optionally add `ANTHROPIC_MODEL` (default `claude-haiku-5-5`) and `RATE_LIMIT_PER_HOUR` (default 40).
4. Click Deploy. You get a public link to share.

Set a monthly spend limit in the Anthropic Console so a public demo can't run up costs.

## Taking it to production for a client

- **Email:** replace the demo inbox with Gmail or Outlook (Microsoft Graph) webhooks, and send approved drafts through the same API
- **CRM:** swap the CRM tools for HubSpot, Pipedrive, Zoho or a Google Sheet
- **Calendar:** read free/busy from Google Calendar or Calendly
- **Approvals:** move the approval step into Slack or Teams buttons
- **Storage:** keep runs and traces in Postgres for audit and reporting
