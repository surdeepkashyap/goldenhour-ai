import type { Metadata } from "next";
import { ServiceWorkerRegistrar } from "@/components/ServiceWorkerRegistrar";
import "./globals.css";

export const metadata: Metadata = {
  title: "GoldenHour | Pre-Hospital Emergency Coordination & Handover Co-Pilot",
  description:
    "Non-diagnostic pre-hospital coordination, harm-minimizing first-aid guidance, capability-aware facility matching demo, and pre-arrival ER handover.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "GoldenHour",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased dark">
      <body className="min-h-full flex flex-col bg-[#070b14] text-slate-50 selection:bg-amber-500/30 font-sans">
        <ServiceWorkerRegistrar />
        {children}
      </body>
    </html>
  );
}
