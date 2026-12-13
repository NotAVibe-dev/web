/* Front page behaviour: theme toggle, install tabs, copy buttons, waitlist form.
   Kept out of the HTML so the Content-Security-Policy needs no 'unsafe-inline' for scripts. */
(function () {
  /* ── Theme toggle ──────────────────────────────────────────────────── */
  var btn = document.getElementById("theme-btn");
  var sunIcon = document.getElementById("icon-sun");
  var moonIcon = document.getElementById("icon-moon");

  function syncIcons() {
    var t = document.documentElement.getAttribute("data-theme");
    sunIcon.style.display = t === "light" ? "block" : "none";
    moonIcon.style.display = t === "light" ? "none" : "block";
  }
  syncIcons();

  btn.addEventListener("click", function () {
    var current = document.documentElement.getAttribute("data-theme") || "dark";
    var next = current === "light" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", next);
    document.documentElement.style.colorScheme = next;
    try { localStorage.setItem("nv-theme", next); } catch (e) {}
    syncIcons();
  });

  /* ── Install tabs ──────────────────────────────────────────────────── */
  var tabs = document.querySelectorAll(".install-tab");
  var panels = document.querySelectorAll(".install-panel");

  tabs.forEach(function (tab) {
    tab.addEventListener("click", function () {
      var target = tab.getAttribute("data-tab");
      tabs.forEach(function (t) { t.setAttribute("aria-selected", "false"); });
      tab.setAttribute("aria-selected", "true");
      panels.forEach(function (p) {
        p.style.display = p.getAttribute("data-panel") === target ? "block" : "none";
      });
    });
  });

  /* ── Copy buttons ──────────────────────────────────────────────────── */
  var COPY_TEXT = {
    quick: "https://notavibe.dev/mcp",
    "claude-code": "claude mcp add --transport http notavibe https://notavibe.dev/mcp",
    manual: '{\n  "mcpServers": {\n    "notavibe": {\n      "type": "http",\n      "url": "https://notavibe.dev/mcp"\n    }\n  }\n}'
  };

  document.querySelectorAll(".copy-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var key = btn.getAttribute("data-copy");
      var text = COPY_TEXT[key] || "";
      navigator.clipboard.writeText(text).then(function () {
        var orig = btn.textContent;
        btn.textContent = "Copied!";
        setTimeout(function () { btn.textContent = orig; }, 1500);
      });
    });
  });

  /* ── Email signup ──────────────────────────────────────────────────── */
  /* POSTs to the waitlist Worker (same origin). Turnstile loads on first
     focus of the email field, not on page load, so visitors who never touch
     the form never contact challenges.cloudflare.com. */
  var form = document.getElementById("signup-form");
  var msg = document.getElementById("signup-msg");
  var emailInput = form.querySelector('input[name="email"]');
  var submitBtn = form.querySelector('button[type="submit"]');
  var TURNSTILE_SITEKEY = /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
    ? "1x00000000000000000000AA"   /* Cloudflare's always-pass test key */
    : "0x4AAAAAAFoJbaSjBdGR4rZL";
  var turnstileState = "idle";     /* idle | loading | ready | failed */
  var widgetId = null;
  var msgTimer = null;

  function showMsg(text, isError) {
    clearTimeout(msgTimer);
    msg.textContent = text;
    msg.classList.toggle("error", !!isError);
    msg.classList.add("show");
    if (!isError) msgTimer = setTimeout(function () { msg.classList.remove("show"); }, 4000);
  }

  window.nvTurnstileReady = function () {
    turnstileState = "ready";
    widgetId = window.turnstile.render("#signup-turnstile", {
      sitekey: TURNSTILE_SITEKEY,
      appearance: "interaction-only",
      theme: document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark"
    });
  };

  function loadTurnstile() {
    if (turnstileState !== "idle") return;
    turnstileState = "loading";
    var script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=nvTurnstileReady";
    script.async = true;
    script.onerror = function () { turnstileState = "failed"; };
    document.head.appendChild(script);
  }

  emailInput.addEventListener("focus", loadTurnstile);

  function resetTurnstile() {
    if (widgetId !== null && window.turnstile) window.turnstile.reset(widgetId);
  }

  var ERRORS = {
    400: "That email address doesn't look right.",
    403: "We couldn't confirm you're not a bot. Please try again.",
    429: "Too many attempts. Please wait a minute and try again."
  };

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    loadTurnstile();
    var token = widgetId !== null && window.turnstile ? window.turnstile.getResponse(widgetId) : "";
    if (!token) {
      showMsg(turnstileState === "failed"
        ? "The bot check couldn't load. Please reload the page and try again."
        : "Still checking you're not a bot. Try again in a moment.", true);
      return;
    }
    submitBtn.disabled = true;
    fetch("/waitlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: emailInput.value,
        token: token,
        website: form.querySelector('input[name="website"]').value
      })
    }).then(function (res) {
      if (res.status === 200) {
        showMsg("You're on the list. We'll be in touch.", false);
        emailInput.value = "";
        form.dispatchEvent(new CustomEvent("nv:waitlist-joined"));
      } else {
        showMsg(ERRORS[res.status] || "Something went wrong on our side. Please try again later.", true);
      }
    }, function () {
      showMsg("Something went wrong on our side. Please try again later.", true);
    }).then(function () {
      /* A Turnstile token is single-use, so get a fresh one either way. */
      resetTurnstile();
      submitBtn.disabled = false;
    });
  });

  /* ── Mouse-reactive dot field (same as the main site hero) ─────────── */
  (function dotField() {
    var canvas = document.getElementById("hero-dots");
    var g = canvas && canvas.getContext && canvas.getContext("2d");
    if (!g) return;
    var host = canvas.parentNode;

    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    var SPACING = 28, BASE_R = 1.5, RADIUS = 165, STRENGTH = 0.62, EASE = 0.14;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = 0, H = 0, dots = [];
    var pxr = -99999, pyr = -99999, active = false, raf = null;

    function build() {
      dots = [];
      for (var y = SPACING / 2; y < H + SPACING; y += SPACING)
        for (var x = SPACING / 2; x < W + SPACING; x += SPACING)
          dots.push({ ox: x, oy: y, x: x, y: y, k: 0 });
    }
    function step() {
      var moving = false;
      for (var i = 0; i < dots.length; i++) {
        var p = dots[i], tx = p.ox, ty = p.oy, k = 0;
        if (active) {
          var dx = pxr - p.ox, dy = pyr - p.oy, d = Math.sqrt(dx * dx + dy * dy);
          if (d < RADIUS) { var f = 1 - d / RADIUS; k = f * f; tx = p.ox + dx * k * STRENGTH; ty = p.oy + dy * k * STRENGTH; }
        }
        p.x += (tx - p.x) * EASE; p.y += (ty - p.y) * EASE; p.k += (k - p.k) * EASE;
        if (Math.abs(tx - p.x) > 0.05 || Math.abs(ty - p.y) > 0.05 || p.k > 0.004) moving = true;
      }
      return moving;
    }
    function draw() {
      g.clearRect(0, 0, W, H);
      for (var i = 0; i < dots.length; i++) {
        var p = dots[i], k = p.k, mix = k > 0 ? Math.min(1, k * 1.5) : 0;
        g.fillStyle = "rgba(" + Math.round(148 - 148 * mix) + "," + Math.round(163 + 39 * mix) + "," +
          Math.round(184 - 42 * mix) + "," + (0.17 + k * 0.55).toFixed(3) + ")";
        g.beginPath(); g.arc(p.x, p.y, BASE_R + k * 1.1, 0, 6.2832); g.fill();
      }
    }
    function resize() {
      var rect = host.getBoundingClientRect();
      W = Math.max(1, rect.width); H = Math.max(1, rect.height);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.width = W + "px"; canvas.style.height = H + "px";
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      build(); draw();
    }
    function frame() { var m = step(); draw(); if (!m && !active) { raf = null; return; } raf = requestAnimationFrame(frame); }
    function kick() { if (raf === null) raf = requestAnimationFrame(frame); }
    function onMove(e) { var r = host.getBoundingClientRect(); pxr = e.clientX - r.left; pyr = e.clientY - r.top; active = true; kick(); }
    function onLeave() { active = false; kick(); }

    resize();
    if (window.ResizeObserver) new ResizeObserver(resize).observe(host);
    else window.addEventListener("resize", resize);
    if (!reduce) { host.addEventListener("pointermove", onMove); host.addEventListener("pointerleave", onLeave); }
  })();

  /* ── Smooth scroll for anchor links ────────────────────────────────── */
  document.querySelectorAll('a[href^="#"]').forEach(function (a) {
    a.addEventListener("click", function (e) {
      var target = document.querySelector(a.getAttribute("href"));
      if (target) { e.preventDefault(); target.scrollIntoView({ behavior: "smooth" }); }
    });
  });
})();

/* "Cookie choices" in the footer: open the consent panel in place when consent.js has
   loaded; otherwise the #consent hash, which consent.js also handles, does it. */
document.querySelectorAll('a[href="#consent"]').forEach(function (a) {
  a.addEventListener("click", function (event) {
    if (window.nvConsent) { event.preventDefault(); window.nvConsent.open(); }
  });
});
