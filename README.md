# notavibe — web

The public site for **notavibe** at `notavibe.dev`, and the **design reference** the
product is built against. Everything that ships lives in **`frontend/`** — a
self-contained static site, no build step, served as-is.

```
/                the public front page — what notavibe is, how it works, the MCP install
/privacy/        the public privacy policy
/prototype.html  the app prototype — front door + every app screen (private preview)
```

`prototype.html` is the high-fidelity prototype of the product: discovery, search,
project pages, the maintainer and backer portals, and the superadmin founder portal.
It sits behind a client-side password gate and is `noindex`. It is **not** a mock-up
to be admired and discarded — the `app` repo (Go + templ + htmx) ports it screen for
screen, pinning the SHA it ported against in `app/web/VERSION`. Treat the rendered
output here as the spec, and `frontend/design-notes/hashicorp.DESIGN.md` as the
intent behind it.

## Run it locally

```bash
python3 -m http.server 4321 --directory frontend
# → http://localhost:4321                 the front page
# → http://localhost:4321/prototype.html  the app prototype
```

The prototype's own `NV_DEV` check is true on localhost, so it draws its authoring
chrome (the PrototypeBar and the `Simulate:` toggles). That is deliberate; append
`?dev` to force it, or serve it under any non-localhost host to see it as a visitor
would.

## Check before merging

Every change to `frontend/` runs the local check suite before it is merged. It runs on
your machine, not in CI, so it costs no Actions minutes:

```bash
npm install                      # once: axe-core, playwright-core, vnu-jar (pinned)
fnm exec --using=22 npm run check
```

`bin/check.mjs` serves `frontend/` on a random `127.0.0.1` port for the length of the
run and fails (exit 1) on any of:

- **links**: a local `href`/`src` that doesn't resolve to a file, or an `#anchor` with no
  matching `id`.
- **nu**: a W3C Nu HTML checker error on home, privacy or brand. It uses `vnu.jar` from
  `node_modules`, run by your `java` when it is 17 or newer, otherwise in a Java 17
  Docker container, otherwise by posting the pages to the public checker
  (validator.w3.org/nu; the pages are public). It skips, with a warning, only when all
  three are unavailable.
- **csp**: a `securitypolicyviolation` while each page loads under the site's
  Content-Security-Policy, enforced, in both themes, with the waitlist field focused (so
  Turnstile loads; PostHog loads under the CSP in the consent check below). The policy is read from
  `../infra/app-proxy/src/index.mjs` (`SITE_CSP`), the Worker that sends it on
  notavibe.dev; set `INFRA_DIR` if infra is checked out elsewhere.
- **hosts**: a request to a third-party host outside the allowed list (Turnstile and
  PostHog), or any font loaded from another site.
- **axe**: a WCAG 2 A/AA violation from axe-core, in both themes.
- **consent**: the cookie banner misbehaving. `consent.js` switches itself off on
  localhost, so this check serves `frontend/` under the real `https://notavibe.dev` origin
  through Playwright, with the CSP enforced. With PostHog's script slowed to 3 s, and again
  with it blocked, it checks that a first visit gets the banner within 1.5 s and nothing is
  stored before a click; that Accept and Decline store the decision (Accept sets PostHog's
  cookie, Decline doesn't); that a returning visitor never sees the banner flash, whether
  the decision is in localStorage or a cookie; and that the footer link and `/#consent`
  reopen it.

It drives your installed Google Chrome (`CHECK_CHANNEL=chromium` for Playwright's own
build). PostHog's ingestion host is stubbed, so a run never sends analytics.

## Structure

```
frontend/
├─ index.html                 # the front page (self-contained: own styles, own scripts)
├─ privacy/index.html         # privacy policy (self-contained, matches the front page)
├─ prototype.html             # the app prototype — entry + boot
├─ scripts/                   # the prototype's screens + runtime
│  ├─ runtime.js              #   rendering runtime
│  ├─ voltagent-adapter.js    #   maps VoltAgent primitives → the screens' component API
│  ├─ screens.js · app.js · hifi.js · frontdoor.js · search.js
├─ styles/hashicorp-tokens.css   # loaded last; wins the dark base
├─ design-system/voltagent/   # VoltAgent design-system bundle (components + tokens)
├─ design-notes/              # hashicorp.DESIGN.md — design intent, in prose
└─ favicon.svg · favicon.ico · favicon-16/32.png · apple-touch-icon.png
   og.svg · og.png · robots.txt · CNAME
```

The icons and the share card are all the same mark — a logical NOT (¬), drawn in
the site's own `--volt-emerald` rather than the brand file's lighter green, so the
logo matches the buttons beside it. `favicon.svg` is the source the raster sizes
were rendered from; `og.png` is the share card that ships (most social scrapers
won't render an SVG) and `og.svg` beside it is its source. Re-render after editing it — headless Chrome at
1200×630, since Inter is not a system font and ImageMagick alone sets the type wrong.

## Design systems

Built on **VoltAgent** components with **HashiCorp** design tokens.

Typefaces are self-hosted: latin-subset woff2 files (with their OFL licences) in
`frontend/fonts/`, declared in `design-system/voltagent/tokens/fonts.css`. Nothing loads
from Google Fonts. The prototype loads React from unpkg and its icons from jsdelivr at runtime, so it
needs a network connection to render.

## Deploy

`.github/workflows/deploy.yml` publishes `frontend/` to GitHub Pages on every push to
`main` that touches it. There is no build. `workflow_dispatch` re-deploys without a
code change.

`sitemap.xml` is **generated at deploy** by `.github/scripts/generate-sitemap.js`
and is not committed — that is why you won't find it in the tree. It lists every
page that doesn't declare `noindex`, uses each page's own `<link rel="canonical">`
as its `<loc>`, and takes `lastmod` from that file's last commit. Run it the way CI
does to see what would ship: `node .github/scripts/generate-sitemap.js`. It needs
Node 18.17+ and refuses to run on anything older — on Node 14 the recursive
directory walk is silently ignored and the sitemap would omit `privacy/`.

The zone is proxied through Cloudflare, whose edge caches assets for 4h, so the
workflow stamps `?v=<sha>` onto every local `.js`/`.css` reference in every page at
deploy time. That is why a deploy is never masked by the edge cache, and why no asset
URL should be hand-versioned.

Infrastructure — DNS, TLS, the Cloudflare zone, Pages settings — is **not** managed
here. It lives in `NotAVibe-dev/infra`; see `CLAUDE.md`.
