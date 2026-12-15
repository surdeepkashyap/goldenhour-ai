import { Suspense } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { type ErSessionInfo } from "@/components/ErDashboard";
import { ErDashboardShell } from "@/components/ErDashboardShell";
import { getAiModeAsync, getServerTimestampMs } from "@/lib/ai-parser";
import {
  ER_SESSION_COOKIE_NAME,
  filterHandoversForSession,
  verifySignedToken,
} from "@/lib/auth";
import { listHandoversAsync } from "@/lib/handover-store";

async function ErDashboardContent() {
  await connection();
  const aiMode = await getAiModeAsync();
  const cookieStore = await cookies();
  const token = cookieStore.get(ER_SESSION_COOKIE_NAME)?.value;
  const verified = await verifySignedToken(token);

  const initialSession: ErSessionInfo = verified
    ? {
        authenticated: true,
        role: verified.role,
        hospitalId: verified.hospitalId ?? null,
      }
    : { authenticated: false };

  const initialHandovers = verified
    ? filterHandoversForSession(verified, await listHandoversAsync())
    : [];
  const initialTimestampMs = getServerTimestampMs();

  return (
    <ErDashboardShell
      aiMode={aiMode}
      initialHandovers={initialHandovers}
      initialTimestampMs={initialTimestampMs}
      initialSession={initialSession}
    />
  );
}

export default function ErDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#070b14] text-slate-300 flex items-center justify-center text-sm">
          Loading ER Triage Receiving Console...
        </div>
      }
    >
      <ErDashboardContent />
    </Suspense>
  );
}
