#!/usr/bin/env node
// Pre-merge checks for frontend/. Local only, so it costs no Actions minutes.
//
//   npm run check          (Node 22; `fnm exec --using=22 npm run check`)
//
// Serves frontend/ from an in-process HTTP server on a random 127.0.0.1 port for the
// length of the run, then checks home, privacy and brand:
//   1. links  every local href/src resolves to a file, and every #anchor to an id
//   2. nu     the W3C Nu HTML checker (vnu.jar: local Java 17+, else Docker, else the public checker)
//   3. csp    each page loads with the site CSP enforced, in both themes, with the
//             waitlist field focused, and no securitypolicyviolation fires
//   4. hosts  every third-party request goes to an allowed host, and no font is off-site
//   5. axe    WCAG 2 A/AA, both themes, zero violations
//   6. consent the banner and PostHog under the real https://notavibe.dev origin (consent.js
//             switches itself off on 127.0.0.1), files served from frontend/ by Playwright,
//             site CSP enforced: banner timing, what is stored before and after each choice,
//             no request to PostHog before a choice, one counted visit after it, no banner
//             flash for a decided visitor, the #consent and footer reopen paths, prototype.html,
//             and the same with PostHog's script host blocked
//   7. withdraw  after "Cookie choices" nothing goes to PostHog and no id stays, in any tab (bin/withdraw.mjs)
// Exits 1 if any check fails.
//
// The CSP is read from the site container's nginx config (site/nginx/default.conf.template, the
// $site_csp map), which is what notavibe.dev actually sends.
// upgrade-insecure-requests is dropped locally because the test server is plain http.
//
// Uses the installed Google Chrome (CHECK_CHANNEL=chrome). Set CHECK_CHANNEL=chromium
// after `npx playwright-core install chromium` on a machine without Chrome.
// PostHog's ingestion host is stubbed, so a run never sends analytics events; its script
// host and Turnstile load for real (the page uses Turnstile's test key on 127.0.0.1).

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { checkWithdraw } from "./withdraw.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FRONT = path.join(ROOT, "frontend");
const PAGES = { "/": "index.html", "/privacy/": "privacy/index.html", "/brand/": "brand/index.html", "/docs/": "docs/index.html", "/support/": "support/index.html" };
const CSP_SOURCE = path.join(ROOT, "site/nginx/default.conf.template");
// Docker Hub's official image via its ECR Public mirror; only used when the local java is older than 17.
const NU_JAVA_IMAGE = "public.ecr.aws/docker/library/eclipse-temurin:17-jre";
const NU_PUBLIC = "https://validator.w3.org/nu/?out=json";

