# WARP WireGuard on Vercel / Railway / Cloudflare Workers

Generate **Cloudflare WARP** configs as **WireGuard** or **AmneziaWG** and deploy them on **Vercel**, **Railway**, or **Cloudflare Workers**. The web panel has two complete language versions: **English** (default) and **Persian**. Use the `EN` / `FA` switch at the top of the page; switching replaces the entire page, it does not show two languages at once.

---

## Features

- Responsive web UI with a full `EN` / `FA` language switch.
- One unified `/amnezia` page with two sources: paste your own WireGuard config(s), or generate a fresh WARP account on the server.
- Two output modes: **AmneziaWG** and plain **WireGuard**.
- Endpoint sources: public random list, recommended IPv4/IPv6, and your own saved list (shared `localStorage` key `warp_my_endpoints`).
- Batch generation (up to 200 endpoints) with a single ZIP download.
- AmneziaWG: light/medium/heavy Junk presets, custom or random values, `I1–I5`, `S1–S4`, `H1–H4` and Amnezia 3.0/3.1 parameters.
- Range validation (`Jmin ≤ Jmax`, `S1+56 ≠ S2`, non-overlapping `H` ranges, `HeaderProtectionKey` length, timing ranges).
- Private keys and config text are never persisted in `localStorage`; only form settings are.
- X25519 keys via native WebCrypto (no external crypto library), `no-store` responses and a strict CSP.

---

## Project structure

```
app/[[...path]]/route.js   catch-all Next.js route (Edge Runtime) -> worker
app/layout.js              metadata
src/index.js               core logic: keys, WARP registration, API routes
src/ui.js                  WireGuard page HTML
src/amnezia.html           editable source of the AmneziaWG page
src/amnezia.js             generated from amnezia.html (do not edit by hand)
scripts/build-ui.mjs       regenerates src/amnezia.js
scripts/build-worker.mjs   bundles dist/worker.js for Cloudflare Workers
dist/worker.js             single-file Cloudflare Worker build
vercel.json                Vercel framework + region
railway.json               Railway Nixpacks build + start command
wrangler.toml              Cloudflare Worker config
.env.example               template for deployment CLI variables
```

Regenerate generated files after source edits: `npm run build:ui && npm run build:worker`.

---

## Deployment

### Vercel
Import the GitHub repository into Vercel (Next.js is detected automatically), or use the CLI:

```bash
npm install
npx vercel login
npm run deploy:vercel
```

Region is `iad1` in `vercel.json`; change it if WARP registration returns `403`/`429`.

### Railway
`railway.json` uses Nixpacks with `npm start`; Railway injects `PORT` automatically.

```bash
npm install -g @railway/cli
railway login
railway init             # once, links/creates the project
npm run deploy:railway
```

Or: Railway dashboard → **New Project → Deploy from GitHub repo** → select this repository.

### Cloudflare Workers
`dist/worker.js` is a single ES-module Worker; `wrangler.toml` points to it.

```bash
npm run build:worker
npx wrangler login
npm run deploy:worker
```

The Worker uses WebCrypto, `fetch`, `AbortSignal.timeout` and `cf.cacheTtl`. If your account requires it, add `compatibility_flags = ["nodejs_compat"]` to `wrangler.toml`.

> Vercel and Railway run `src/index.js` through Next.js; Cloudflare Workers run the prebuilt `dist/worker.js`. Keep them in sync with `npm run build:worker`.

### Environment variables
The app needs no environment variables to run. `.env.example` lists optional variables for the deployment CLIs (`VERCEL_TOKEN`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `RAILWAY_TOKEN`) and local `PORT`. Copy it to `.env` and never commit the real file.

---

## Local development

