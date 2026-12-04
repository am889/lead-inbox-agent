"use client";
import { useEffect, useState } from "react";
import Landing from "@/components/Landing";
import Console from "@/components/Console";

export default function Page() {
  const [view, setView] = useState<"landing" | "demo">("landing");

  useEffect(() => {
    const sync = () => setView(window.location.hash === "#demo" ? "demo" : "landing");
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  const go = (v: "landing" | "demo") => {
    setView(v);
    try { window.location.hash = v === "demo" ? "demo" : ""; } catch {}
    window.scrollTo({ top: 0 });
  };

  return view === "demo" ? <Console onBack={() => go("landing")} /> : <Landing onOpen={() => go("demo")} />;
}
