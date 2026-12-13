/* Shared by the privacy and brand pages: theme toggle and the table-of-contents marker.
   Kept out of the HTML so the Content-Security-Policy needs no 'unsafe-inline' for scripts. */
(function () {
  /* ── Theme toggle (same behaviour and storage key as the front page) ─── */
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

  /* ── Mark the section you are reading in the table of contents ───────── */
  var links = Array.prototype.slice.call(document.querySelectorAll(".toc a"));
  if (!links.length) return;

  var headings = links
    .map(function (a) { return document.getElementById(a.getAttribute("href").slice(1)); })
    .filter(Boolean);
  if (!headings.length) return;

  var current = null;
  function mark(id) {
    if (id === current) return;
    current = id;
    links.forEach(function (a) {
      if (a.getAttribute("href") === "#" + id) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    });
  }

  /* The active section is the last heading whose top has passed the reading
     line. Computed from scroll position rather than observed intersections:
     an IntersectionObserver only reports the headings that cross the viewport,
     so a jump straight to an anchor leaves its state stale. */
  var LINE = 120;
  function update() {
    /* At the bottom of the page the final sections are shorter than the
       viewport, so their headings never reach the reading line and the
       highlight would stick several entries early. Once the page cannot
       scroll further, the last section is by definition the one being read. */
    var doc = document.documentElement;
    if (window.innerHeight + window.scrollY >= doc.scrollHeight - 2) {
      mark(headings[headings.length - 1].id);
      return;
    }
    var active = headings[0];
    for (var i = 0; i < headings.length; i++) {
      if (headings[i].getBoundingClientRect().top <= LINE) active = headings[i];
    }
    mark(active.id);
  }

  var queued = false;
  function onScroll() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; update(); });
  }

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  /* A hash in the URL is applied by the browser around load and fires no scroll
     event, so the first update() can run against the pre-jump position. Re-run
     on load, and whenever the hash changes. */
  window.addEventListener("load", update);
  window.addEventListener("hashchange", onScroll);
  update();
})();
