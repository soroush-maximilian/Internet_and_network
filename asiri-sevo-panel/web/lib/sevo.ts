import "server-only";
import { existsSync, mkdirSync, readFileSync, renameSync, statfsSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomBytes, randomUUID } from "node:crypto";

export const ENCRYPTIONS = ["none", "aes-128-gcm", "aes-256-gcm", "chacha20-poly1305", "zero"];
export const OUTBOUNDS = ["default", "direct", "aether", "auto"];

export interface Inbound {
  uid: string;
  label: string;
  limitBytes: number;
  usedBytes: number;
  maxConnections: number;
  active: boolean;
  createdAt: string;
  expiresAt: string | null;
  customPath: string;
  customSni: string;
  customHost: string;
  customFp: string;
  color: string;
  flag: string;
  fragment: string;
  encryption: string;
  outbound: string;
}

export interface SevoSettings {
  footerText: string;
  defaultPath: string;
  timezoneOffset: number;
  themeColor: "dark" | "light" | "blue";
  defaultLang: "fa" | "en";
  keepAliveEnabled: boolean;
  keepAliveMode: "simple" | "advanced";
  keepAliveInterval: number;
  tgBotToken: string;
  tgChatId: string;
  tgLang: "fa" | "en";
  tgNotifyEnabled: boolean;
  tgReportEnabled: boolean;
  tgEvents: string;
  tgInterval: number;
  defaultLimitBytes: number;
  defaultExpiryDays: number;
  defaultMaxConnections: number;
  monthlyLimitGb: number;
  autoDisableEnabled: boolean;
}

export interface MtproxyConfig {
  enabled: boolean;
  secret: string;
  bindPort: number;
  publicHost: string;
  publicPort: number;
  fakeDomain: string;
}

export interface SevoData {
  version: number;
  inbounds: Inbound[];
  addresses: string[];
  settings: SevoSettings;
  mtproxy: MtproxyConfig;
  updatedAt: string;
}

const DEFAULT_SETTINGS: SevoSettings = {
  footerText: "",
  defaultPath: "/ws/{uid}",
  timezoneOffset: 0,
  themeColor: "dark",
  defaultLang: "fa",
  keepAliveEnabled: true,
  keepAliveMode: "simple",
  keepAliveInterval: 300,
  tgBotToken: "",
  tgChatId: "",
  tgLang: "fa",
  tgNotifyEnabled: false,
  tgReportEnabled: false,
  tgEvents: "",
  tgInterval: 1,
  defaultLimitBytes: 0,
  defaultExpiryDays: 30,
  defaultMaxConnections: 0,
  monthlyLimitGb: 0,
  autoDisableEnabled: false,
};

function defaultInbound(): Inbound {
  return {
    uid: randomUUID(),
    label: "This Server is Free",
    limitBytes: 0,
    usedBytes: 0,
    maxConnections: 0,
    active: true,
    createdAt: new Date().toISOString(),
    expiresAt: null,
    customPath: "",
    customSni: "",
    customHost: "",
    customFp: "chrome",
    color: "#39ff14",
    flag: "",
    fragment: "",
    encryption: "none",
    outbound: "default",
  };
}

function emptyData(): SevoData {
  return {
    version: 1,
    inbounds: [defaultInbound()],
    addresses: [],
    settings: { ...DEFAULT_SETTINGS },
    mtproxy: {
      enabled: true,
      secret: "ee" + randomBytes(16).toString("hex") + Buffer.from("www.cloudflare.com", "utf8").toString("hex"),
      bindPort: 443,
      publicHost: process.env.RAILWAY_TCP_PROXY_DOMAIN || "",
      publicPort: Number(process.env.RAILWAY_TCP_PROXY_PORT || 443),
      fakeDomain: "www.cloudflare.com",
    },
    updatedAt: new Date().toISOString(),
  };
}

export function dataDir() {
  return path.join(os.tmpdir(), ".aether");
}

function dataFile() {
  return path.join(dataDir(), "sevo-panel.json");
}

const globalStore = globalThis as unknown as { __sevoPanelData?: SevoData };

export function loadSevo(): SevoData {
  if (globalStore.__sevoPanelData) return globalStore.__sevoPanelData;
  let data = emptyData();
  try {
    if (existsSync(dataFile())) {
      const parsed = JSON.parse(readFileSync(dataFile(), "utf8")) as Partial<SevoData>;
      data = {
        ...data,
        ...parsed,
        settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
        mtproxy: { ...data.mtproxy, ...(parsed.mtproxy || {}) },
      };
    }
  } catch {
    // corrupted or unreadable file: fall back to in-memory defaults
  }
  globalStore.__sevoPanelData = data;
  return data;
}

