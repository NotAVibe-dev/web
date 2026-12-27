/* consent.js — the notavibe.dev consent banner + PostHog bootstrap.
 *
 * LOADED BY index.html AND prototype.html. One script, one host, one cookie:
 * a decision made on the front page already applies to the preview, so nobody
 * is asked twice, and the front page's footer control withdraws it for both.
 * /privacy/ deliberately does NOT load this — it stays script-free, as its own
 * header comment requires, and links to the /#consent route instead.
 *
 * WHY THIS EXISTS. Until now the site set no cookies of its own, which is why
 * the privacy policy could say "there is nothing to consent to" and carry no
 * banner. PostHog changes that: on accept it writes a first-party cookie, so
 * PECR/GDPR require PRIOR consent — the cookie may not exist before the visitor
 * has chosen. This file is what makes that true in code rather than in prose.
 *
 * THE MODE IS `on_reject` (PostHog's consent shape), and it is the reason a
 * reject is not a blackout. Three states, not two:
 *
 *   pending  — nothing stored, nothing captured, and PostHog not even loaded:
 *              no request goes to PostHog until there is a decision (load() below).
 *   accept   — the full cookied product: a first-party cookie, a stable
 *              distinct_id, cross-day and cross-session identity.
 *   reject   — STILL COUNTED, storage-free. PostHog counts the visitor with a
 *              hash computed on its servers from a salt it rotates daily and
 *              deletes once that day's events are processed. Pageviews, paths,
 *              referrers and same-day funnels survive; the visitor reads as a
 *              NEW person tomorrow, so weekly/monthly uniques inflate, there is
 *              no cross-device link, and identify()/alias() are unavailable
 *              (alias events are dropped at ingestion).
 *
 * This mirrors the platform's own consent ruling (app SPEC §10.1): "consent-
 * denied visitors browse identically; only measurement degrades."
 *
 * REQUIRES a one-time project setting: PostHog → Project settings → Web
 * analytics → "Cookieless server hash mode" must be ENABLED, or `on_reject`
 * has no reject path to fall back to.
 *
 * SCOPE — `cross_subdomain_cookie: false` IS LOAD-BEARING. Left at its default
 * the cookie is set on the apex and rides onto every subdomain, including
 * app. and admin. — which SPEC §10.4's zero-tracking floor puts off limits.
 * Host-scoping the cookie enforces that floor at the cookie itself rather than
 * trusting that PostHog is never loaded over there.
 *
 * The token below is a PostHog PROJECT token: write-only, designed to ship in
 * client code, and public in this repo by intent. It is not a secret.
 */
