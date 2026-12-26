# notavibe redesign

The new look for notavibe: a library of libraries, where packages are drawn as books. This is work in progress and is not live.

## Keep it separate

- Everything for the redesign stays in this folder: pages, styles, fonts, logo and pictures.
- Don't import anything from `frontend/`, and don't change `frontend/` for it. The site image is built from `frontend/`, so nothing in this folder is deployed.
- When a page is ready to replace the current one, move it into `frontend/` in its own pull request, and run `npm run check` there.

## See it

```bash
python3 -m http.server 4322 --directory redesign
# → http://localhost:4322                  the landing page
# → http://localhost:4322/all-pages.html   every page and state
# → http://localhost:4322/parts.html       every part they're made of
```

## What's here

```
index.html              the landing page
all-pages.html          links to every page and state, by flow
parts.html              every part, as plain HTML to copy from
*.html                  one file per page or state
styles/tokens.css       colours, type, spacing, depth
styles/components.css   the parts
styles/pages.css        page layouts, and u- classes that set one property each
styles/reference.css    layout for parts.html and all-pages.html only
scripts/site.js         menus, filters, search and the comparison picker
scripts/opening.js      a tapped book opening into its page, on every shelf
scripts/books.js        package readings for the demo
fonts/                  Schibsted Grotesk and Spline Sans Mono, with licences
logo/                   the emblem with the name, alone, small, and for dark backgrounds
bookworm/               reading and asleep
motion.md               what moves, when, and for how long
```

## Rules

- Plain HTML and CSS. No React here: these parts get ported to templ.
- No inline styles or scripts, and nothing loaded from another site. The public pages' security policy limits both.
- On screen, say "package", "Save" and "Remove". The book is a picture, so don't write "book", "check out" or "out of print".
- Packages are links, and every page makes sense with JavaScript off.
- Use the token names, never a raw colour.
- Dots show a level and always carry words. No stars, scores or verdicts.
- With reduced motion on, nothing animates.
- Under 64px, use `logo/notavibe-mark-small.svg`.

## What's a mockup

- Nothing is saved or sent. Signing in, saving and claiming only move between pages.
- Package readings are real, from the notavibe catalogue, read 18 to 26 December 2026. zod, left-pad and json-schema-spec have their own page. Every other package uses `package.html?name=owner/name`, which needs JavaScript and shows express without it. In the app, the server fills it in.
- No link goes to the live site. Docs, Support and Privacy are copies of the current pages in the new design.
- Ten packages say "Not looked up for this mockup" where a reading is missing.
- Sam Rivera, tidy-forms and pocket-cache are made up.
- `scripts/site.js` adds to pages that already work as links and forms. In the app, the server does the searching, filtering and comparing.
- A saved package is carried in the address, so it isn't remembered on other pages.
- The package page and the opened book are both built by `sheet()` in `scripts/site.js`. Change it there, and in the matching page.
- With reduced motion on, books open and turn at once, with no movement.