export function saveSevo(patch: Partial<SevoData>): SevoData {
  const current = loadSevo();
  const next: SevoData = {
    ...current,
    ...patch,
    settings: { ...current.settings, ...(patch.settings || {}) },
    mtproxy: { ...current.mtproxy, ...(patch.mtproxy || {}) },
    version: 1,
    updatedAt: new Date().toISOString(),
  };
  try {
    mkdirSync(dataDir(), { recursive: true });
    const tmp = `${dataFile()}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(next, null, 2), { mode: 0o600 });
    renameSync(tmp, dataFile());
  } catch {
    // keep in-memory state when the filesystem is read-only
  }
  globalStore.__sevoPanelData = next;
  return next;
}

export function domain(): string {
  return (
    process.env.INBOUND_PUBLIC_HOST ||
    process.env.DOMAIN ||
    process.env.RAILWAY_PUBLIC_DOMAIN ||
    process.env.RENDER_EXTERNAL_HOSTNAME ||
    "localhost"
  ).replace(/^https?:\/\//, "").replace(/\/$/, "");
}

function secPath(p: string) {
  const s = String(p || "").trim();
  if (!s.startsWith("/")) return `/${s}`;
  return s.replace(/\/{2,}/g, "/") || "/";
}

export function vlessLink(inbound: Inbound, address?: string): string {
  const settings = loadSevo().settings;
  const host = address || domain();
  const path = secPath(inbound.customPath || settings.defaultPath || "/ws/{uid}")
    .replaceAll("{uid}", inbound.uid)
    .replaceAll("{uuid}", inbound.uid);
  const sni = inbound.customSni || host;
  const remark = `${inbound.label} ${inbound.flag || ""}`.trim();
  const q = new URLSearchParams();
  q.set("encryption", inbound.encryption || "none");
  q.set("security", "tls");
  q.set("type", "ws");
  q.set("host", inbound.customHost || host);
  q.set("path", path);
  q.set("sni", sni);
  q.set("fp", inbound.customFp || "chrome");
  q.set("alpn", "http/1.1");
  if (inbound.fragment) q.set("fragment", inbound.fragment);
  return `vless://${inbound.uid}@${host}:443?${q.toString()}#${encodeURIComponent(remark)}`;
}

export function subscription(uid: string): string | null {
  const data = loadSevo();
  const inbound = data.inbounds.find((i) => i.uid === uid && i.active);
  if (!inbound) return null;
  const nodes = [vlessLink(inbound), ...data.addresses.map((a) => vlessLink(inbound, a))];
  return Buffer.from(nodes.join("\n"), "utf8").toString("base64");
}

export function inboundView(i: Inbound) {
  const settings = loadSevo().settings;
  const expired = i.expiresAt ? new Date(i.expiresAt).getTime() < Date.now() : false;
  const overQuota = i.limitBytes > 0 && i.usedBytes >= i.limitBytes;
  return {
    ...i,
    expired,
    overQuota,
    healthy: i.active && !expired && !overQuota,
    vlessLink: vlessLink(i),
    subscriptionUrl: `https://${domain()}/sub/${i.uid}`,
    usagePercent: i.limitBytes > 0 ? Math.min(100, Math.round((i.usedBytes / i.limitBytes) * 100)) : 0,
    default: i.label === "This Server is Free",
    defaultLimitBytes: settings.defaultLimitBytes,
  };
}

export function tgLink() {
  const m = loadSevo().mtproxy;
  const host = m.publicHost || domain();
  return `tg://proxy?server=${encodeURIComponent(host)}&port=${m.publicPort}&secret=${m.secret}`;
}

export function sevoStats() {
  const data = loadSevo();
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const c of cpus) {
    for (const k of Object.keys(c.times)) {
      const v = c.times[k as keyof typeof c.times];
      total += v;
      if (k === "idle") idle += v;
    }
  }
  let diskFreeGb = 0;
  let diskPercent = 0;
  try {
    const s = statfsSync(dataDir());
    const free = s.bavail * s.bsize;
    const all = s.blocks * s.bsize;
    diskFreeGb = Math.round((free / 1024 ** 3) * 10) / 10;
    diskPercent = all > 0 ? Math.round(((all - free) / all) * 100) : 0;
  } catch {
    // statfs is not available on every platform
  }
  const used = data.inbounds.reduce((sum, i) => sum + i.usedBytes, 0);
  return {
    inboundsTotal: data.inbounds.length,
    inboundsActive: data.inbounds.filter((i) => i.active).length,
    usedBytes: used,
    monthlyLimitBytes: data.settings.monthlyLimitGb * 1024 ** 3,
    uptimeSeconds: Math.floor(process.uptime()),
    cpuCount: cpus.length,
    cpuPercent: total > 0 ? Math.round(((total - idle) / total) * 100) : 0,
    memoryPercent: Math.round(((os.totalmem() - os.freemem()) / os.totalmem()) * 100),
    diskPercent,
    diskFreeGb,
  };
}