// Third-party hosts a page may contact. Anything else fails the hosts check.
const ALLOWED_HOSTS = [
  "challenges.cloudflare.com",      // Turnstile, and its *.challenges.cloudflare.com calls
  "eu-assets.i.posthog.com",        // PostHog scripts
  "eu.i.posthog.com",               // PostHog ingestion (stubbed during the run)
];
// Served by the app, not by frontend/, so the link check cannot see them on disk.
const APP_PATHS = [/^\/methodology$/, /^\/mcp$/, /^\/stats\.json$/, /^\/request$/, /^\/sitemaps\//];
// Anchors handled by script rather than by an element id.
const SCRIPT_ANCHORS = new Set(["consent"]);

const failures = [];
const fail = (check, msg) => failures.push(`[${check}] ${msg}`);
const log = (msg) => console.log(msg);

function siteCsp() {
  const src = fs.readFileSync(CSP_SOURCE, "utf8");
  const m = src.match(/map "\$site_is_html:\$site_path" \$site_csp \{[\s\S]*?"~\^1:" "([^"]+)";/);
  if (!m) throw new Error(`the $site_csp map was not found in ${CSP_SOURCE}`);
  return m[1].split("; ").filter((d) => d !== "upgrade-insecure-requests").join("; ");
}

// ── 1. links ───────────────────────────────────────────────────────────────
function checkLinks() {
  const html = fs.readdirSync(FRONT, { recursive: true }).filter((p) => p.endsWith(".html"));
  const ids = {};
  for (const p of html) {
    const s = fs.readFileSync(path.join(FRONT, p), "utf8");
    ids[p] = new Set([...s.matchAll(/\b(?:id|name)=["']([^"']+)/g)].map((m) => m[1]));
  }
  let n = 0;
  for (const p of html) {
    const s = fs.readFileSync(path.join(FRONT, p), "utf8");
    for (const [, raw] of s.matchAll(/\b(?:href|src)=["']([^"']+)["']/g)) {
      const u = raw.replace(/&amp;/g, "&");
      if (/^(https?:|mailto:|tel:|data:|javascript:|\/\/)/.test(u) || u.includes("${")) continue;
      n++;
      const [pathPart, frag] = u.split("#");
      const clean = pathPart.split("?")[0];
      let target = p;
      if (clean) {
        if (APP_PATHS.some((re) => re.test(clean))) continue;
        const base = clean.startsWith("/") ? "" : path.dirname(p);
        target = path.normalize(path.join(base, clean.replace(/^\//, "")));
        const abs = path.join(FRONT, target);
        if (clean.endsWith("/") || (fs.existsSync(abs) && fs.statSync(abs).isDirectory())) target = path.join(target, "index.html");
        if (!fs.existsSync(path.join(FRONT, target))) { fail("links", `${p}: ${u} → no such file`); continue; }
      }
      if (frag && target.endsWith(".html") && !ids[target]?.has(frag) && !(target === p && SCRIPT_ANCHORS.has(frag))) {
        fail("links", `${p}: ${u} → no element with id "${frag}"`);
      }
    }
  }
  log(`links  ${n} local refs across ${html.length} pages`);
}

// ── 2. nu ──────────────────────────────────────────────────────────────────
// vnu.jar needs Java 17+. In order: the local java if it is 17 or newer; the same jar in a
// Java 17 container (pull capped at 2 minutes); the public checker, which only ever sees
// these public pages. Skips with a warning only if the public checker is unreachable too.
async function checkNu() {
  const jar = path.join(ROOT, "node_modules/vnu-jar/build/dist/vnu.jar");
  const files = Object.values(PAGES).map((f) => path.join(FRONT, f));
  const vnuArgs = ["--format", "json", "--exit-zero-always"];
  const report = (run) => (!run.error && run.stderr?.trim().startsWith("{") ? JSON.parse(run.stderr) : null);
  let messages = null, via = "";

  const major = Number((/version "(\d+)/.exec(spawnSync("java", ["-version"], { encoding: "utf8" }).stderr || "") || [])[1] || 0);
  if (major >= 17) {
    const r = report(spawnSync("java", ["-jar", jar, ...vnuArgs, ...files], { encoding: "utf8" }));
    if (r) { messages = r.messages; via = "local java"; }
  }
  if (!messages && spawnSync("docker", ["info"], { stdio: "ignore", timeout: 15000 }).status === 0) {
    const have = spawnSync("docker", ["image", "inspect", NU_JAVA_IMAGE], { stdio: "ignore" }).status === 0
      || spawnSync("docker", ["pull", "-q", NU_JAVA_IMAGE], { stdio: "ignore", timeout: 120000 }).status === 0;
    if (have) {
      const r = report(spawnSync("docker", ["run", "--rm", "-v", `${ROOT}:/w:ro`, NU_JAVA_IMAGE, "java", "-jar",
        "/w/node_modules/vnu-jar/build/dist/vnu.jar", ...vnuArgs, ...files.map((f) => "/w/" + path.relative(ROOT, f))], { encoding: "utf8" }));
      if (r) { messages = r.messages.map((m) => ({ ...m, url: m.url.replace(/^file:\/w\//, "file:" + ROOT + "/") })); via = "docker"; }
    }
  }
  if (!messages) {
    messages = [];
    for (const f of files) {
      try {
        const res = await fetch(NU_PUBLIC, { method: "POST", headers: { "content-type": "text/html; charset=utf-8", "user-agent": "notavibe-web-check/1 (+https://notavibe.dev)" },
          body: fs.readFileSync(f), signal: AbortSignal.timeout(30000) });
        const r = await res.json();
        messages.push(...r.messages.map((m) => ({ ...m, url: "file:" + f })));
      } catch (e) {
        log(`nu     WARNING: SKIPPED, no Java 17, no Docker image and the public checker is unreachable (${e.message}). Run it before merging.`);
        return;
      }
    }
    via = "public checker";
  }
  let errors = 0;
  for (const m of messages) {
    const where = `${path.relative(FRONT, m.url.replace(/^file:/, ""))}:${m.lastLine}`;
    if (m.type === "error") { errors++; fail("nu", `${where} ${m.message}`); }
    else if (m.subType === "warning") log(`nu     warning ${where} ${m.message}`);
  }
  log(`nu     ${files.length} pages via ${via}, ${errors} errors`);
}

// ── server ─────────────────────────────────────────────────────────────────
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain" };

function serve(csp) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    if (url.pathname === "/stats.json") { // served by the app in production
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ schema_version: "1", projects: 24000, searchable: 12000 }));
    }
    let file = path.join(FRONT, decodeURIComponent(url.pathname));
    if (!file.startsWith(FRONT)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    const type = TYPES[path.extname(file)] || "application/octet-stream";
    const headers = { "content-type": type, "x-content-type-options": "nosniff" };
    if (type.startsWith("text/html")) headers["content-security-policy"] = csp;
    res.writeHead(200, headers);
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

// ── 3–5. browser checks ────────────────────────────────────────────────────
// The browser and server are module-level so every exit path can close them: the finally
// blocks below on success or a failed check, and teardown() on an error, Ctrl-C or SIGTERM.
let browser = null, server = null;
async function teardown() {
  const b = browser; browser = null;
  if (b) await b.close().catch(() => {});
  if (server) { server.close(); server = null; }
}
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(sig, () => { teardown().finally(() => process.exit(130)); });
}

async function checkPages(origin) {
  const axeSource = fs.readFileSync(path.join(ROOT, "node_modules/axe-core/axe.min.js"), "utf8");
  browser = await chromium.launch({ channel: process.env.CHECK_CHANNEL || "chrome", handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false });
  try {
    for (const theme of ["dark", "light"]) for (const [route] of Object.entries(PAGES)) {
      const label = `${route} ${theme}`;
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      try {
        await context.addInitScript((t) => {
          try { localStorage.setItem("nv-theme", t); } catch (e) {}
          window.__cspViolations = [];
          document.addEventListener("securitypolicyviolation", (e) =>
            window.__cspViolations.push(`${e.effectiveDirective} blocked ${e.blockedURI || "(inline)"} at ${e.sourceFile || "?"}:${e.lineNumber}`));
        }, theme);
        // Never send analytics from a check run.
        await context.route("https://eu.i.posthog.com/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
        const offsite = new Set();
        context.on("request", (r) => {
          const u = new URL(r.url());
          if (u.protocol === "data:" || u.protocol === "blob:" || u.origin === origin) return;
          const ok = ALLOWED_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith("." + h));
          if (!ok) offsite.add(`${r.resourceType()} ${u.hostname}`);
          if (r.resourceType() === "font") offsite.add(`font ${u.hostname} (fonts must be self-hosted)`);
        });
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", (e) => errors.push(String(e)));
        await page.goto(origin + route, { waitUntil: "load" });
        await page.waitForTimeout(1500); // let the fade-up animations finish before axe measures contrast
        if (route === "/") {
          const accept = page.getByRole("button", { name: "Accept" });
          if (await accept.count()) await accept.first().click();
          const email = page.locator('input[type="email"]');
          await email.scrollIntoViewIfNeeded();
          await email.click();
          await page.waitForTimeout(4000); // Turnstile and PostHog load
        }
        for (const v of await page.evaluate(() => window.__cspViolations)) fail("csp", `${label}: ${v}`);
        for (const h of offsite) fail("hosts", `${label}: request to ${h}`);
        for (const e of errors) fail("csp", `${label}: page error ${e}`);
        // evaluate() runs through DevTools, so the enforced CSP does not block axe itself.
        await page.evaluate(axeSource);
        const axe = await page.evaluate(() => window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa"] })
          .then((r) => r.violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`)));
        for (const v of axe) fail("axe", `${label}: ${v}`);
        log(`page   ${label}: csp ok=${!failures.some((f) => f.includes(label) && f.startsWith("[csp]"))}, axe violations ${axe.length}`);
      } finally {
        await context.close().catch(() => {});
      }
    }
  } finally {
    await teardown();
  }
}

// ── 6. consent ─────────────────────────────────────────────────────────────
const TOKEN_KEY = (fs.readFileSync(path.join(FRONT, "scripts/consent.js"), "utf8").match(/var TOKEN = "(phc_[^"]+)"/) || [])[1];
async function checkConsent(csp) {
  const DECISION = "__ph_opt_in_out_" + TOKEN_KEY;
  const PH_COOKIE = "ph_" + TOKEN_KEY + "_posthog";
  browser = await chromium.launch({ channel: process.env.CHECK_CHANNEL || "chrome", handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false });
  // The names of the events in a request to PostHog's ingestion host.
  const events = (req) => {
    const buf = req.postDataBuffer() || Buffer.alloc(0);
    let s = buf.toString();
    try { s = zlib.gunzipSync(buf).toString(); } catch {}
    const m = s.match(/^data=([^&]+)/);
    if (m) s = Buffer.from(decodeURIComponent(m[1]), "base64").toString();
    return [...s.matchAll(/"event":"([^"]+)"/g)].map((x) => x[1]).join(",");
  };
  // assets: "slow" delays array.js by 3 s (a slow phone), "open" does not, "blocked" aborts eu-assets entirely.
  async function visit({ assets = "slow", storage = null, cookie = null, hash = "", file = "" } = {}) {
    // PostHog counts no automated browser, so this one says it is an ordinary Chrome. Nothing is
    // sent either way: the ingestion host is stubbed below.
    const ctx = await browser.newContext({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36" });
    await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false }));
    if (cookie) await ctx.addCookies([{ name: cookie[0], value: cookie[1], domain: "notavibe.dev", path: "/" }]);
    await ctx.addInitScript(([pre]) => {
      if (pre && !sessionStorage.getItem("__seeded")) { for (const [k, v] of Object.entries(pre)) localStorage.setItem(k, v); sessionStorage.setItem("__seeded", "1"); }
      window.__v = []; window.__bannerAt = null;
      document.addEventListener("securitypolicyviolation", (e) => window.__v.push(`${e.effectiveDirective} ${e.blockedURI || "(inline)"}`));
      new MutationObserver(() => { if (window.__bannerAt === null && document.getElementById("nv-consent")) window.__bannerAt = Math.round(performance.now()); })
        .observe(document, { childList: true, subtree: true });
    }, [storage]);
    await ctx.route("https://eu.i.posthog.com/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
    await ctx.route("https://eu-assets.i.posthog.com/**", async (r) => {
      if (assets === "blocked") return r.abort();
      if (assets === "slow") await new Promise((res) => setTimeout(res, 3000));
      return r.continue();
    });
    await ctx.route("https://notavibe.dev/**", (r) => {
      const u = new URL(r.request().url()); let p = u.pathname; if (p.endsWith("/")) p += "index.html";
      const f = path.join(FRONT, decodeURIComponent(p));
      if (!f.startsWith(FRONT) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return r.fulfill({ status: 404, body: "" });
      const type = TYPES[path.extname(f)] || "application/octet-stream";
      return r.fulfill({ status: 200, body: fs.readFileSync(f), headers: { "content-type": type, ...(type.startsWith("text/html") && p !== "/prototype.html" ? { "content-security-policy": csp } : {}) } });
    });
    const ph = []; // every request to PostHog: "host path events"
    ctx.on("request", (r) => {
      const u = new URL(r.url());
      if (/(^|\.)posthog\.com$/.test(u.hostname)) ph.push(`${u.hostname}${u.pathname} ${r.method() === "POST" ? events(r) : ""}`.trim());
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(`${e.message} ${(String(e.stack).match(/scripts\/[\w-]+\.js/) || [""])[0]}`));
    await page.goto("https://notavibe.dev/" + file + hash, { waitUntil: "load" });
    return { ctx, page, ph, errors };
  }
  const state = async (ctx, page) => ({
    decision: await page.evaluate((k) => localStorage.getItem(k), DECISION),
    lsKeys: await page.evaluate(() => Object.keys(localStorage)),
    cookies: (await ctx.cookies()).map((c) => c.name),
    banner: await page.locator("#nv-consent").count(),
    bannerAt: await page.evaluate(() => window.__bannerAt),
    violations: await page.evaluate(() => window.__v),
  });
  const expect = (ok, msg) => { if (!ok) fail("consent", msg); };
  const wait = (page, ms) => page.waitForTimeout(ms);
  // One scenario failing (a missing banner times the click out) is recorded and the rest still run.
  const scenario = async (name, fn) => { try { await fn(); } catch (e) { fail("consent", `${name}: ${String(e.message).split("\n")[0]}`); } };

  try {
    for (const assets of ["slow", "blocked"]) {
      const tag = `(PostHog ${assets})`;
      // A first visit: banner before array.js, nothing stored before a click.
      for (const choice of ["Accept", "Decline"]) await scenario(`${tag} ${choice}`, async () => {
        const { ctx, page } = await visit({ assets });
        try {
        await wait(page, 600);
        let st = await state(ctx, page);
        expect(st.banner === 1 && st.bannerAt !== null && st.bannerAt < 1500, `${tag} first visit: banner not shown within 1.5 s (at ${st.bannerAt} ms)`);
        expect(st.lsKeys.length === 0 && st.cookies.length === 0, `${tag} first visit: storage before any click: ${[...st.lsKeys, ...st.cookies].join(", ")}`);
        await page.getByRole("button", { name: choice }).click({ timeout: 5000 });
        await wait(page, assets === "slow" ? 8000 : 500); // array.js is asked for at the click
        st = await state(ctx, page);
        expect(st.decision === (choice === "Accept" ? "1" : "0"), `${tag} ${choice}: decision key is ${st.decision}`);
        if (choice === "Decline") {
          // The privacy policy says a decline stores only the marker that remembers it. Keep the
          // copy and the code from drifting apart: PostHog's opt-out keys and nothing else.
          const allowed = [DECISION, DECISION + "_out_at"];
          const extra = st.lsKeys.filter((k) => !allowed.includes(k));
          expect(extra.length === 0 && st.cookies.length === 0, `${tag} Decline stored more than the opt-out marker: ${[...extra, ...st.cookies].join(", ")}`);
        }
        if (choice === "Accept" && assets === "slow") expect(st.cookies.includes(PH_COOKIE), `${tag} Accept: PostHog cookie not set after the click`);
        // Coming back: no banner at any point, even before array.js answers.
        await page.reload({ waitUntil: "load" });
        await wait(page, assets === "slow" ? 4000 : 1500);
        st = await state(ctx, page);
        expect(st.bannerAt === null, `${tag} ${choice} then reload: banner flashed at ${st.bannerAt} ms`);
        // Reopening from the footer link brings the choice back.
        await page.locator('.footer-legal a[href="#consent"]').click();
        await wait(page, 300);
        // The policy says reopening resets the choice and removes the analytics cookie.
        const after = await state(ctx, page);
        const left = [...after.lsKeys.filter((k) => k.startsWith(DECISION) || k === PH_COOKIE), ...after.cookies.filter((c) => c === PH_COOKIE || c.startsWith(DECISION))];
        expect(left.length === 0, `${tag} ${choice}: "Cookie choices" left ${left.join(", ")}`);
        expect((await page.locator("#nv-consent").count()) === 1, `${tag} ${choice}: footer "Cookie choices" did not reopen the banner`);
        for (const v of st.violations) fail("consent", `${tag} CSP violation: ${v}`);
        } finally { await ctx.close(); }
      });
      // Landing on /#consent with a decision already stored still shows the choice.
      await scenario(`${tag} /#consent`, async () => {
        const { ctx, page } = await visit({ assets, storage: { [DECISION]: "1" }, hash: "#consent" });
        try {
          await wait(page, assets === "slow" ? 4000 : 800);
          expect((await page.locator("#nv-consent").count()) === 1, `${tag} /#consent with a stored decision: no banner`);
        } finally { await ctx.close(); }
      });
      // A decision kept in a cookie rather than localStorage also counts.
      await scenario(`${tag} cookie decision`, async () => {
        const { ctx, page } = await visit({ assets, cookie: [DECISION, "0"] });
        try {
          await wait(page, assets === "slow" ? 4000 : 1500);
          const st = await state(ctx, page);
          expect(st.bannerAt === null, `${tag} decision in a cookie: banner flashed at ${st.bannerAt} ms`);
        } finally { await ctx.close(); }
      });
    }
    // The policy says nothing is sent until the visitor has chosen: PostHog's script loads only then.
    const pageviews = (ph) => ph.filter((r) => r.includes("$pageview")).length;
    const button = (page, name) => page.locator("#nv-consent button", { hasText: name });
    await scenario("no choice", async () => {
      const { ctx, page, ph, errors } = await visit({ assets: "open" });
      try {
        // Everything events.js listens to, while PostHog's script is missing.
        await page.locator(".install-tab").last().click();
        await page.locator(".copy-btn:visible").first().click();
        await page.locator("#theme-btn").click();
        await page.evaluate(() => {
          document.querySelector(".hero-cta-row .btn").addEventListener("click", (e) => e.preventDefault());
          document.querySelector(".hero-cta-row .btn").click();
          document.getElementById("signup-form").dispatchEvent(new CustomEvent("nv:waitlist-joined"));
        });
        for (let i = 0; i < 10; i++) { await page.mouse.wheel(0, 900); await wait(page, 200); }
        await wait(page, 15000);
        expect(ph.length === 0, `no choice: ${ph.length} requests to PostHog: ${ph.join(", ")}`);
        expect(errors.length === 0, `no choice: page errors: ${errors.join(", ")}`);
      } finally { await ctx.close(); }
    });
    for (const file of ["", "prototype.html"]) for (const choice of ["Accept", "Decline"]) await scenario(`/${file} ${choice}`, async () => {
      const { ctx, page, ph, errors } = await visit({ assets: "open", file });
      const tag = `/${file} ${choice}`;
      try {
        await wait(page, 3000);
        expect(ph.length === 0, `${tag}: requests to PostHog before the choice: ${ph.join(", ")}`);
        await button(page, choice).dispatchEvent("click"); // prototype.html's password card lies over the banner
        await wait(page, 5000);
        expect(pageviews(ph) === 1, `${tag}: the visit was counted ${pageviews(ph)} times after the choice`);
        expect((await page.locator("#nv-consent").count()) === 0, `${tag}: the banner came back`);
        // Coming back: PostHog loads without a new choice.
        ph.length = 0;
        await page.reload({ waitUntil: "load" });
        await wait(page, 4000);
        expect(pageviews(ph) === 1, `${tag} then reload: the visit was counted ${pageviews(ph)} times`);
        expect((await page.evaluate(() => window.__bannerAt)) === null, `${tag} then reload: a banner`);
        const ours = errors.filter((e) => !file || /consent\.js|prototype-events\.js|posthog/i.test(e)); // prototype.html has React errors of its own here
        expect(ours.length === 0, `${tag}: page errors: ${ours.join(", ")}`);
        if (file) return;
        // "Cookie choices" on a page where PostHog runs: silence.
        await page.locator('.footer-legal a[href="#consent"]').click();
        await wait(page, 4000);
        ph.length = 0;
        await page.locator("#theme-btn").click();
        await wait(page, 4000);
        expect(ph.length === 0, `${tag}, "Cookie choices": requests to PostHog afterwards: ${ph.join(", ")}`);
        await page.reload({ waitUntil: "load" });
        await wait(page, 4000);
        expect(ph.length === 0, `${tag}, "Cookie choices", reload: requests to PostHog without a choice: ${ph.join(", ")}`);
        expect((await page.locator("#nv-consent").count()) === 1, `${tag}, "Cookie choices", reload: no banner`);
      } finally { await ctx.close(); }
    });
    // Withdrawing takes effect at once: nothing may leave the browser after the click on "Cookie choices".
    for (const [when, assets, before] of [["with PostHog running", "open", 3000], ["before PostHog's script arrives", "slow", 500]]) await scenario(`withdraw ${when}`, async () => {
      const { ctx, page, ph, errors } = await visit({ assets });
      const tag = `withdraw ${when}`;
      try {
        await button(page, "Accept").click();
        await wait(page, before);
        const early = ph.length;
        expect(early > 0, `${tag}: Accept loaded nothing`);
        // Three clicks in one go, as fast as a page can do them. The requests of the first two may still go out.
        await page.evaluate(() => { document.querySelector(".copy-btn").click(); document.getElementById("theme-btn").click(); });
        await wait(page, 50);
        const sent = ph.length;
        await page.locator('.footer-legal a[href="#consent"]').evaluate((a) => a.click());
        await wait(page, 10000);
        expect(ph.length === sent, `${tag}: requests to PostHog after the click: ${ph.slice(sent).join(", ")}`);
        // Clicks without a choice are not kept for later either.
        await page.locator("#theme-btn").click();
        ph.length = 0;
        await button(page, "Decline").click();
        await wait(page, 7000);
        expect(!ph.some((r) => /theme_toggled|install_command_copied/.test(r)), `${tag}, then Decline: sent events from before the choice: ${ph.join(", ")}`);
        if (assets === "slow") expect(pageviews(ph) === 1, `${tag}, then Decline: the visit was counted ${pageviews(ph)} times`);
        expect(errors.length === 0, `${tag}: page errors: ${errors.join(", ")}`);
      } finally { await ctx.close(); }
    });
    // Opening /#consent directly, as the policy tells visitors to: the old choice and its cookie go, nothing loads.
    await scenario("/#consent after Accept", async () => {
      const PH = JSON.stringify({ distinct_id: "x" });
      const { ctx, page, ph } = await visit({ assets: "open", hash: "#consent", storage: { [DECISION]: "1", [PH_COOKIE]: PH }, cookie: [PH_COOKIE, encodeURIComponent(PH)] });
      try {
        await wait(page, 4000);
        const st = await state(ctx, page);
        const left = [...st.lsKeys, ...st.cookies].filter((k) => k.includes(TOKEN_KEY));
        expect(st.banner === 1, "/#consent after Accept: no banner");
        expect(left.length === 0, `/#consent after Accept: left ${left.join(", ")}`);
        expect(ph.length === 0, `/#consent after Accept: requests to PostHog: ${ph.join(", ")}`);
      } finally { await ctx.close(); }
    });
    log(`consent banner timing, storage before/after each choice, no-flash, reopen paths, PostHog slow and blocked`);
  } finally {
    await teardown();
  }
}

const csp = siteCsp();
log(`csp    from ${path.relative(ROOT, CSP_SOURCE)}`);
checkLinks();
await checkNu();
server = await serve(csp);
try {
  await checkPages(`http://127.0.0.1:${server.address().port}`);
  if (TOKEN_KEY) await checkConsent(csp); else fail("consent", "no PostHog token found in scripts/consent.js");
  if (TOKEN_KEY) await checkWithdraw({ csp, fail, log });
} finally {
  await teardown();
}

if (failures.length) {
  console.log(`\nFAILED (${failures.length}):`);
  for (const f of failures) console.log("  " + f);
  process.exit(1);
}
console.log("\nAll checks passed.");