Node.js **>= 20.9.0** is required (Next.js 16). The repository pins `20.11.1` in `.nvmrc` and `engines.node`, so Railway/Nixpacks picks Node 20 instead of Node 18.

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # production build
```

---

## Usage

1. Open `/` for plain WireGuard, or `/amnezia` for the unified builder.
2. On `/amnezia`, choose **My WireGuard** (paste one or more configs; `Extract fields` reads J/I/S/H and 3.x values) or **WARP-generated WireGuard** (fresh keys, pick an endpoint source).
3. Adjust Junk parameters, enable advanced sections only if your server supports Amnezia 1.5/2.0/3.x, then build.
4. Copy the config or download `.conf` / `.zip`.

| Preset | Jc / Jmin / Jmax |
|--------|------------------|
| Light | 3 / 40 / 70 |
| Medium | 5 / 65 / 220 |
| Heavy | 10 / 80 / 1000 |
| Custom | Valid values, or **Randomize** (Jc 3–10, Jmin 40–80) |

> Jc is a **packet count**; Jmin/Jmax are **byte sizes** and must satisfy `Jmin ≤ Jmax` (not `Jmin ≤ Jc`). Cloudflare WARP is plain WireGuard, so S/H and 3.x parameters are ignored in WARP mode.

> Default MTU is **1380**. You can increase it up to **1420** if your network needs it.

### Custom endpoints
Paste scanner output (extra text such as ping is ignored, duplicates removed):

```
162.159.192.1:2408
188.114.97.5:864 ping 45ms
[2606:4700:d0::1]:2408
```

Save it, choose **My list**, and build. One config is generated per endpoint (`sevo-wg-1`, `sevo-wg-2`, ...) using a single WARP account to avoid rate limits. Maximum 200 endpoints per request. The list lives only in your browser.

---

## API routes

| Route | Method | Description |
|-------|--------|-------------|
| `/` | GET | WireGuard UI |
| `/amnezia` | GET | Unified AmneziaWG builder UI |
| `/v2ray` | GET | `wireguard://...` link |
| `/conf` | GET | WireGuard `.conf` file |
| `/raw` | GET | Compact JSON (keys, Reserved, IPv6) |
| `/full` | GET | Full Cloudflare JSON response |
| `/batch` | POST | `{"endpoints":["ip:port",...],"name":"sevo-wg"}` → one config per endpoint |
| `/help` | GET | Help text (English then Persian) |

Optional query params: `?endpoint=IP:PORT` and `?name=NAME` (1–32 chars: `A-Z a-z 0-9 _ -`).

---

## Troubleshooting

| Message | Cause / fix |
|---------|-------------|
| `Key generation failed` | WebCrypto X25519 unavailable in the runtime; remove `export const runtime = 'edge'` from the route to use Node.js. |
| `WARP registration failed: HTTP 403/429` | Upstream rate limit; wait or change the Vercel region. |
| `WARP registration failed: HTTP 404` | WARP API version changed; update `WARP_REG_URL`. |
| `TimeoutError` / `aborted` | Increase `UPSTREAM_TIMEOUT_MS`. |

Logs: Vercel dashboard → **Logs** / `npx vercel logs`; Railway dashboard logs; `wrangler tail` for Workers.

---

# نسخهٔ فارسی

ساخت کانفیگ **Cloudflare WARP** به‌صورت **WireGuard** یا **AmneziaWG** و دپلوی آن روی **Vercel**، **Railway** یا **Cloudflare Workers**. پنل وب دارای دو نسخهٔ کامل زبانی است: **انگلیسی** (پیش‌فرض) و **فارسی**. با دکمهٔ `EN` / `FA` بالای صفحه، کل صفحه جابه‌جا می‌شود؛ دو زبان هم‌زمان نمایش داده نمی‌شوند.

## امکانات

