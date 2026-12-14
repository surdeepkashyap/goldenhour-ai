import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GoldenHour | Pre-Hospital Emergency Triage & ER Handover Co-Pilot",
  description:
    "Zero-harm pre-hospital stabilization, capability-aware hospital routing, and real-time ATMIST ER handover co-pilot.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased dark">
      <body className="min-h-full flex flex-col bg-[#070b14] text-slate-50 selection:bg-amber-500/30 font-sans">
        {children}
      </body>
    </html>
  );
}
