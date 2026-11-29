"use client";

import { LayoutDashboard, ListTree, Filter, Send, Shield, Settings2 } from "lucide-react";

export type SevoTab = "home" | "inbounds" | "addresses" | "mtproxy" | "bot" | "settings";

const TABS: { id: SevoTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "home", label: "خانه", icon: LayoutDashboard },
  { id: "inbounds", label: "اینباندها", icon: ListTree },
  { id: "addresses", label: "آی‌پی تمیز", icon: Filter },
  { id: "mtproxy", label: "MTProxy", icon: Shield },
  { id: "bot", label: "ربات", icon: Send },
  { id: "settings", label: "تنظیمات", icon: Settings2 },
];

export function BottomNav({ tab, onChange }: { tab: SevoTab; onChange: (t: SevoTab) => void }) {
  return (
    <nav
      aria-label="ناوبری اصلی"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface/95 pb-[max(0.4rem,env(safe-area-inset-bottom))] backdrop-blur"
    >
      <div className="mx-auto flex w-full max-w-2xl items-stretch justify-around px-2">
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => onChange(id)}
              className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10px] transition-colors active:scale-95 ${
                active ? "bg-accent/10 text-accent" : "text-muted hover:text-foreground"
              }`}
            >
              <Icon aria-hidden size={19} strokeWidth={active ? 2.3 : 1.8} />
              <span className="whitespace-nowrap">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
