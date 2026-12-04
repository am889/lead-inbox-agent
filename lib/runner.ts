import type { AgentRequest, AgentResult } from "./types";

// How the UI reaches the agent. The Next.js app calls its own API route;
// the standalone demo page swaps in a runner that uses Claude in the browser.
export interface Runner {
  mode: () => Promise<"live" | "simulation">;
  run: (req: AgentRequest) => Promise<AgentResult>;
}

export const apiRunner: Runner = {
  async mode() {
    const d = await fetch("/api/agent").then((r) => r.json());
    return d.mode;
  },
  async run(req) {
    const res = await fetch("/api/agent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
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
