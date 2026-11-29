"use client";

import { useState } from "react";
import useSWR from "swr";
import {
  Copy, Pencil, Trash2, Plus, Download, Upload, RefreshCw, Check,
  Send, Shield, ToggleRight, Loader2, Activity, Server, Gauge, Settings,
} from "lucide-react";

type Inbound = {
  uid: string; label: string; limitBytes: number; usedBytes: number;
  maxConnections: number; active: boolean; createdAt: string; expiresAt: string | null;
  customPath: string; customSni: string; customHost: string; customFp: string;
  color: string; flag: string; fragment: string; encryption: string; outbound: string;
  expired: boolean; overQuota: boolean; healthy: boolean; vlessLink: string;
  subscriptionUrl: string; usagePercent: number; default: boolean;
};
type SevoState = {
  inbounds: Inbound[];
  addresses: string[];
  settings: Record<string, string | number | boolean>;
  mtproxy: { secret: string; bindPort: number; publicHost: string; publicPort: number; fakeDomain: string; enabled: boolean; tgLink: string };
  stats: {
    inboundsTotal: number; inboundsActive: number; usedBytes: number; monthlyLimitBytes: number;
    uptimeSeconds: number; cpuCount: number; cpuPercent: number; memoryPercent: number;
    diskPercent: number; diskFreeGb: number;
  };
};

const fetcher = (url: string) => fetch(url, { cache: "no-store" }).then((r) => r.json() as Promise<SevoState>);
const cardClass = "flex flex-col gap-3 rounded-3xl border border-border bg-surface p-4";
const btnClass = "flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-accent-foreground active:scale-[0.99] disabled:opacity-60";
const btnSoft = "flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 px-4 text-sm disabled:opacity-60";
const btnDanger = "flex min-h-11 items-center justify-center gap-2 rounded-xl border border-danger/40 bg-danger/10 px-4 text-sm text-danger disabled:opacity-60";
const inputClass = "min-h-11 w-full rounded-xl border border-border bg-surface-2 px-3 font-mono text-sm outline-none focus-visible:border-accent";

