// Builds the whole app into one self-contained HTML file: dist/index.html
import { build } from "esbuild";
import { readFileSync, writeFileSync, mkdirSync } from "fs";
const out = await build({
  entryPoints: ["standalone/main.tsx"], bundle: true, minify: true, write: false, format: "iife",
  jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, tsconfig: "tsconfig.json",
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const css = readFileSync("app/globals.css", "utf8");
mkdirSync("dist", { recursive: true });
writeFileSync("dist/index.html", `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Lead & Inbox Agent — AI agent demo</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&family=Space+Grotesk:wght@400;500;700&display=swap" rel="stylesheet">
<style>${css}</style></head><body><div id="root"></div><script>${js}</script></body></html>`);
console.log("dist/index.html", (js.length / 1024).toFixed(0), "KB js");
