import {
  ENCRYPTIONS,
  OUTBOUNDS,
  inboundView,
  loadSevo,
  saveSevo,
  sevoStats,
  subscription,
  tgLink,
  vlessLink,
  type Inbound,
  type SevoData,
} from "@/lib/sevo";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ path: string[] }> };

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
function fail(message: string, status = 400) {
  return json({ error: message }, status);
}
async function body(req: Request): Promise<Record<string, unknown>> {
  return (await req.json().catch(() => ({}))) as Record<string, unknown>;
}
function str(v: unknown, fallback = "") {
  return typeof v === "string" ? v.trim() : fallback;
}
function num(v: unknown, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
function bool(v: unknown, fallback = false) {
  return typeof v === "boolean" ? v : fallback;
}
function uuid(v: unknown) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ""));
}
function validAddress(value: string) {
  if (!value || value.length > 253 || /\s/.test(value)) return false;
  return /^[A-Za-z0-9._:~[\]-]+$/.test(value) && value.includes(".") || /^\[?[0-9a-fA-F:.]+\]?$/.test(value);
}
function newInbound(input: Record<string, unknown>, data: SevoData): Inbound {
  const s = data.settings;
  const unit = str(input.limitUnit, "GB");
  const factor = unit === "GB" ? 1024 ** 3 : unit === "MB" ? 1024 ** 2 : 1;
  const limitBytes = input.limitValue === undefined || input.limitValue === "" ? s.defaultLimitBytes : Math.max(0, Math.round(num(input.limitValue) * factor));
  const days = input.daysValid === undefined || input.daysValid === "" ? s.defaultExpiryDays : Math.max(0, num(input.daysValid));
  const label = str(input.label, "This Server is Free");
  if (!/^[a-zA-Z0-9\-_. ]{1,64}$/.test(label)) throw new Error("Invalid label");
  const uid = str(input.uuid) || crypto.randomUUID();
  if (!uuid(uid)) throw new Error("Invalid uuid");
  if (data.inbounds.some((i) => i.uid === uid)) throw new Error("Duplicate uuid");
  const encryption = str(input.encryption, "none");
  if (!ENCRYPTIONS.includes(encryption)) throw new Error("Invalid encryption");
  const outbound = str(input.outbound, "default");
  if (!OUTBOUNDS.includes(outbound) && !outbound.startsWith("socks5://")) throw new Error("Invalid outbound");
  return {
    uid,
    label,
    limitBytes,
    usedBytes: 0,
    maxConnections: input.maxConnections === undefined ? s.defaultMaxConnections : Math.max(0, Math.round(num(input.maxConnections))),
    active: input.active === undefined ? true : bool(input.active),
    createdAt: new Date().toISOString(),
    expiresAt: days > 0 ? new Date(Date.now() + days * 86400000).toISOString() : null,
    customPath: str(input.customPath),
    customSni: str(input.customSni),
    customHost: str(input.customHost),
    customFp: str(input.customFp, "chrome"),
    color: str(input.color, "#39ff14"),
    flag: str(input.flag),
    fragment: str(input.fragment),
    encryption,
    outbound,
  };
}
function isDefault(i: Inbound) {
  return i.label === "This Server is Free";
}