(function () {
  "use strict";

  /* EU REGION. Data is stored in PostHog Cloud EU (AWS eu-central-1,
   * Frankfurt), matching the EEA-residency choice already made for Resend's
   * eu-west-1 in infra's gdpr-baseline.md. The loader derives its asset host
   * from this one (eu.i.posthog.com → eu-assets.i.posthog.com), so this is the
   * only URL to change.
   *
   * A PostHog project is REGION-BOUND: this token belongs to EU project 278842
   * (organisation Notavibe, created 2026-09-19) and only works against the EU
   * host. They are a matched pair — swapping one without the other sends every
   * event into a void that returns 200. The previous US project (phc_wSL6…) is
   * dead; do not resurrect it here.
   *
   * The token is a PROJECT token: write-only, designed to ship in client code,
   * and public in this repo by intent. It is not a secret. */
  var TOKEN = "phc_qfaTBFDxbpETb6rhgx5nxJ5GyhHyj96kZJNFNAYp3myy";
  var API_HOST = "https://eu.i.posthog.com";
  // Where PostHog keeps the visitor's decision ("1" accepted, "0" declined).
  var DECISION_KEY = "__ph_opt_in_out_" + TOKEN;
  function decisionStored() {
    try {
      var v = localStorage.getItem(DECISION_KEY);
      if (v === "1" || v === "0") return v;
    } catch (e) {}
    var m = null;
    try { m = document.cookie.match(new RegExp("(?:^|; )" + DECISION_KEY + "=([01])(?:;|$)")); } catch (e) {}
    return m ? m[1] : null;
  }

  /* LOCAL DEVELOPMENT IS NOT TRAFFIC. Without this, every `npx serve frontend`
   * session lands in the same project as real visitors and quietly inflates
   * it — and a banner nobody asked for interrupts every dev reload. Same host
   * test the prototype's access gate uses, for the same reason. Bail before
   * the loader runs, so no script is fetched and `window.posthog` never
   * exists locally. */
  var host = location.hostname;
  if (!host || host === "localhost" || host === "127.0.0.1" || host === "::1"
      || host === "[::1]" || /\.localhost$/.test(host)) {
    window.nvConsent = { open: function () {} };
    return;
  }

  /* FAIL SAFE, NOT FAIL SILENT. Until the EU project's token is pasted above,
   * do nothing at all: no loader, no cookie, no banner. The failure mode that
   * matters is the other one — shipping a placeholder against a live host
   * captures nothing while every surface claims measurement is running, and
   * the privacy policy describes a cookie that was never set. Better the site
   * is visibly un-instrumented than invisibly lying. */
  if (TOKEN.indexOf("__") === 0) {
    window.nvConsent = { open: function () {} };
    if (window.console && console.warn) {
      console.warn("[notavibe] consent.js: no PostHog token configured — analytics disabled.");
    }
    return;
  }

  /* ── PostHog loader (official snippet, unmodified) ───────────────────── */
  !function(t,e){var o,n,p,r;e.__SV||(window.posthog && window.posthog.__loaded)||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}p||((p=t.createElement("script")).type="text/javascript",p.crossOrigin="anonymous",p.async=!0,p.src=s.api_host.replace(".i.posthog.com","-assets.i.posthog.com")+"/static/array.js",p.onerror=function(){p=null},(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r));var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],Object.defineProperty(u,"toString",{configurable:!0,enumerable:!0,writable:!0,value:function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e}}),Object.defineProperty(u.people,"toString",{configurable:!0,enumerable:!0,writable:!0,value:function(){return u.toString(1)+".people (stub)"}}),o="vu fu pu gu bu init Hu zu qu ju Gu Xl Bu Qu Du eh ih nh sh rh oh capture getExtension Uu cu hh calculateEventProperties uh register register_once register_for_session unregister unregister_for_session gh Nu dh getFeatureFlag getFeatureFlagPayload getFeatureFlagResult getAllFeatureFlags isFeatureEnabled reloadFeatureFlags updateFlags updateEarlyAccessFeatureEnrollment getEarlyAccessFeatures on onFeatureFlags onSurveysLoaded onSessionId getSurveys getActiveMatchingSurveys renderSurvey displaySurvey cancelPendingSurvey canRenderSurvey canRenderSurveyAsync mh identify setPersonProperties unsetPersonProperties group resetGroups setPersonPropertiesForFlags resetPersonPropertiesForFlags setGroupPropertiesForFlags resetGroupPropertiesForFlags reset yh shutdown setIdentity clearIdentity get_distinct_id getGroups get_session_id get_session_replay_url alias set_config startSessionRecording stopSessionRecording sessionRecordingStarted captureException addExceptionStep captureLog startExceptionAutocapture stopExceptionAutocapture loadToolbar get_property getSessionProperty fh Xu createPersonProfile setInternalOrTestUser ph wu opt_in_capturing opt_out_capturing has_opted_in_capturing has_opted_out_capturing get_explicit_consent_status is_capturing clear_opt_in_out_capturing Ju debug Yl Os getPageViewId captureTraceFeedback captureTraceMetric Ru".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);

  /* The snippet above only defines window.posthog. posthog.init() is what fetches
   * array.js (and then its config and extra scripts) from PostHog, which shows
   * PostHog the visitor's IP address. So it runs only once a decision exists: at
   * page load for a visitor who decided earlier, otherwise from decide(). Before
   * that, posthog.capture does not exist and events.js skips its events. */
  var started = null; // the decision PostHog was started with on this page: "1", "0" or null
  function load(decision) {
    if (started) return;
    started = decision;
    posthog.init(TOKEN, {
      api_host: API_HOST,
      defaults: "2026-05-30",
      person_profiles: "identified_only",
      // The consent contract: no storage, no capture, until a decision exists.
      cookieless_mode: "on_reject",
      // Host-scope the cookie so it never reaches app./admin. (SPEC §10.4).
      cross_subdomain_cookie: false,
      // SCREEN RECORDING IS LOCKED OFF HERE, ON PURPOSE — and this line, not the
      // PostHog project setting, is what holds it.
      //
      // A new PostHog project arrives with session replay ON. It was on when this
      // one was created (2026-09-19) and was turned off by hand. That switch lives
      // in a web UI, so anyone with project access can flip it back in a moment —
      // and the site would begin recording visitors' screens, scrolling and typing
      // while /privacy/ §2.4 still tells them "we do not record your screen or
      // your keystrokes". A published promise should not be one checkbox from
      // false. The browser now refuses regardless of what the server says.
      //
      // Replay is expected to be switched on deliberately later. Turning it on is
      // NOT this line alone:
      //   1. /privacy/ §2.4 has to stop saying we don't record — and the policy
      //      promises changes land BEFORE new processing, not after;
      //   2. infra's gdpr-baseline.md subprocessor row says replay is off, and
      //      that register is Gamal's sign-off;
      //   3. consent already given does not stretch to cover it. Someone who
      //      accepted agreed to what the policy said that day; screen recording
      //      was not in it. Expect to reset the decision and ask again.
      //   4. it must be ACCEPT-ONLY. Recording the screen of a visitor who just
      //      clicked Decline is indefensible.
      // Which is the point of putting the lock in code: the change has to come
      // through here, where all four are written down, instead of through a
      // checkbox where none of them are.
      disable_session_recording: true,
    });
  }

  /* ── Banner ──────────────────────────────────────────────────────────── */

  var node = null;

  function styles() {
    if (document.getElementById("nv-consent-css")) return;
    var css = document.createElement("style");
    css.id = "nv-consent-css";
    // Every token carries a hex fallback. On prototype.html the design-system
    // stylesheets are hoisted from <helmet> by the runtime and may not have
    // resolved when this paints — the access gate hardcodes fallbacks for the
    // same reason. Fallbacks are the LIGHT values, matching that page's
    // default; under dark the tokens resolve long before anyone reads this.
    //
    // z-index sits BELOW the prototype's access gate (2147483000) on purpose.
    // A locked visitor is shown the password card, not a consent question, and
    // PostHog is not loaded behind it — nothing stored, nothing captured.
    // The banner is simply there once they unlock.
    css.textContent = [
      "#nv-consent{position:fixed;left:0;right:0;bottom:0;z-index:9000;",
      "background:var(--volt-panel,#eceef1);",
      "border-top:1px solid var(--volt-border,rgba(11,13,16,.12));",
      "padding:20px 24px;box-shadow:0 -8px 32px rgba(0,0,0,.18);",
      "font-family:var(--font-sans,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif)}",
      "#nv-consent:focus{outline:none}",
      "#nv-consent .nv-c-inner{max-width:1120px;margin:0 auto;display:flex;",
      "flex-wrap:wrap;align-items:center;justify-content:space-between;gap:20px}",
      "#nv-consent p{margin:0;max-width:64ch;font-size:14px;line-height:1.65;",
      "color:var(--volt-text-500,#5e646c)}",
      "#nv-consent strong{color:var(--volt-text-100,#141719);font-weight:600}",
      "#nv-consent a{color:var(--volt-emerald-deep,#047857);text-decoration:underline;",
      "text-underline-offset:2px}",
      "#nv-consent a:hover{color:var(--volt-emerald,#00ca8e)}",
      "#nv-consent .nv-c-actions{display:flex;gap:12px;flex-shrink:0}",
      "#nv-consent button{font:inherit;font-size:14px;font-weight:600;",
      "padding:10px 20px;border-radius:8px;cursor:pointer;min-height:40px;",
      "border:1px solid var(--volt-border-hover,rgba(11,13,16,.22));background:transparent;",
      "color:var(--volt-text-100,#141719)}",
      "#nv-consent button:hover{border-color:var(--volt-emerald,#00ca8e);",
      "color:var(--volt-emerald,#00ca8e)}",
      "#nv-consent button:focus-visible{outline:2px solid var(--volt-emerald,#00ca8e);",
      "outline-offset:2px}",
      "@media(max-width:640px){#nv-consent .nv-c-actions{width:100%}",
      "#nv-consent button{flex:1}}",
    ].join("");
    document.head.appendChild(css);
  }

  function open() {
    if (node) return;
    styles();
    node = document.createElement("section");
    node.id = "nv-consent";
    node.setAttribute("role", "region");
    node.setAttribute("aria-label", "Cookie choices");
    node.innerHTML =
      '<div class="nv-c-inner">' +
      "<p><strong>We'd like to measure how this site is used.</strong> " +
      "Accept and we set one first-party cookie so we can tell a returning " +
      "reader from a new one. Decline and we still count the visit, but " +
      "store only your choice on your device. Either way the site works identically " +
      'and nothing is shared with advertisers. <a href="/privacy/">Privacy policy</a>.</p>' +
      '<div class="nv-c-actions">' +
      '<button type="button" data-nv-consent="reject">Decline</button>' +
      '<button type="button" data-nv-consent="accept">Accept</button>' +
      "</div></div>";

    // REJECT-AS-EASY-AS-ACCEPT: two buttons, one variant, same size, same row,
    // one click each. Neither is styled to be the one you reach for.
    node.addEventListener("click", function (e) {
      var choice = e.target.getAttribute("data-nv-consent");
      if (!choice) return;
      decide(choice === "accept");
    });

    document.body.appendChild(node);
  }

  function close() {
    if (!node) return;
    node.parentNode.removeChild(node);
    node = null;
  }

  function decide(accepted) {
    var decision = accepted ? "1" : "0";
    // Only overwrite an earlier choice, never delete it first: another tab would see the gap.
    if (decisionStored() !== decision) forget([DECISION_KEY]);
    if (!locked) {
      try {
        load(decision);
        // Until array.js has arrived these calls wait in the snippet's queue.
        if (accepted) posthog.opt_in_capturing();
        else posthog.opt_out_capturing();
      } catch (e) {}
    }
    // PostHog writes this same key when array.js is loaded. Writing it here too keeps
    // the choice when array.js is slow or blocked; PostHog reads it on its next load.
    // It is written only after a click, never before.
    try { setItem.call(localStorage, DECISION_KEY, decision); } catch (e) {}
    close();
    if (locked) location.reload(); // PostHog can't start on this page view any more
  }

  /* Remove what PostHog keeps on this device: every cookie and storage entry with our
   * token in its name, except the names in `kept`. */
  function forget(kept) {
    function ours(name) { return name.indexOf(TOKEN) !== -1 && kept.indexOf(name) === -1; }
    ["localStorage", "sessionStorage"].forEach(function (kind) {
      try {
        Object.keys(window[kind]).filter(ours).forEach(function (k) { window[kind].removeItem(k); });
      } catch (e) {}
    });
    try {
      document.cookie.split("; ").forEach(function (c) {
        var name = c.split("=")[0];
        if (ours(name)) document.cookie = name + "=; path=/; max-age=0; secure; samesite=lax";
      });
    } catch (e) {}
  }

  /* Cut off a running PostHog. Its script can't be unloaded, and it has no switch for what
   * it still holds: events waiting to be sent, retries, scripts it is about to fetch. So
   * for the rest of this page view
   *   - the browser allows connections and scripts only to and from this site and
   *     Turnstile, which also covers what PostHog would send when a page is left;
   *   - whatever PostHog writes under our token is dropped. Another tab may have a new
   *     choice and a new id by then, and this page must not write the old one over it.
   * The page itself keeps working, also when the reload that follows is slow or stopped.
   * A new third party on the page has to be added here as well as to the site's policy. */
  var locked = false;
  var setItem = Storage.prototype.setItem; // our own way in, lock() closes the usual one
  function lock() {
    if (locked) return;
    locked = true;
    var meta = document.createElement("meta");
    meta.httpEquiv = "Content-Security-Policy";
    meta.content = "connect-src 'self' blob: data:; " +
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: https://challenges.cloudflare.com";
    document.head.appendChild(meta);
    // Chosen, but array.js has not arrived yet: when it does, it finds nothing to run.
    if (Array.isArray(window.posthog)) {
      window.posthog._i = [];
      window.posthog.length = 0;
    }
    try {
      Storage.prototype.setItem = function (k, v) {
        if (String(k).indexOf(TOKEN) === -1) setItem.call(this, k, v);
      };
      var cookie = Object.getOwnPropertyDescriptor(Document.prototype, "cookie");
      Object.defineProperty(document, "cookie", {
        configurable: true,
        get: function () { return cookie.get.call(document); },
        set: function (v) {
          if (String(v).indexOf(TOKEN) === -1 || /max-age=0/.test(v)) cookie.set.call(document, v);
        },
      });
    } catch (e) {}
  }

  /* Re-opening the choice. Withdrawal has to be as easy as granting, so the
   * footer control and /privacy/'s section 4 both land here — from any page,
   * via the /#consent hash. The visitor is back to having made no choice.
   *
   * ONLY THIS FUNCTION AND decide() CHANGE THE STORED CHOICE, and both run only in the tab
   * the visitor clicked in. Every other tab stops and reloads (restart() below) and leaves
   * the choice alone: by the time it reacts, the visitor may have made a new one.
   *
   * DO NOT put a "Cookie choices" link on prototype.html. That page is
   * HASH-ROUTED: its parseHash() reads the first path segment as a route name,
   * so `#consent` resolves to a screen that does not exist, and its
   * `hashchange` listener would navigate the app there. Nothing sets that hash
   * on the prototype today, and the privacy policy links to the homepage, so
   * there is no live bug. Adding a control that writes it would create one.
   * Send prototype visitors to https://notavibe.dev/#consent instead, where no
   * router competes. */
  function withdraw() {
    if (started) {
      lock();
      try { if (!Array.isArray(posthog)) posthog.clear_opt_in_out_capturing(); } catch (e) {}
    }
    forget([]);
    if (bus) bus.postMessage("withdrawn");
    // The hash is a request, not a place: left in the address, it would drop the next
    // choice on a reload, and a second click on the link would do nothing.
    address(started ? { nvConsent: "asked" } : null);
    open();
    focus();
    if (started) location.reload(); // for a page without PostHog; the banner is there again after it
  }
  window.nvConsent = { open: withdraw };

  function address(state) {
    var hash = location.hash === "#consent" ? "" : location.hash;
    try { history.replaceState(state, "", location.pathname + location.search + hash); } catch (e) {}
  }
  // Whoever asked for the choice with the keyboard goes on from the banner.
  function focus() {
    if (!node) return;
    node.tabIndex = -1;
    node.focus({ preventScroll: true });
  }

  window.addEventListener("hashchange", function () {
    if (location.hash === "#consent") withdraw();
  });

  /* THE CHOICE CAN CHANGE WHILE THIS PAGE IS NOT LOOKING: in another tab, or while the
   * browser keeps this page in memory after the visitor went on (Back brings it to life
   * again, PostHog included). Then PostHog here runs on a choice that no longer stands. */
  function restart() {
    lock();
    if (decisionStored() === null) open();
    location.reload();
  }
  window.addEventListener("storage", function (e) {
    // key is null when all storage was cleared.
    if (started && !locked && (e.key === null || (e.key === DECISION_KEY && e.newValue !== started))) restart();
  });
  // Where the browser blocks storage there are no storage events, so tabs tell each other.
  var bus = null;
  try { void localStorage.length; } catch (e) {
    try {
      bus = new BroadcastChannel("nv-consent");
      bus.onmessage = function () { if (started && !locked) restart(); };
    } catch (e2) {}
  }
  // The decision and PostHog's random id: withdrawn and accepted again gives a new id.
  function standing() {
    var kept = "";
    try { kept = document.cookie; kept = decodeURIComponent(kept); } catch (e) {}
    try { kept = (localStorage.getItem("ph_" + TOKEN + "_posthog") || "") + kept; } catch (e) {}
    return decisionStored() + " " + (kept.match(/"distinct_id":"([^"]+)"/) || [])[1];
  }
  /* A page without this script (/privacy/, /docs/, /support/) can't delete anything when
   * the choice is withdrawn in another tab. So what PostHog keeps for this tab alone, its
   * window id, doesn't stay when the page is left. A visible page gets visibilitychange
   * right after pagehide: by then PostHog's own pagehide code has run too. */
  function forgetTab() {
    try {
      Object.keys(sessionStorage).forEach(function (k) {
        if (k.indexOf(TOKEN) !== -1) sessionStorage.removeItem(k);
      });
    } catch (e) {}
  }
  var left = null; // what stood when the page was left, null while it is open
  window.addEventListener("pagehide", function () { left = standing(); forgetTab(); });
  window.addEventListener("visibilitychange", function () { if (left !== null) forgetTab(); });
  window.addEventListener("pageshow", function (e) {
    // No decision to be found also means storage is blocked: then nobody can tell whether
    // the choice still stands, and the visitor is asked again.
    if (e.persisted && started && (locked || decisionStored() === null || standing() !== left)) return restart();
    left = null;
  });

  /* ON PAGE LOAD. /#consent asks for a new choice, so the old one is forgotten
   * and nothing is loaded. A visitor who decided earlier has PostHog's decision
   * key ("1" or "0") and gets PostHog, without a banner. Anyone else gets the
   * banner and no PostHog. Reading the key stores nothing. Without an Accept, an
   * id a script of an earlier page view may have left behind goes as well. */
  var decision = decisionStored();
  if (decision !== "1") forget([DECISION_KEY, DECISION_KEY + "_out_at"]);
  if (location.hash === "#consent") withdraw();
  else if (decision === null) {
    open();
    if (history.state && history.state.nvConsent) { address(null); focus(); }
  } else load(decision);
})();
