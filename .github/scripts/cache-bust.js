#!/usr/bin/env node
// Stamp the commit SHA onto every local .js/.css URL in every page under frontend/, as ?v=<sha12>.
// Used by the Pages deploy (deploy.yml) and the site image (site-image.yml), so both serve the same
// bytes. Why it exists: see the comment above the step in deploy.yml. Reads SHA from the environment.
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
