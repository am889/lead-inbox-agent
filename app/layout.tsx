import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Lead & Inbox Agent — AI agent demo",
  description:
    "An AI agent that triages an inbox: qualifies and scores leads, updates the CRM, books calls and drafts replies in English and Arabic for human approval.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
