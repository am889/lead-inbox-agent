import type { AgentRequest, AgentResult } from "./types";

// How the UI reaches the agent. The Next.js app calls its own API route;
// the standalone demo page swaps in a runner that uses Claude in the browser.
export interface Runner {
  mode: () => Promise<"live" | "simulation">;
  run: (req: AgentRequest) => Promise<AgentResult>;
  // Optional: let a visitor use their own Claude API key (kept in this browser tab only).
  setKey?: (key: string | null) => void;
  getKey?: () => string | null;
}

const KEY = "user-api-key";
const readKey = () => {
  try { return sessionStorage.getItem(KEY); } catch { return null; }
};

export const apiRunner: Runner = {
  setKey(key) {
    try { key ? sessionStorage.setItem(KEY, key) : sessionStorage.removeItem(KEY); } catch {}
  },
  getKey: readKey,
  async mode() {
    if (readKey()) return "live";
    const d = await fetch("/api/agent").then((r) => r.json());
    return d.mode;
  },
  async run(req) {
    const res = await fetch("/api/agent", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(readKey() ? { "x-user-api-key": readKey()! } : {}) },
      body: JSON.stringify(req),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  },
};

let current: Runner = apiRunner;
export const getRunner = () => current;
export const setRunner = (r: Runner) => {
  current = r;
};