- رابط کاربری واکنش‌گرا با سوئیچ کامل `EN` / `FA`.
- صفحهٔ واحد `/amnezia` با دو منبع: چسباندن کانفیگ(های) وایرگارد خودتان، یا ساخت اکانت WARP تازه روی سرور.
- دو حالت خروجی: **AmneziaWG** و **WireGuard** ساده.
- منابع Endpoint: لیست عمومی تصادفی، IPv4/IPv6 پیشنهادی و لیست شخصی (localStorage مشترک با کلید `warp_my_endpoints`).
- ساخت دسته‌های تا ۲۰۰ Endpoint و دانلود یک فایل ZIP.
- پارامتر‌های AmneziaWG: پریست‌های Junk سبک/متوسط/سنگین، مقادیر دلخواه یا تصادفی، `I1–I5`، `S1–S4`، `H1–H4` و پارامتر‌های 3.0/3.1.
- اعتبارسنجی دامنه‌ها (`Jmin ≤ Jmax`، `S1+56 ≠ S2`، عدم هم‌پوشانی H، طول کلید و بازه‌های timing).
- کلید خصوصی و متن کانفیگ در localStorage ذخیره نمی‌شوند؛ فقط تنظیمات فرم نگه داشته می‌شود.
- ساخت کلید X25519 با WebCrypto بومی (بدون کتابخانهٔ خارجی)، پاسخ‌های `no-store` و CSP سختگیرانه.

## ساختار پروژه

```
app/[[...path]]/route.js   مسیر catch-all نکست (Edge Runtime) -> ورکر
app/layout.js              متادیتا
src/index.js               منطق اصلی: کلید‌ها، ثبت WARP، مسیر‌های API
src/ui.js                  HTML صفحهٔ WireGuard
src/amnezia.html           منبع قابل ویرایش صفحهٔ AmneziaWG
src/amnezia.js             خروجی ساخته‌شده (دستی ویرایش نشود)
scripts/build-ui.mjs       بازسازی src/amnezia.js
scripts/build-worker.mjs   ساخت dist/worker.js
dist/worker.js             باینری تکفایلی Cloudflare Worker
vercel.json                تنظیمات Vercel
railway.json               تنظیمات Railway
wrangler.toml              تنظیمات Cloudflare Worker
.env.example               الگوی متغیر‌های محیطی
```

پس از ویرایش منابع: `npm run build:ui && npm run build:worker`.

## دپلوی

### Vercel
مخزن گیت‌هاب را در Vercel ایمپورت کنید (Next.js خودکار شناسایی می‌شود) یا:

```bash
npm install
npx vercel login
npm run deploy:vercel
```

ریجن در `vercel.json` برابر `iad1` است؛ در صورت خطای `403`/`429` آن را تغییر دهید.

### Railway
فایل `railway.json` از Nixpacks و `npm start` استفاده می‌کند؛ Railway به‌طور خودکار `PORT` را تزریق می‌کند.

```bash
npm install -g @railway/cli
railway login
railway init
npm run deploy:railway
```

یا از داشبورد Railway: **New Project → Deploy from GitHub repo** و مخزن را انتخاب کنید.

### Cloudflare Workers
فایل `dist/worker.js` یک Worker تکفایلی ES module است و `wrangler.toml` به آن اشاره می‌کند.

```bash
npm run build:worker
npx wrangler login
npm run deploy:worker
```

در صورت نیاز `compatibility_flags = ["nodejs_compat"]` را به `wrangler.toml` اضافه کنید.

> Vercel و Railway کد `src/index.js` را از طریق Next.js اجرا میکنند؛ Workers از `dist/worker.js` استفاده می‌کند. آن‌ها را با `npm run build:worker` همگام نگه دارید.

### متغیر‌های محیطی
برای اجرای برنامه نیازی به متغیر محیطی نیست. فایل `.env.example` متغیر‌های اختیاری CLI‌ها (`VERCEL_TOKEN`، `CLOUDFLARE_API_TOKEN`، `CLOUDFLARE_ACCOUNT_ID`، `RAILWAY_TOKEN`) و `PORT` محلی را فهرست می‌کند. آن را کپی کرده و هرگز فایل `.env` واقعی را کامیت نکنید.

## اجرای محلی