async function handle(req: Request, parts: string[], method: string) {
  const key = parts.join("/");
  const data = loadSevo();

  if (key === "state" && method === "GET") {
    return json({
      inbounds: data.inbounds.map(inboundView),
      addresses: data.addresses,
      settings: data.settings,
      mtproxy: { ...data.mtproxy, tgLink: tgLink() },
      stats: sevoStats(),
      domain: data.settings.defaultPath,
    });
  }

  if (key === "stats" && method === "GET") return json(sevoStats());

  if (key === "inbounds" && method === "GET") {
    return json({ inbounds: data.inbounds.map(inboundView) });
  }
  if (key === "inbounds" && method === "POST") {
    try {
      const inbound = newInbound(await body(req), data);
      const next = saveSevo({ inbounds: [...data.inbounds, inbound] });
      return json({ ok: true, inbound: inboundView(next.inbounds.find((i) => i.uid === inbound.uid)!) });
    } catch (e) {
      return fail((e as Error).message);
    }
  }
  if (key === "inbounds/import" && method === "POST") {
    const b = await body(req);
    const list = (Array.isArray(b.links) ? b.links : Array.isArray(b) ? b : []) as Record<string, unknown>[];
    const next = [...data.inbounds];
    let imported = 0;
    for (const raw of list) {
      try {
        const i = newInbound(raw, { ...data, inbounds: next });
        next.push(i);
        imported++;
      } catch {
        // skip invalid entries
      }
    }
    saveSevo({ inbounds: next });
    return json({ ok: true, imported });
  }
  if (key === "inbounds/export" && method === "GET") return json(data.inbounds);
  if (key === "inbounds/batch" && method === "POST") {
    const b = await body(req);
    const uids = Array.isArray(b.uids) ? b.uids.map(String) : [];
    const action = str(b.action);
    if (!["activate", "deactivate", "reset_usage", "delete"].includes(action)) return fail("Invalid action");
    let inbounds = data.inbounds.filter((i) => !uids.includes(i.uid) || isDefault(i));
    if (action === "activate") inbounds = data.inbounds.map((i) => (uids.includes(i.uid) ? { ...i, active: true } : i));
    if (action === "deactivate") inbounds = data.inbounds.map((i) => (uids.includes(i.uid) && !isDefault(i) ? { ...i, active: false } : i));
    if (action === "reset_usage") inbounds = data.inbounds.map((i) => (uids.includes(i.uid) ? { ...i, usedBytes: 0 } : i));
    saveSevo({ inbounds });
    return json({ ok: true });
  }
  const inboundMatch = key.match(/^inbounds\/([^/]+)(?:\/(new-uuid))?$/);
  if (inboundMatch) {
    const uid = decodeURIComponent(inboundMatch[1]);
    const sub = inboundMatch[2];
    const index = data.inbounds.findIndex((i) => i.uid === uid);
    if (index < 0) return fail("Not found", 404);
    const current = data.inbounds[index];
    if (sub === "new-uuid" && method === "POST") {
      const newUid = crypto.randomUUID();
      const inbounds = [...data.inbounds];
      inbounds[index] = { ...current, uid: newUid };
      saveSevo({ inbounds });
      return json({ ok: true, newUuid: newUid });
    }
    if (method === "PATCH") {
      if (isDefault(current) && "label" in (await body(req).catch(() => ({})))) return fail("Cannot rename the default inbound");
      const patch = await body(req);
      const next: Inbound = { ...current };
      if (typeof patch.active === "boolean") next.active = patch.active;
      if (patch.resetUsage === true) next.usedBytes = 0;
      if (typeof patch.label === "string" && /^[a-zA-Z0-9\-_. ]{1,64}$/.test(patch.label.trim())) next.label = patch.label.trim();
      if (patch.limitValue !== undefined) {
        const unit = str(patch.limitUnit, "GB");
        const factor = unit === "GB" ? 1024 ** 3 : unit === "MB" ? 1024 ** 2 : 1;
        next.limitBytes = Math.max(0, Math.round(num(patch.limitValue) * factor));
      }
      if (patch.maxConnections !== undefined) next.maxConnections = Math.max(0, Math.round(num(patch.maxConnections)));
      if (patch.daysValid !== undefined) {
        const days = Math.max(0, num(patch.daysValid));
        next.expiresAt = days > 0 ? new Date(Date.now() + days * 86400000).toISOString() : null;
      }
      for (const k of ["customPath", "customSni", "customHost", "customFp", "color", "flag", "fragment"] as const) {
        if (typeof patch[k] === "string") Object.assign(next, { [k]: patch[k] });
      }
      if (typeof patch.encryption === "string" && ENCRYPTIONS.includes(patch.encryption)) next.encryption = patch.encryption;
      if (typeof patch.outbound === "string") next.outbound = patch.outbound;
      const inbounds = [...data.inbounds];
      inbounds[index] = next;
      saveSevo({ inbounds });
      return json({ ok: true, inbound: inboundView(next) });
    }
    if (method === "DELETE") {
      if (isDefault(current)) return fail("Cannot delete the default inbound");
      saveSevo({ inbounds: data.inbounds.filter((i) => i.uid !== uid) });
      return json({ ok: true });
    }
  }

  if (key === "addresses" && method === "GET") return json({ addresses: data.addresses });
  if (key === "addresses" && method === "POST") {
    const b = await body(req);
    const list = Array.isArray(b.addresses) ? b.addresses.map((v) => str(v)) : [str(b.address)];
    const next = [...data.addresses];
    let added = 0;
    for (const a of list) {
      if (validAddress(a) && !next.includes(a)) {
        next.push(a);
        added++;
      }
    }
    saveSevo({ addresses: next });
    return json({ ok: true, added, addresses: next });
  }
  if (key === "addresses" && method === "DELETE") {
    saveSevo({ addresses: [] });
    return json({ ok: true, addresses: [] });
  }
  if (key === "addresses/batch" && method === "POST") {
    const b = await body(req);
    const list = Array.isArray(b.addresses) ? b.addresses.map((v) => str(v)) : [];
    const next = [...data.addresses];
    let added = 0;
    for (const a of list) {
      if (validAddress(a) && !next.includes(a)) {
        next.push(a);
        added++;
      }
    }
    saveSevo({ addresses: next });
    return json({ ok: true, added, addresses: next });
  }
  if (key === "addresses/bulk-delete" && method === "POST") {
    const b = await body(req);
    const idx = Array.isArray(b.indices) ? b.indices.map(Number).sort((a, c) => c - a) : [];
    const next = [...data.addresses];
    for (const i of idx) if (i >= 0 && i < next.length) next.splice(i, 1);
    saveSevo({ addresses: next });
    return json({ ok: true, removed: idx.length, addresses: next });
  }
  const addressMatch = key.match(/^addresses\/(\d+)$/);
  if (addressMatch) {
    const index = Number(addressMatch[1]);
    if (index < 0 || index >= data.addresses.length) return fail("Not found", 404);
    const next = [...data.addresses];
    if (method === "PATCH") {
      const b = await body(req);
      const value = str(b.address);
      if (!validAddress(value)) return fail("Invalid address");
      if (next.includes(value) && next[index] !== value) return fail("Already exists");
      next[index] = value;
      saveSevo({ addresses: next });
      return json({ ok: true, addresses: next });
    }
    if (method === "DELETE") {
      next.splice(index, 1);
      saveSevo({ addresses: next });
      return json({ ok: true, addresses: next });
    }
  }

  if (key === "mtproxy" && method === "GET") {
    return json({ ...data.mtproxy, tgLink: tgLink() });
  }
  if (key === "mtproxy" && method === "POST") {
    const b = await body(req);
    const action = str(b.action);
    const m = { ...data.mtproxy };
    if (action === "regenerate") {
      const domainName = str(b.fakeDomain, m.fakeDomain) || "www.cloudflare.com";
      if (/\s/.test(domainName) || !domainName.includes(".") || domainName.length > 253) return fail("Invalid fake domain");
      m.fakeDomain = domainName;
      m.secret = "ee" + crypto.getRandomValues(new Uint8Array(16)).reduce((s, x) => s + x.toString(16).padStart(2, "0"), "") + Buffer.from(domainName, "utf8").toString("hex");
    } else if (action === "set-endpoint") {
      m.bindPort = num(b.bindPort, m.bindPort);
      m.publicHost = str(b.publicHost, m.publicHost);
      m.publicPort = num(b.publicPort, m.publicPort);
      if (m.bindPort < 1 || m.bindPort > 65535 || m.publicPort < 1 || m.publicPort > 65535) return fail("Invalid port");
    } else if (action === "toggle") {
      m.enabled = bool(b.enabled, m.enabled);
    } else if (action === "restart") {
      // mtg is an external binary; the panel only stores its desired state.
    } else {
      return fail("Unknown action");
    }
    const next = saveSevo({ mtproxy: m });
    return json({ ...next.mtproxy, tgLink: tgLink() });
  }

  if (key === "settings" && method === "GET") return json(data.settings);
  if (key === "settings" && method === "POST") {
    const b = await body(req);
    const next = { ...data.settings };
    for (const k of Object.keys(next) as (keyof typeof next)[]) {
      if (!(k in b)) continue;
      const v = b[k];
      const current = next[k];
      if (typeof current === "boolean") Object.assign(next, { [k]: bool(v) });
      else if (typeof current === "number") Object.assign(next, { [k]: num(v) });
      else if (k === "themeColor") Object.assign(next, { [k]: ["dark", "light", "blue"].includes(str(v)) ? str(v) : "dark" });
      else if (k === "defaultLang") Object.assign(next, { [k]: str(v) === "en" ? "en" : "fa" });
      else Object.assign(next, { [k]: str(v) });
    }
    next.keepAliveInterval = Math.max(60, next.keepAliveInterval);
    saveSevo({ settings: next });
    return json({ ok: true, settings: next });
  }

  if (key === "bot/test" && method === "POST") {
    const b = await body(req);
    const token = str(b.tgBotToken, data.settings.tgBotToken);
    const chat = str(b.tgChatId, data.settings.tgChatId);
    if (!token || !chat) return fail("Missing bot token or chat id");
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chat, text: "✅ ASiRi panel: test notification" }),
        signal: AbortSignal.timeout(8000),
      });
      const result = (await res.json()) as { ok?: boolean; description?: string };
      if (!res.ok || !result.ok) return fail(result.description || "Telegram error", 502);
      return json({ ok: true });
    } catch (e) {
      return fail((e as Error).message, 502);
    }
  }

  if (key === "backup" && method === "GET") {
    return json({ settings: data.settings, addresses: data.addresses, links: data.inbounds });
  }
  if (key === "backup" && method === "POST") {
    const b = await body(req);
    const raw = JSON.stringify(b);
    if (raw.length > 5_000_000) return fail("Backup too large", 413);
    const inbounds = Array.isArray(b.links) ? (b.links as Inbound[]).filter((i) => uuid(i?.uid)) : data.inbounds;
    const addresses = Array.isArray(b.addresses) ? (b.addresses as unknown[]).map((v) => str(v)).filter(validAddress) : data.addresses;
    const settings = b.settings && typeof b.settings === "object" ? { ...data.settings, ...(b.settings as object) } : data.settings;
    saveSevo({ inbounds, addresses, settings: settings as SevoData["settings"] });
    return json({ ok: true });
  }

  if (key === "sub" && method === "GET") {
    const uid = parts[1] || "";
    const content = subscription(uid);
    if (!content) return fail("Not found", 404);
    return new Response(content, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": "attachment; filename=sub.txt",
        "Subscription-Userinfo": `upload=0; download=0; total=53687091200000; expire=0`,
        "Cache-Control": "no-store",
      },
    });
  }

  return fail("Not found", 404);
}

export async function GET(req: Request, ctx: Ctx) {
  return handle(req, await ctx.params.then((p) => p.path), "GET");
}
export async function POST(req: Request, ctx: Ctx) {
  return handle(req, await ctx.params.then((p) => p.path), "POST");
}
export async function PATCH(req: Request, ctx: Ctx) {
  return handle(req, await ctx.params.then((p) => p.path), "PATCH");
}
export async function DELETE(req: Request, ctx: Ctx) {
  return handle(req, await ctx.params.then((p) => p.path), "DELETE");
}
