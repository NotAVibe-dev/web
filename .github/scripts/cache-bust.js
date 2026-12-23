#!/usr/bin/env node
// Stamp the commit SHA onto every local .js/.css URL in every page under frontend/, as ?v=<sha12>.
// Run by site-image.yml before the image is built. Reads SHA from the environment.
//
// Why: Cloudflare caches .js/.css at the edge (a ?v= URL for a year), while HTML is not edge-cached.
// Without a new URL per deploy, new HTML would point at asset URLs the edge still answers from its
// old copy: new page, old code. Every .html under frontend/ is rewritten, not just the home page.
// The rewrite happens in the build, never in the repo, so no ?v= is ever committed (see #16, #24).
const fs = require("fs");
const path = require("path");
const v = (process.env.SHA || "dev").slice(0, 12);
const files = fs.readdirSync("frontend", { recursive: true })
  .map((p) => path.join("frontend", p))
  .filter((p) => p.endsWith(".html"));
if (!files.length) {
  console.error("no HTML found under frontend/ — refusing to deploy an empty site");
  process.exit(1);
}
let total = 0;
for (const f of files) {
  let n = 0;
  const out = fs.readFileSync(f, "utf8").replace(
    /(src|href)="([^"]+?\.(?:js|css))(\?[^"]*)?"/g,
    (m, attr, p) => {
      if (/^(https?:)?\/\//.test(p)) return m; // leave external URLs alone
      n++;
      return attr + "=\"" + p + "?v=" + v + "\"";
    }
  );
  fs.writeFileSync(f, out);
  total += n;
  console.log(f + ": " + n + " ref(s)");
}
console.log("cache-busted " + total + " local asset refs across " + files.length + " page(s) with ?v=" + v);