Node.js **>= 20.9.0** لازم است (Next.js 16). مخزن نسخهٔ `20.11.1` را در `.nvmrc` و `engines.node` قفل کرده تا Railway/Nixpacks از Node 20 استفاده کند نه Node 18.

```bash
npm install
npm run dev
npm run build
```

## طرز استفاده

1. مسیر `/` برای WireGuard ساده و `/amnezia` برای صفحهٔ واحد سازنده است.
2. در `/amnezia` یکی از دو منبع را انتخاب کنید: «وایرگارد من» (چسباندن کانفیگ‌ها و استخراج پارامتر‌ها) یا «وایرگارد ساخته‌شده با WARP» (کلید تازه و منبع Endpoint).
3. پارامتر‌های Junk را تنظیم کرده، در صورت پشتیبانی سرور بخش‌های پیشرفته را فعال و کانفیگ را بسازید.
4. خروجی را کپی یا به‌صورت `.conf` / `.zip` دانلود کنید.

| حالت | Jc / Jmin / Jmax |
|------|------------------|
| سبک | 3 / 40 / 70 |
| متوسط | 5 / 65 / 220 |
| سنگین | 10 / 80 / 1000 |
| دلخواه | مقادیر معتبر یا **مقادیر تصادفی** (Jc 3–10، Jmin 40–80) |

> Jc تعداد پکت است؛ Jmin/Jmax اندازه‌هایی به بایت‌اند و باید `Jmin ≤ Jmax` باشند (نه `Jmin ≤ Jc`). سرور WARP معمولی است، بنابراین S/H و 3.x در حالت WARP نادیده گرفته می‌شوند.

> MTU پیش‌فرض **۱۳۸۰** است و در صورت نیاز تا **۱۴۲۰** قابل افزایش است.

### Endpoint‌های شخصی
خروجی اسکنر را بچسبانید (متن اضافی مانند پینگ نادیده گرفته می‌شود و تکراری‌ها حذف می‌شوند):

```
162.159.192.1:2408
188.114.97.5:864 ping 45ms
[2606:4700:d0::1]:2408
```

ذخیره کنید، منبع «لیست من» را انتخاب و بسازید. برای هر Endpoint یک کانفیگ ساخته می‌شود (`sevo-wg-1`، `sevo-wg-2`، ...) با یک اکانت WARP واحد. حداکثر ۲۰۰ Endpoint در هر درخواست. لیست فقط در مرورگر شماست.

## مسیر‌های API

| مسیر | متد | توضیح |
|------|-----|-------|
| `/` | GET | رابط WireGuard |
| `/amnezia` | GET | صفحهٔ سازندهٔ AmneziaWG |
| `/v2ray` | GET | لینک `wireguard://...` |
| `/conf` | GET | فایل `.conf` |
| `/raw` | GET | JSON خلاصه |
| `/full` | GET | پاسخ کامل کلودفلیر |
| `/batch` | POST | `{"endpoints":["ip:port",...],"name":"sevo-wg"}` |
| `/help` | GET | راهنما (انگلیسی سپس فارسی) |

پارامتر‌های اختیاری: `?endpoint=IP:PORT` و `?name=NAME`.

## عیب‌یابی

| پیام | علت / راه‌حل |
|------|-------------|
| `Key generation failed` | WebCrypto X25519 در محیط اجرا موجود نیست؛ خط `export const runtime = 'edge'` را حذف کنید. |
| `WARP registration failed: HTTP 403/429` | محدودیت کلودفلیر؛ صبر کنید یا ریجن Vercel را عوض کنید. |
| `WARP registration failed: HTTP 404` | نسخهٔ API تغییر کرده؛ `WARP_REG_URL` را آپدیت کنید. |
| `TimeoutError` | `UPSTREAM_TIMEOUT_MS` را افزایش دهید. |

لاگ‌ها: داشبورد Vercel / Railway، یا `wrangler tail` برای Workers.
