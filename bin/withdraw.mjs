// Withdrawing the cookie choice, in the installed Chrome: after "Cookie choices" nothing may go to a
// posthog.com host any more, and nothing with an id may stay on the device, in any tab, after Back
// and after a reload.
//
//   node bin/withdraw.mjs [frontend directory] [part of a test's name]
//
// npm run check runs it too. Alone it takes two to three minutes.
//
// Chrome sends every host name to one local server that plays notavibe.dev and PostHog, instead of
// Playwright's request interception: only the server sees what Chrome still sends while a page is being
// left. Nothing reaches PostHog's ingestion host; its scripts are fetched once per run from its asset host.
// Playwright switches Chrome's back/forward memory off; the tests that need it switch it on again.

import https from "node:https";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function certificate() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nv-withdraw-"));
  const key = path.join(dir, "k.pem"), cert = path.join(dir, "c.pem");
  const r = spawnSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=notavibe.dev", "-keyout", key, "-out", cert], { encoding: "utf8" });
  try {
    if (r.status !== 0) throw new Error(`openssl made no certificate: ${r.error || r.stderr}`);
    return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// The events in a request to PostHog's ingestion host.
function events(body) {
  let s = body;
  try { s = zlib.gunzipSync(body); } catch {}
  s = s.toString();
  const m = s.match(/^data=([^&]+)/);
  if (m) s = Buffer.from(decodeURIComponent(m[1]), "base64").toString();
  try {
    const j = JSON.parse(s);
    return (Array.isArray(j) ? j : j.batch || [j]).filter((e) => e.event).map((e) => ({ name: e.event, id: e.distinct_id ?? e.properties?.distinct_id, session: e.properties?.$session_id, chain: e.properties?.$elements_chain || "" }));
  } catch { return []; }
}

export async function checkWithdraw({ csp, front = path.join(ROOT, "frontend"), only = "", fail, log }) {
  const token = (fs.readFileSync(path.join(front, "scripts/consent.js"), "utf8").match(/var TOKEN = "(phc_[^"]+)"/) || [])[1];
  const DECISION = "__ph_opt_in_out_" + token;
  const tls = certificate(), assets = new Map();

  // One browser and one server per test, so nothing late from one test counts in another.
  // noErrors: false for prototype.html, which has page errors of its own here. answer: status of the ingestion host. delay(host, path): ms before PostHog answers. page: ms before a page answers.
  async function open({ answer = 200, delay = () => 20, page: pageDelay = 0, memory = false, blocked = false } = {}) {
    const hits = [], slow = { page: pageDelay };
    const server = https.createServer(tls, async (req, res) => {
      const host = (req.headers.host || "").split(":")[0], u = new URL(req.url, "https://" + host);
      const chunks = []; for await (const c of req) chunks.push(c);
      if (/(^|\.)posthog\.com$/.test(host)) {
        hits.push({ t: Date.now(), what: `${host.split(".")[0]}${u.pathname.replace(token, "TOKEN")}`, events: req.method === "POST" ? events(Buffer.concat(chunks)) : [] });
        await sleep(delay(host, u.pathname));
        const cors = { "access-control-allow-origin": req.headers.origin || "*", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type" };
        if (host === "eu.i.posthog.com") { res.writeHead(answer, { ...cors, "content-type": "application/json" }); return res.end("{}"); }
        if (!assets.has(u.pathname)) assets.set(u.pathname, fetch("https://eu-assets.i.posthog.com" + u.pathname).then(async (r) => ({ status: r.status, type: r.headers.get("content-type"), body: Buffer.from(await r.arrayBuffer()) })));
        const a = await assets.get(u.pathname);
        res.writeHead(a.status, { ...cors, "content-type": a.type || "text/plain" }); return res.end(a.body);
      }
      let f = path.join(front, decodeURIComponent(u.pathname));
      if (u.pathname.endsWith("/")) f = path.join(f, "index.html");
      if (host !== "notavibe.dev" || !f.startsWith(front) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); return res.end(); }
      const type = TYPES[path.extname(f)] || "application/octet-stream", html = type.startsWith("text/html");
      if (html) await sleep(slow.page);
      res.writeHead(200, { "content-type": type, "cache-control": "no-cache", ...(html ? { "content-security-policy": csp } : {}) });
      res.end(fs.readFileSync(f));
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const to = `127.0.0.1:${server.address().port}`;
    const launch = {
      channel: process.env.CHECK_CHANNEL || "chrome",
      // PostHog counts no automated browser, so this one says it is an ordinary Chrome.
      args: [`--host-resolver-rules=MAP *:443 ${to}, MAP * ${to}`, "--ignore-certificate-errors", "--disable-blink-features=AutomationControlled"],
      ignoreDefaultArgs: memory ? ["--disable-back-forward-cache"] : undefined,
    };
    const profile = { ignoreHTTPSErrors: true, userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36" };
    let browser, ctx, dir = "";
    if (blocked) { // cookies and site data switched off in Chrome's settings, which only a profile can hold
      dir = fs.mkdtempSync(path.join(os.tmpdir(), "nv-withdraw-"));
      fs.mkdirSync(path.join(dir, "Default"));
      fs.writeFileSync(path.join(dir, "Default/Preferences"), JSON.stringify({ profile: { default_content_setting_values: { cookies: 2 } } }));
      ctx = await chromium.launchPersistentContext(dir, { ...launch, ...profile });
    } else {
      browser = await chromium.launch(launch);
      ctx = await browser.newContext(profile);
    }
    const seen = { restored: 0, errors: [] };
    await ctx.exposeBinding("nvRestored", () => { seen.restored++; });
    await ctx.addInitScript(() => addEventListener("pageshow", (e) => { if (e.persisted) window.nvRestored(); }));
    const tab = async (url = "/") => {
      const p = await ctx.newPage();
      p.on("pageerror", (e) => seen.errors.push(e.message));
      await p.goto("https://notavibe.dev" + url, { waitUntil: "load" });
      return p;
    };
    return {
      hits, seen, tab, slow,
      choose: (p, name) => p.locator("#nv-consent button", { hasText: name }).click({ timeout: 5000 }),
      // Clicks "Cookie choices" and returns the moment of the click. then: what to do in the page some ms
      // later ({ after, click } or { after, stop }), from inside, as Playwright waits for a running reload.
      withdraw: (p, then = null) => p.evaluate((then) => {
        const t = Date.now();
        document.querySelector('.footer-legal a[href="#consent"]').click();
        if (then) setTimeout(() => (then.stop ? window.stop() : document.querySelector(then.click).click()), then.after);
        return t;
      }, then),
      since: (t) => hits.filter((h) => h.t > t).map((h) => `+${h.t - t}ms ${h.what} ${h.events.map((e) => e.name).join(",")}`.trim()),
      ids: (from = 0) => [...new Set(hits.slice(from).flatMap((h) => h.events.map((e) => e.id)))],
      // Everything PostHog keeps on the device, as seen from this tab.
      kept: async (p) => {
        const s = await p.evaluate((t) => [localStorage, sessionStorage].flatMap((x) => Object.keys(x)).filter((k) => k.includes(t)), token);
        return [...s, ...(await ctx.cookies()).map((c) => c.name).filter((n) => n.includes(token)).map((n) => "cookie " + n)].map((k) => k.replace(token, "TOKEN"));
      },
      close: async () => { await (browser || ctx).close().catch(() => {}); if (dir) fs.rmSync(dir, { recursive: true, force: true }); server.closeAllConnections(); server.close(); },
    };
  }

  const tests = [];
  const test = (name, options, fn) => { if (name.includes(only)) tests.push({ name, options, fn }); };
  const times = (n, fn) => { for (let i = 1; i <= n; i++) fn(i); };

  // 1. Back to a page Chrome kept in memory, with PostHog running in it.
  times(8, (i) => test(`Back to a page from memory, run ${i}`, { memory: true, page: 300, delay: () => 60 }, async (e, expect) => {
    const p = await e.tab(); await sleep(500);
    await e.choose(p, "Accept"); await sleep(i % 2 ? 2500 : 4500);
    await p.locator('.footer-legal a[href="/privacy/"]').click(); await p.waitForURL("**/privacy/"); await sleep(800);
    await p.locator('a[href*="#consent"]').first().click(); await p.waitForSelector("#nv-consent"); await sleep(500);
    const t = Date.now();
    await p.evaluate(() => history.go(-2)); await sleep(4500);
    expect(e.seen.restored > 0, "Chrome did not keep the page in memory, so this proves nothing");
    expect(!e.since(t).length, `requests to PostHog after Back: ${e.since(t).join("; ")}`);
    const kept = await e.kept(p);
    expect(!kept.length, `left on the device after Back: ${kept.join(", ")}`);
    expect(await p.locator("#nv-consent").count() === 1, "no banner after Back");
  }));
  times(3, (i) => test(`Back after withdrawing and accepting again, run ${i}`, { memory: true, page: 300, delay: () => 60 }, async (e, expect) => {
    const p = await e.tab(); await sleep(500);
    await e.choose(p, "Accept"); await sleep(4500);
    const old = e.ids();
    await p.locator('.footer-legal a[href="/privacy/"]').click(); await p.waitForURL("**/privacy/"); await sleep(800);
    await p.locator('a[href*="#consent"]').first().click(); await p.waitForSelector("#nv-consent");
    const n = e.hits.length;
    await e.choose(p, "Accept"); await sleep(4500);
    await p.evaluate(() => history.go(-2)); await sleep(2500);
    await p.locator("#theme-btn").click(); await sleep(4500);
    expect(e.seen.restored > 0, "Chrome did not keep the page in memory, so this proves nothing");
    expect(old.length === 1 && e.ids(n).length === 1 && e.ids(n)[0] !== old[0], `the id from before the withdrawal was used again: ${old} then ${e.ids(n)}`);
  }));
  // Without a withdrawal, Back brings the page from memory as it was: no reload, no second visit.
  test("Back without a withdrawal", { memory: true, page: 300, delay: () => 60 }, async (e, expect) => {
    const p = await e.tab(); await sleep(500);
    await e.choose(p, "Accept"); await sleep(4500);
    await p.evaluate(() => { window.alive = true; });
    await p.locator('.footer-legal a[href="/privacy/"]').click(); await p.waitForURL("**/privacy/"); await sleep(800);
    await p.evaluate(() => history.back()); await sleep(3500);
    expect(await p.evaluate(() => window.alive === true), "the page was loaded again");
  });
  // 2. Withdrawing while PostHog starts, before and after each of its files arrives.
  for (const wait of [100, 250, 350, 450, 550, 650, 800, 1000]) test(`withdraw ${wait} ms after Accept`, { delay: () => 150 }, async (e, expect) => {
    const p = await e.tab(); await sleep(500);
    await e.choose(p, "Accept"); await sleep(wait);
    const t = await e.withdraw(p); await sleep(4000);
    expect(!e.since(t).length, `requests to PostHog after the click: ${e.since(t).join("; ")}`);
    const kept = await e.kept(p);
    expect(!kept.length, `left on the device: ${kept.join(", ")}`);
  });
  // 3. Two tabs: the other one runs PostHog too.
  for (const wait of [300, 700, 1000, 1300, 1600, 2000, 2500, 3500]) test(`two tabs, withdraw after ${wait} ms`, {}, async (e, expect) => {
    const a = await e.tab(); await sleep(500);
    await e.choose(a, "Accept"); await sleep(2500);
    const b = await e.tab(); await sleep(wait);
    await a.evaluate(() => document.getElementById("theme-btn").click());
    const t = await e.withdraw(b); await sleep(4000);
    await a.bringToFront(); await a.locator("#theme-btn").click(); await a.mouse.wheel(0, 500); await sleep(4000);
    expect(!e.since(t).length, `requests to PostHog after the click: ${e.since(t).join("; ")}`);
    const kept = [...await e.kept(a), ...await e.kept(b)];
    expect(!kept.length, `left on the device: ${kept.join(", ")}`);
    expect(await a.locator("#nv-consent").count() === 1, "the other tab shows no banner");
  });
  // 4. PostHog does not answer, so it holds events back and tries again.
  test("PostHog answers 500", { answer: 500 }, async (e, expect) => {
    const p = await e.tab(); await sleep(500);
    await e.choose(p, "Accept"); await sleep(1500);
    await p.locator("#theme-btn").click(); await p.locator(".install-tab").last().click(); await sleep(3500);
    expect(e.hits.some((h) => h.events.length), "nothing was sent before the withdrawal, so this proves nothing");
    const t = await e.withdraw(p); await sleep(30000);
    expect(!e.since(t).length, `requests to PostHog after the click: ${e.since(t).join("; ")}`);
  });
  // PostHog fails, and the page that holds the unsent events is in Chrome's memory or in the other tab.
  times(3, (i) => test(`PostHog answers 500, Back, run ${i}`, { answer: 500, memory: true, page: 300 }, async (e, expect) => {
    const p = await e.tab(); await sleep(500);
    await e.choose(p, "Accept"); await sleep(1500);
    await p.locator("#theme-btn").click(); await sleep(i * 1200);
    await p.locator('.footer-legal a[href="/privacy/"]').click(); await p.waitForURL("**/privacy/"); await sleep(800);
    await p.locator('a[href*="#consent"]').first().click(); await p.waitForSelector("#nv-consent"); await sleep(500);
    const t = Date.now();
    await p.evaluate(() => history.go(-2)); await sleep(15000);
    expect(e.seen.restored > 0, "Chrome did not keep the page in memory, so this proves nothing");
    expect(!e.since(t).length, `requests to PostHog after Back: ${e.since(t).join("; ")}`);
    const kept = await e.kept(p);
    expect(!kept.length, `left on the device after Back: ${kept.join(", ")}`);
  }));
  test("PostHog answers 500, the other tab is the preview", { answer: 500, noErrors: false }, async (e, expect) => {
    const b = await e.tab(); await sleep(500);
    await e.choose(b, "Accept"); await sleep(1500);
    const a = await e.tab("/prototype.html"); await sleep(4000);
    await b.bringToFront();
    const t = await e.withdraw(b); await sleep(15000);
    expect(!e.since(t).length, `requests to PostHog after the click: ${e.since(t).join("; ")}`);
    const kept = [...await e.kept(a), ...await e.kept(b)];
    expect(!kept.length, `left on the device: ${kept.join(", ")}`);
  });
  // The reload takes a while: the page is still there, with PostHog in it, and can be clicked.
  test("withdraw with a slow reload", { page: 3000 }, async (e, expect) => {
    const p = await e.tab(); await sleep(500);
    await e.choose(p, "Accept"); await sleep(3000);
    const t = await p.evaluate(() => {
      const t = Date.now();
      document.querySelector('.footer-legal a[href="#consent"]').click();
      for (const ms of [200, 800, 1500]) setTimeout(() => { document.getElementById("theme-btn").click(); window.posthog.capture("late"); }, ms);
      return t;
    });
    await sleep(8000);
    expect(!e.since(t).length, `requests to PostHog after the click: ${e.since(t).join("; ")}`);
    const kept = await e.kept(p);
    expect(!kept.length, `left on the device: ${kept.join(", ")}`);
    expect(await p.locator("#nv-consent").count() === 1, "no banner after the reload");
  });
  // 5. Session storage, also when a decline follows.
  test("withdraw, then Decline", {}, async (e, expect) => {
    const p = await e.tab(); await sleep(500);
    await e.choose(p, "Accept"); await sleep(3000);
    expect((await e.kept(p)).length > 1, "PostHog stored nothing after Accept, so this proves nothing");
    await e.withdraw(p); await sleep(2000);
    let kept = await e.kept(p);
    expect(!kept.length, `left on the device: ${kept.join(", ")}`);
    await e.choose(p, "Decline"); await sleep(4000);
    kept = (await e.kept(p)).filter((k) => !k.startsWith("__ph_opt_in_out_"));
    expect(!kept.length, `Decline stored more than its marker: ${kept.join(", ")}`);
  });
  // 6. Accepting again is a new visitor.
  test("withdraw, then Accept", {}, async (e, expect) => {
    const p = await e.tab(); await sleep(500);
    await e.choose(p, "Accept"); await sleep(4500);
    const old = e.ids(), n = e.hits.length;
    await e.withdraw(p); await sleep(2000);
    await e.choose(p, "Accept"); await sleep(4500);
    expect(old.length === 1 && e.ids(n).length === 1 && e.ids(n)[0] !== old[0], `the old id goes on: ${old} then ${e.ids(n)}`);
  });
  // 7. A choice made on /#consent holds.
  for (const choice of ["Accept", "Decline"]) test(`${choice} on /#consent, then reload`, {}, async (e, expect) => {
    const p = await e.tab("/#consent"); await sleep(500);
    await e.choose(p, choice); await sleep(2500);
    await p.reload({ waitUntil: "load" }); await sleep(1500);
    expect(await p.locator("#nv-consent").count() === 0, "the banner is back after a reload");
    expect(await p.evaluate((k) => localStorage.getItem(k), DECISION) === (choice === "Accept" ? "1" : "0"), "the choice is gone after a reload");
    await e.withdraw(p); await sleep(1500);
    expect(await p.locator("#nv-consent").count() === 1, '"Cookie choices" does nothing after that');
  });
  // 8. Choose, withdraw and choose again before PostHog's script arrives.
  for (const choice of ["Accept", "Decline"]) test(`Accept, withdraw, ${choice} before the script arrives`, { delay: (h, p) => (p === "/static/array.js" ? 2500 : 20) }, async (e, expect) => {
    const p = await e.tab(); await sleep(500);
    await e.choose(p, "Accept"); await sleep(400);
    await e.withdraw(p); await p.waitForSelector("#nv-consent"); await sleep(500);
    await e.choose(p, choice); await sleep(8000);
    const visits = e.hits.flatMap((h) => h.events).filter((x) => x.name === "$pageview").length;
    expect(visits === 1, `the visit was counted ${visits} times`);
  });
  // 9. A click on a link that leaves the page is counted, however fast the next page answers.
  for (const page of [0, 30, 100]) test(`leave by a link, next page after ${page} ms`, { page, delay: () => 60 }, async (e, expect) => {
    const p = await e.tab(); await sleep(500);
    await e.choose(p, "Accept"); await sleep(4000);
    for (const href of ["/privacy/", "/docs/", "/support/"]) {
      await p.locator(`.footer-legal a[href="${href}"]`).click(); await p.waitForURL("**" + href); await sleep(1200);
      expect(e.hits.some((h) => h.events.some((x) => x.name === "$autocapture" && x.chain.includes(`"${href}"`))), `the click on ${href} never arrived`);
      await p.goto("https://notavibe.dev/"); await sleep(2500);
    }
  });
  // 10. The pages without consent.js can't delete anything, so the home page leaves no window id behind.
  for (const [href, wait, answer] of [["/privacy/", 600, 200], ["/docs/", 1500, 200], ["/support/", 3500, 200], ["/privacy/", 5000, 200], ["/docs/", 3000, 500], ["/prototype.html", 3000, 200]])
    for (const memory of [false, true]) test(`leave for ${href} ${wait} ms after ${answer === 200 ? "Accept" : "Accept, PostHog answers 500"}${memory ? ", with memory" : ""}`, { memory, answer, page: 300, delay: () => 60, noErrors: false }, async (e, expect) => {
      const own = (p) => p.evaluate((t) => Object.keys(sessionStorage).filter((k) => k.includes(t)).map((k) => k.replace(t, "TOKEN")), token);
      const session = (from) => [...new Set(e.hits.slice(from).flatMap((h) => h.events.map((x) => x.session)))].join();
      const p = await e.tab(href === "/prototype.html" ? href : "/"); await sleep(500);
      if (href === "/prototype.html") await p.locator("#nv-consent button", { hasText: "Accept" }).dispatchEvent("click"); // its password card lies over the banner
      else await e.choose(p, "Accept");
      await sleep(wait);
      if (wait > 1000) expect((await own(p)).length > 0, "PostHog kept nothing for this tab, so this proves nothing");
      const to = href === "/prototype.html" ? "/support/" : href;
      const leave = () => p.evaluate((h) => { document.getElementById("theme-btn")?.click(); const a = document.createElement("a"); a.href = h; document.body.append(a); a.click(); }, to);
      await leave(); await p.waitForURL("**" + to); await sleep(1000);
      let kept = await own(p);
      expect(!kept.length, `left in the tab on ${to}: ${kept.join(", ")}`);
      // Back, use the page, and leave again.
      const n = e.hits.length;
      await p.evaluate(() => history.back()); await sleep(2500);
      if (memory && href !== "/prototype.html") expect(e.seen.restored > 0, "Chrome did not keep the page in memory, so this proves nothing");
      await p.mouse.wheel(0, 600); await sleep(4000);
      if (wait > 1000 && answer === 200 && e.hits.slice(n).some((h) => h.events.length)) expect(session(0).split(",").length === 1, `Back started a new session: ${session(0)}`);
      await leave(); await p.waitForURL("**" + to); await sleep(1000);
      kept = await own(p);
      expect(!kept.length, `left in the tab on ${to} the second time: ${kept.join(", ")}`);
    });
  test("the other tab has moved on to /privacy/", {}, async (e, expect) => {
    const a = await e.tab(); await sleep(500);
    await e.choose(a, "Accept"); await sleep(3000);
    await a.locator('.footer-legal a[href="/privacy/"]').click(); await a.waitForURL("**/privacy/"); await sleep(500);
    const b = await e.tab(); await sleep(2000);
    await e.withdraw(b); await sleep(2500);
    const kept = [...await e.kept(a), ...await e.kept(b)];
    expect(!kept.length, `left on the device: ${kept.join(", ")}`);
  });
  // 11. Two tabs that both ask. The last choice stands, in both, however long a page takes to load.
  const decision = (p) => p.evaluate((k) => localStorage.getItem(k), DECISION);
  const bars = async (...tabs) => (await Promise.all(tabs.map((p) => p.locator("#nv-consent").count()))).join(",");
  const second = async (e, a, opened) => {
    if (!opened) return e.tab();
    const [b] = await Promise.all([a.context().waitForEvent("page"), a.evaluate(() => { window.open("https://notavibe.dev/"); })]);
    await b.waitForLoadState("load"); return b;
  };
  for (const [first, last] of [["Accept", "Decline"], ["Decline", "Accept"]]) for (const opened of [false, true]) for (const page of [0, 500, 2000, 5000]) for (const gap of [300, 2500])
    test(`two bars, ${first} then ${last} ${gap} ms later, ${opened ? "one tab opened by the other" : "separate tabs"}, reload ${page} ms`, {}, async (e, expect) => {
      const a = await e.tab(), b = await second(e, a, opened); await sleep(500);
      e.slow.page = page;
      await e.choose(a, first); await sleep(gap);
      const n = e.hits.length;
      await e.choose(b, last); await sleep(page + 3500);
      expect(await decision(b) === (last === "Accept" ? "1" : "0"), `the choice "${last}" is stored as ${await decision(b)}`);
      expect(await bars(a, b) === "0,0", `bars in the two tabs: ${await bars(a, b)}`);
      if (last === "Decline") {
        const kept = [...await e.kept(a), ...await e.kept(b)].filter((k) => !k.startsWith("__ph_opt_in_out_"));
        expect(!kept.length, `Decline left ${kept.join(", ")}`);
      } else {
        for (const p of [a, b]) { await p.bringToFront(); await p.locator("#theme-btn").click(); }
        await sleep(4000);
        const ids = e.ids(n).filter((id) => id !== "$posthog_cookieless");
        // Without any delay the other tab can start PostHog before this one has saved its id: two visitors.
        expect(ids.length === 1 || (page === 0 && ids.length === 2), `the two tabs count as ${ids.length} visitors: ${ids}`);
      }
    });
  // 12. Withdraw in one tab and choose again while the other one is still reloading.
  for (const choice of ["Accept", "Decline"]) for (const page of [0, 500, 2000, 5000]) test(`withdraw, ${choice} again, the other tab reloads for ${page} ms`, {}, async (e, expect) => {
    const a = await e.tab(); await sleep(500);
    await e.choose(a, "Accept"); await sleep(3500);
    const old = e.ids(), b = await e.tab(); await sleep(2500);
    e.slow.page = page;
    const n = e.hits.length;
    if (page) await e.withdraw(b, { after: 150, click: `#nv-consent [data-nv-consent="${choice === "Accept" ? "accept" : "reject"}"]` });
    else { await e.withdraw(b); await sleep(700); await e.choose(b, choice); }
    await sleep(page * 2 + 5000);
    expect(await decision(b) === (choice === "Accept" ? "1" : "0"), `the choice is stored as ${await decision(b)}`);
    // Without a delay the other tab was back, and asked, before the new choice was made.
    expect(await bars(a, b) === (page ? "0,0" : "1,0"), `bars in the two tabs: ${await bars(a, b)}`);
    expect(old.length === 1 && !e.ids(n).includes(old[0]), "the old id was used again");
  });
  // 13. The reload is slow, and the visitor goes on or presses Stop: the page works and asks.
  const works = (p) => p.evaluate(() => fetch("/robots.txt").then((r) => r.ok || r.status, (x) => x.message));
  for (const memory of [true, false]) test(`leave before the reload is through, then Back${memory ? "" : ", without memory"}`, { memory }, async (e, expect) => {
    const p = await e.tab(); await sleep(500);
    await e.choose(p, "Accept"); await sleep(3000);
    e.slow.page = 2500;
    const t = await e.withdraw(p, { after: 400, click: '.footer-legal a[href="/privacy/"]' }); await p.waitForURL("**/privacy/"); await sleep(500);
    e.slow.page = 0;
    await p.evaluate(() => history.back()); await sleep(3000);
    expect(await bars(p) === "1", "no banner after Back");
    expect(await works(p) === true, `the page's own requests are blocked: ${await works(p)}`);
    expect(!e.since(t).length, `requests to PostHog after the click: ${e.since(t).join("; ")}`);
  });
  test("Stop while the page reloads", {}, async (e, expect) => {
    const p = await e.tab(); await sleep(500);
    await e.choose(p, "Accept"); await sleep(3000);
    e.slow.page = 4000;
    await p.evaluate(() => { window.same = true; });
    const t = await e.withdraw(p, { after: 500, stop: true }); await sleep(6000);
    expect(await p.evaluate(() => window.same === true), "the reload went through, so this proves nothing");
    expect(await bars(p) === "1", "no banner after Stop");
    expect(await works(p) === true, `the page's own requests are blocked: ${await works(p)}`);
    expect(!e.since(t).length, `requests to PostHog after the click: ${e.since(t).join("; ")}`);
    e.slow.page = 0;
    const n = e.hits.length;
    await e.choose(p, "Decline"); await sleep(4000);
    expect(await decision(p) === "0" && await bars(p) === "0", "the choice after Stop does not hold");
    expect(e.hits.slice(n).flatMap((h) => h.events).filter((x) => x.name === "$pageview").length === 1, "the visit after Stop is not counted once");
  });
  // 14. With the keyboard: two Tabs from "Cookie choices" to the first button.
  for (const running of [true, false]) test(`keyboard, PostHog ${running ? "running" : "not loaded"}`, {}, async (e, expect) => {
    const p = await e.tab(); await sleep(500);
    if (running) { await e.choose(p, "Accept"); await sleep(3000); }
    await p.locator('.footer-legal a[href="#consent"]').focus(); await p.keyboard.press("Enter"); await sleep(2500);
    await p.keyboard.press("Tab"); await p.keyboard.press("Tab");
    const at = await p.evaluate(() => document.activeElement.textContent.trim().slice(0, 30));
    expect(at === "Decline", `two Tabs lead to "${at}"`);
  });
  // 15. The browser blocks cookies and storage.
  times(3, (i) => test(`storage blocked, Back, run ${i}`, { blocked: true, memory: true, page: 300, delay: () => 60 }, async (e, expect) => {
    const p = await e.tab(); await sleep(500);
    await e.choose(p, "Accept"); await sleep(i * 1500);
    await p.locator('.footer-legal a[href="/privacy/"]').click(); await p.waitForURL("**/privacy/"); await sleep(800);
    await p.locator('a[href*="#consent"]').first().click(); await p.waitForSelector("#nv-consent"); await sleep(500);
    const t = Date.now();
    await p.evaluate(() => history.go(-2)); await sleep(5000);
    // Chrome keeps no page in memory that listens on a BroadcastChannel; then Back loads it anew.
    expect(!e.since(t).length, `requests to PostHog after Back: ${e.since(t).join("; ")}`);
    expect(await bars(p) === "1", "no banner after Back");
  }));
  test("storage blocked, two tabs", { blocked: true }, async (e, expect) => {
    const a = await e.tab(); await sleep(500); await e.choose(a, "Accept"); await sleep(3000);
    const b = await e.tab(); await sleep(500); await e.choose(b, "Accept"); await sleep(3000);
    expect(e.hits.some((h) => h.events.length), "nothing was sent before the withdrawal, so this proves nothing");
    const t = await e.withdraw(b); await sleep(1500);
    await a.bringToFront(); await a.locator("#theme-btn").click(); await sleep(4500);
    expect(!e.since(t).length, `requests to PostHog after the click: ${e.since(t).join("; ")}`);
    expect(await bars(a, b) === "1,1", `bars in the two tabs: ${await bars(a, b)}`);
  });

  const count = tests.length;
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let t; (t = tests.shift());) {
      const bad = [], expect = (ok, msg) => { if (!ok) bad.push(msg); };
      let e;
      t.tries = (t.tries || 0) + 1;
      try {
        e = await open(t.options);
        await t.fn(e, expect);
        if (e.seen.errors.length && t.options.noErrors !== false) bad.push(`page errors: ${e.seen.errors.join(", ")}`);
      } catch (x) { bad.push(String(x.message).split("\n")[0]); }
      finally { if (e) await e.close(); }
      // Chrome doesn't always keep a page in memory with several browsers running: then the run says nothing.
      if (t.tries < 3 && bad.some((b) => b.startsWith("Chrome did not keep"))) { tests.push(t); continue; }
      for (const b of bad) fail("withdraw", `${t.name}: ${b}`);
    }
  }));
  log(`withdraw  ${count} runs: Back, two tabs, during the start, PostHog failing, choosing again, leaving the page`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const src = fs.readFileSync(path.join(ROOT, "site/nginx/default.conf.template"), "utf8");
  const csp = src.match(/map "\$site_is_html:\$site_path" \$site_csp \{[\s\S]*?"~\^1:" "([^"]+)";/)[1];
  const failures = [];
  await checkWithdraw({ csp, front: process.argv[2] ? path.resolve(process.argv[2]) : undefined, only: process.argv[3], fail: (c, m) => failures.push(m), log: console.log });
  for (const f of failures.sort()) console.log("  FAILED " + f);
  console.log(failures.length ? `${failures.length} failures` : "All passed.");
  process.exit(failures.length ? 1 : 0);
}
