/* Applies the saved theme before first paint. Loaded synchronously in <head> on every page.
   Kept out of the HTML so the Content-Security-Policy needs no 'unsafe-inline' for scripts. */
(function () {
  var t = "dark";
  try {
    var saved = localStorage.getItem("nv-theme");
    if (saved === "light" || saved === "dark") t = saved;
  } catch (e) {}
  document.documentElement.setAttribute("data-theme", t);
  document.documentElement.style.colorScheme = t;
})();