function fmtBytes(n: number) {
  if (!n) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i ? 1 : 0)} ${units[i]}`;
}
function fmtDuration(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
function copy(text: string) {
  void navigator.clipboard?.writeText(text);
}

function useSevoPanel() {
  const { data, mutate, error } = useSWR<SevoState>("/api/sevo/state", fetcher, {
    refreshInterval: 3000,
    revalidateOnFocus: true,
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function post(path: string, body?: unknown) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/sevo/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body || {}),
      });
      const d = (await res.json()) as { error?: string; ok?: boolean };
      if (!res.ok) throw new Error(d.error || "درخواست ناموفق بود");
      setMsg("انجام شد");
      await mutate();
      return d;
    } catch (e) {
      setMsg((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  }
  async function send(path: string, method: string, body?: unknown) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/sevo/${path}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const d = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(d.error || "درخواست ناموفق بود");
      await mutate();
      return d as Record<string, unknown>;
    } catch (e) {
      setMsg((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { data, mutate, error, busy, msg, post, send, setMsg };
}

function Status({ msg }: { msg: string | null }) {
  if (!msg) return null;
  return <p className="rounded-xl border border-accent/30 bg-accent/10 px-3 py-2 text-sm text-accent">{msg}</p>;
}

function StatsView({ data }: { data: SevoState }) {
  const s = data.stats;
  const rows: [string, string][] = [
    ["اینباندها", `${s.inboundsActive} / ${s.inboundsTotal}`],
    ["مصرف کل", fmtBytes(s.usedBytes)],
    ["آپتایم", fmtDuration(s.uptimeSeconds)],
    ["پردازنده", `${s.cpuPercent}% (${s.cpuCount})`],
    ["حافظه", `${s.memoryPercent}%`],
    ["دیسک", `${s.diskPercent}% · ${s.diskFreeGb} GB`],
  ];
  return (
    <section className={cardClass} aria-labelledby="stats-title">
      <h2 id="stats-title" className="flex items-center gap-2 text-sm font-semibold"><Activity size={16} className="text-accent" /> وضعیت سیستم</h2>
      <div className="grid grid-cols-2 gap-2">
        {rows.map(([k, v]) => (
          <div key={k} className="flex flex-col gap-1 rounded-xl bg-surface-2 px-3 py-2">
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="font-mono text-sm" dir="ltr">{v}</dd>
          </div>
        ))}
      </div>
    </section>
  );
}

function InboundsView({ panel }: { panel: ReturnType<typeof useSevoPanel> }) {
  const { data, busy, post, send, msg } = panel;
  const [label, setLabel] = useState("");
  const [limit, setLimit] = useState("0");
  const [days, setDays] = useState("30");
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "off">("all");
  const list = (data?.inbounds || []).filter((i) => {
    if (filter === "active" && !i.active) return false;
    if (filter === "off" && i.active) return false;
    return !search || i.label.toLowerCase().includes(search.toLowerCase()) || i.uid.includes(search);
  });
  const toggle = (uid: string) => setSelected((s) => (s.includes(uid) ? s.filter((x) => x !== uid) : [...s, uid]));
  return (
    <>
      <Status msg={msg} />
      <StatsView data={data || { inbounds: [], addresses: [], settings: {}, mtproxy: { secret: "", bindPort: 443, publicHost: "", publicPort: 443, fakeDomain: "", enabled: false, tgLink: "" }, stats: { inboundsTotal: 0, inboundsActive: 0, usedBytes: 0, monthlyLimitBytes: 0, uptimeSeconds: 0, cpuCount: 0, cpuPercent: 0, memoryPercent: 0, diskPercent: 0, diskFreeGb: 0 } }} />
      <section className={cardClass} aria-labelledby="inbounds-title">
        <h2 id="inbounds-title" className="flex items-center gap-2 text-sm font-semibold"><Server size={16} className="text-accent" /> اینباندها</h2>
        <div className="flex flex-col gap-2">
          <input className={inputClass} placeholder="برچسب" dir="auto" value={label} onChange={(e) => setLabel(e.target.value)} />
          <div className="grid grid-cols-2 gap-2">
            <input className={inputClass} placeholder="حد حجم (GB)" dir="ltr" value={limit} onChange={(e) => setLimit(e.target.value)} />
            <input className={inputClass} placeholder="اعتبار (روز)" dir="ltr" value={days} onChange={(e) => setDays(e.target.value)} />
          </div>
          <button className={btnClass} disabled={busy} onClick={() => void post("inbounds", { label: label || "This Server is Free", limitValue: limit, limitUnit: "GB", daysValid: days })}>
            <Plus size={16} /> ایجاد اینباند
          </button>
        </div>
        <div className="flex gap-2 border-t border-border pt-3">
          <button className={btnSoft} disabled={busy} onClick={() => void post("inbounds/import", { links: [] })}><Upload size={16} /> ایمپورت</button>
          <button className={btnSoft} onClick={() => copy(JSON.stringify(data?.inbounds || [], null, 2))}><Download size={16} /> اکسپورت</button>
        </div>
        <input className={inputClass} placeholder="جستجو..." dir="auto" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="flex gap-2" role="group" aria-label="فیلتر">
          {(["all", "active", "off"] as const).map((f) => (
            <button key={f} onClick={() => setFilter(f)} className={`min-h-10 rounded-xl px-3 text-sm ${filter === f ? "bg-accent/15 text-accent" : "bg-surface-2 text-muted"}`}>
              {f === "all" ? "همه" : f === "active" ? "فعال" : "خاموش"}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={btnSoft} disabled={busy || !selected.length} onClick={() => void post("inbounds/batch", { uids: selected, action: "activate" })}>فعال کردن</button>
          <button className={btnSoft} disabled={busy || !selected.length} onClick={() => void post("inbounds/batch", { uids: selected, action: "deactivate" })}>غیرفعال کردن</button>
          <button className={btnSoft} disabled={busy || !selected.length} onClick={() => void post("inbounds/batch", { uids: selected, action: "reset_usage" })}>بازنشانی مصرف</button>
          <button className={btnDanger} disabled={busy || !selected.length} onClick={() => void post("inbounds/batch", { uids: selected, action: "delete" })}>حذف انتخابشده</button>
        </div>
        <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={list.length > 0 && selected.length === list.length} onChange={(e) => setSelected(e.target.checked ? list.map((i) => i.uid) : [])} /> انتخاب همه</label>
        <div className="flex flex-col gap-2">
          {list.map((i) => (
            <div key={i.uid} className="flex flex-col gap-2 rounded-2xl border border-border p-3">
              <div className="flex items-center gap-2">
                <input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={selected.includes(i.uid)} onChange={() => toggle(i.uid)} />
                <span className="flex-1 truncate text-sm font-medium">{i.label}</span>
                <span className={`rounded-full px-2.5 py-1 text-xs ${i.healthy ? "bg-accent/10 text-accent" : "bg-danger/10 text-danger"}`}>{i.healthy ? "ON" : "OFF"}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs text-muted">
                <span>مصرف: <b className="font-mono text-foreground" dir="ltr">{fmtBytes(i.usedBytes)} / {i.limitBytes ? fmtBytes(i.limitBytes) : "∞"}</b></span>
                <span>اتصال: <b className="font-mono text-foreground" dir="ltr">{i.maxConnections || "∞"}</b></span>
                <span>انقضا: <b className="font-mono text-foreground" dir="ltr">{i.expiresAt ? new Date(i.expiresAt).toLocaleDateString("fa-IR") : "∞"}</b></span>
                <span>نوع: <b className="font-mono text-foreground" dir="ltr">{i.encryption}</b></span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button className="flex min-h-10 items-center gap-1 rounded-xl border border-border bg-surface-2 px-3 text-xs" onClick={() => copy(i.vlessLink)}><Copy size={14} /> لینک VLESS</button>
                <button className="flex min-h-10 items-center gap-1 rounded-xl border border-border bg-surface-2 px-3 text-xs" onClick={() => copy(i.subscriptionUrl)}><Copy size={14} /> اشتراک</button>
                <button className="flex min-h-10 items-center gap-1 rounded-xl border border-accent/40 bg-accent/10 px-3 text-xs text-accent" disabled={busy} onClick={() => void send(`inbounds/${i.uid}/new-uuid`, "POST")}><RefreshCw size={14} /> UUID</button>
                <button className="flex min-h-10 items-center gap-1 rounded-xl border border-border bg-surface-2 px-3 text-xs" onClick={() => copy(JSON.stringify(i, null, 2))}><Pencil size={14} /> جزئیات</button>
                <button className={`flex min-h-10 items-center gap-1 rounded-xl border px-3 text-xs ${i.active ? "border-warn/40 bg-warn/10 text-warn" : "border-accent/40 bg-accent/10 text-accent"}`} disabled={busy} onClick={() => void send(`inbounds/${i.uid}`, "PATCH", { active: !i.active })}><ToggleRight size={14} /> {i.active ? "خاموش" : "روشن"}</button>
                {!i.default && <button className="flex min-h-10 items-center gap-1 rounded-xl border border-danger/40 bg-danger/10 px-3 text-xs text-danger" disabled={busy} onClick={() => void send(`inbounds/${i.uid}`, "DELETE")}><Trash2 size={14} /> حذف</button>}
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

function AddressesView({ panel }: { panel: ReturnType<typeof useSevoPanel> }) {
  const { data, busy, post, send, msg } = panel;
  const [text, setText] = useState("");
  const [selected, setSelected] = useState<number[]>([]);
  const toggle = (i: number) => setSelected((s) => (s.includes(i) ? s.filter((x) => x !== i) : [...s, i]));
  return (
    <>
      <Status msg={msg} />
      <section className={cardClass} aria-labelledby="addresses-title">
        <h2 id="addresses-title" className="flex items-center gap-2 text-sm font-semibold"><Gauge size={16} className="text-accent" /> آی‌پی تمیز</h2>
        <p className="text-xs text-muted">آدرسها بهصورت دستی اضافه میشوند و هیچ لیست پیشفرضی بهطور خودکار وارد نمیشود.</p>
        <textarea className={`${inputClass} min-h-28`} dir="ltr" placeholder={"8.8.8.8\nexample.com"} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <button className={btnClass} disabled={busy || !text.trim()} onClick={() => void post("addresses/batch", { addresses: text.split(/[\n,; ]+/).map((s) => s.trim()).filter(Boolean) }).then(() => setText(""))}>
            <Plus size={16} /> اضافه کردن همه
          </button>
          <button className={btnDanger} disabled={busy || !data?.addresses.length} onClick={() => void send("addresses", "DELETE")}><Trash2 size={16} /> حذفهمه</button>
          <button className={btnDanger} disabled={busy || !selected.length} onClick={() => void post("addresses/bulk-delete", { indices: selected }).then(() => setSelected([]))}><Trash2 size={16} /> حذف انتخابشده</button>
        </div>
        <div className="flex flex-col gap-2">
          {(data?.addresses || []).map((a, i) => (
            <div key={`${a}-${i}`} className="flex items-center gap-2 rounded-xl border border-border bg-surface-2 px-3 py-2">
              <input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={selected.includes(i)} onChange={() => toggle(i)} />
              <span className="flex-1 font-mono text-sm" dir="ltr">{a}</span>
              <button className="flex size-10 items-center justify-center rounded-lg text-muted active:bg-border/40" disabled={busy} onClick={() => void send(`addresses/${i}`, "DELETE")} aria-label="حذف"><Trash2 size={16} /></button>
            </div>
          ))}
          {!data?.addresses.length && <p className="rounded-xl border border-border bg-surface-2 px-3 py-6 text-center text-sm text-muted">هیچ آدرسی اضافه نشده است.</p>}
        </div>
      </section>
    </>
  );
}

function MtproxyView({ panel }: { panel: ReturnType<typeof useSevoPanel> }) {
  const { data, busy, post, msg } = panel;
  const m = data?.mtproxy;
  const [host, setHost] = useState("");
  const [bindPort, setBindPort] = useState("443");
  const [publicPort, setPublicPort] = useState("443");
  return (
    <>
      <Status msg={msg} />
      <section className={cardClass} aria-labelledby="mt-title">
        <h2 id="mt-title" className="flex items-center gap-2 text-sm font-semibold"><Shield size={16} className="text-accent" /> MTProxy</h2>
        {m && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-col gap-1 rounded-xl bg-surface-2 px-3 py-2"><span className="text-xs text-muted">لینک تلگرام</span><span className="break-all font-mono text-xs" dir="ltr">{m.tgLink}</span></div>
            <div className="flex flex-col gap-1 rounded-xl bg-surface-2 px-3 py-2"><span className="text-xs text-muted">secret</span><span className="break-all font-mono text-xs" dir="ltr">{m.secret}</span></div>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1 rounded-xl bg-surface-2 px-3 py-2"><span className="text-xs text-muted">پورت داخلی</span><span className="font-mono text-sm" dir="ltr">{m.bindPort}</span></div>
              <div className="flex flex-col gap-1 rounded-xl bg-surface-2 px-3 py-2"><span className="text-xs text-muted">پورت عمومی</span><span className="font-mono text-sm" dir="ltr">{m.publicPort}</span></div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input className={inputClass} dir="ltr" placeholder="domain" value={host} onChange={(e) => setHost(e.target.value)} />
              <input className={inputClass} dir="ltr" placeholder="bind" value={bindPort} onChange={(e) => setBindPort(e.target.value)} />
              <input className={inputClass} dir="ltr" placeholder="public" value={publicPort} onChange={(e) => setPublicPort(e.target.value)} />
            </div>
            <div className="flex flex-wrap gap-2">
              <button className={btnSoft} disabled={busy} onClick={() => void copy(m.tgLink)}><Copy size={16} /> کپی لینک</button>
              <button className={btnSoft} disabled={busy} onClick={() => void post("mtproxy", { action: "regenerate", fakeDomain: host || undefined })}><RefreshCw size={16} /> ساخت secret</button>
              <button className={btnSoft} disabled={busy} onClick={() => void post("mtproxy", { action: "set-endpoint", bindPort: Number(bindPort), publicHost: host, publicPort: Number(publicPort) })}><Check size={16} /> ذخیره اندپوینت</button>
              <button className={btnSoft} disabled={busy} onClick={() => void post("mtproxy", { action: "toggle", enabled: !m.enabled })}>{m.enabled ? "خاموش کردن" : "روشن کردن"}</button>
            </div>
          </div>
        )}
      </section>
    </>
  );
}

function BotView({ panel }: { panel: ReturnType<typeof useSevoPanel> }) {
  const { data, busy, post, msg } = panel;
  const s = data?.settings || {};
  const [token, setToken] = useState(String(s.tgBotToken || ""));
  const [chat, setChat] = useState(String(s.tgChatId || ""));
  return (
    <>
      <Status msg={msg} />
      <section className={cardClass} aria-labelledby="bot-title">
        <h2 id="bot-title" className="flex items-center gap-2 text-sm font-semibold"><Send size={16} className="text-accent" /> ربات تلگرام</h2>
        <input className={inputClass} dir="ltr" placeholder="Bot token" value={token} onChange={(e) => setToken(e.target.value)} />
        <input className={inputClass} dir="ltr" placeholder="Chat ID" value={chat} onChange={(e) => setChat(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <button className={btnClass} disabled={busy} onClick={() => void post("settings", { tgBotToken: token, tgChatId: chat })}><Check size={16} /> ذخیره</button>
          <button className={btnSoft} disabled={busy} onClick={() => void post("bot/test", { tgBotToken: token, tgChatId: chat })}><Send size={16} /> تست اعلان</button>
        </div>
      </section>
    </>
  );
}

function SettingsView({ panel }: { panel: ReturnType<typeof useSevoPanel> }) {
  const { data, busy, post, msg } = panel;
  const s = data?.settings || {};
  const [form, setForm] = useState<Record<string, string>>({});
  const fields: { key: string; label: string; type?: string }[] = [
    { key: "footerText", label: "متن صفحه ورود" },
    { key: "defaultPath", label: "مسیر پیشفرض WS" },
    { key: "timezoneOffset", label: "تفاضل زمانی", type: "number" },
    { key: "defaultLimitBytes", label: "حد پیشفرض (بایت)", type: "number" },
    { key: "defaultExpiryDays", label: "اعتبار پیشفرض (روز)", type: "number" },
    { key: "defaultMaxConnections", label: "حد اتصال پیشفرض", type: "number" },
    { key: "monthlyLimitGb", label: "حد ماهانه (GB)", type: "number" },
    { key: "keepAliveInterval", label: "فاصله Keep Alive", type: "number" },
  ];
  const value = (k: string) => form[k] !== undefined ? form[k] : String(s[k] ?? "");
  return (
    <>
      <Status msg={msg} />
      <section className={cardClass} aria-labelledby="settings-title">
        <h2 id="settings-title" className="flex items-center gap-2 text-sm font-semibold"><Settings size={16} className="text-accent" /> تنظیمات پنل</h2>
        {fields.map((f) => (
          <label key={f.key} className="flex flex-col gap-1 text-sm">
            <span className="text-xs text-muted">{f.label}</span>
            <input className={inputClass} dir={f.type === "number" ? "ltr" : "auto"} type={f.type || "text"} value={value(f.key)} onChange={(e) => setForm((x) => ({ ...x, [f.key]: e.target.value }))} />
          </label>
        ))}
        <label className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2 text-sm">
          <span>Keep Alive</span>
          <input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={Boolean(s.keepAliveEnabled)} onChange={(e) => void post("settings", { keepAliveEnabled: e.target.checked })} />
        </label>
        <label className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2 text-sm">
          <span>غیرفعالسازی خودکار منقضیشدهها</span>
          <input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={Boolean(s.autoDisableEnabled)} onChange={(e) => void post("settings", { autoDisableEnabled: e.target.checked })} />
        </label>
        <button className={btnClass} disabled={busy} onClick={() => void post("settings", Object.fromEntries(Object.entries(form).map(([k, v]) => [k, /^\d+$/.test(v) ? Number(v) : v])))}><Check size={16} /> ذخیره تنظیمات</button>
        <div className="flex gap-2 border-t border-border pt-3">
          <button className={btnSoft} disabled={busy} onClick={() => void copy(JSON.stringify({ settings: data?.settings, addresses: data?.addresses, links: data?.inbounds }, null, 2))}><Download size={16} /> بکاپ</button>
          <label className={btnSoft}><Upload size={16} /> ریستور<input type="file" accept="application/json" className="sr-only" onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            void f.text().then((t) => { try { void post("backup", JSON.parse(t)); } catch { /* ignore invalid json */ } });
          }} /></label>
        </div>
      </section>
    </>
  );
}

export function SevoView({ tab }: { tab: string }) {
  const panel = useSevoPanel();
  if (panel.error) return <p className="rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">خطا در بارگذاری وضعیت پنل</p>;
  if (!panel.data) return <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted"><Loader2 size={18} className="animate-spin" /> در حال بارگذاری...</p>;
  if (tab === "inbounds") return <InboundsView panel={panel} />;
  if (tab === "addresses") return <AddressesView panel={panel} />;
  if (tab === "mtproxy") return <MtproxyView panel={panel} />;
  if (tab === "bot") return <BotView panel={panel} />;
  if (tab === "settings") return <SettingsView panel={panel} />;
  return null;
}
