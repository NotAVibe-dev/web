#!/usr/bin/env node
// Pre-merge checks for frontend/. Local only, so it costs no Actions minutes.
//
//   npm run check          (Node 22; `fnm exec --using=22 npm run check`)
//
// Serves frontend/ from an in-process HTTP server on a random 127.0.0.1 port for the
// length of the run, then checks home, privacy and brand:
//   1. links  every local href/src resolves to a file, and every #anchor to an id
//   2. nu     the W3C Nu HTML checker (vnu.jar: local Java 17+, else Docker, else the public checker)
//   3. csp    each page loads with the site CSP enforced, in both themes, with consent
//             accepted and the waitlist field focused, and no securitypolicyviolation fires
//   4. hosts  every third-party request goes to an allowed host, and no font is off-site
//   5. axe    WCAG 2 A/AA, both themes, zero violations
// Exits 1 if any check fails.
//
// The CSP is read from infra's Worker (app-proxy/src/index.mjs, SITE_CSP), which is what
// notavibe.dev actually sends. Set INFRA_DIR if the infra checkout is not at ../infra.
// upgrade-insecure-requests is dropped locally because the test server is plain http.
//
// Uses the installed Google Chrome (CHECK_CHANNEL=chrome). Set CHECK_CHANNEL=chromium
// after `npx playwright-core install chromium` on a machine without Chrome.
// PostHog's ingestion host is stubbed, so a run never sends analytics events; its script
// host and Turnstile load for real (the page uses Turnstile's test key on 127.0.0.1).

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FRONT = path.join(ROOT, "frontend");
const PAGES = { "/": "index.html", "/privacy/": "privacy/index.html", "/brand/": "brand/index.html" };
const INFRA_DIR = process.env.INFRA_DIR || path.resolve(ROOT, "../infra");
const CSP_SOURCE = path.join(INFRA_DIR, "app-proxy/src/index.mjs");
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
  const m = src.match(/const SITE_CSP = \[([\s\S]*?)\]\.join\("; "\);/);
  if (!m) throw new Error(`SITE_CSP not found in ${CSP_SOURCE}`);
  return [...m[1].matchAll(/"([^"]+)"/g)].map((d) => d[1])
    .filter((d) => d !== "upgrade-insecure-requests").join("; ");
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

const csp = siteCsp();
log(`csp    from ${path.relative(ROOT, CSP_SOURCE)}`);
checkLinks();
await checkNu();
server = await serve(csp);
try {
  await checkPages(`http://127.0.0.1:${server.address().port}`);
} finally {
  await teardown();
}

if (failures.length) {
  console.log(`\nFAILED (${failures.length}):`);
  for (const f of failures) console.log("  " + f);
  process.exit(1);
}
console.log("\nAll checks passed.");
