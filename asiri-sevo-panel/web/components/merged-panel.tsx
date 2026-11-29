"use client";

import { useState } from "react";
import { Dashboard } from "@/components/dashboard";
import { BottomNav, type SevoTab } from "@/components/bottom-nav";
import { SevoView } from "@/components/sevo-panel";
import type { AetherStatus } from "@/lib/types";

export function MergedPanel({ initialStatus }: { initialStatus: AetherStatus }) {
  const [tab, setTab] = useState<SevoTab>("home");
  return (
    <>
      {tab === "home" ? (
        <Dashboard initialStatus={initialStatus} />
      ) : (
        <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-4 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(5.5rem,env(safe-area-inset-bottom))]">
          <SevoView tab={tab} />
        </main>
      )}
      <BottomNav tab={tab} onChange={setTab} />
    </>
  );
}
