# notavibe redesign

The new look for notavibe: a library of libraries, where packages are books. This is work in progress and is not live.

## Keep it separate

- Everything for the redesign stays in this folder: pages, styles, fonts, logo and pictures.
- Don't import anything from `frontend/`, and don't change `frontend/` for it. The site image is built from `frontend/`, so nothing in this folder is deployed.
- When a page is ready to replace the current one, move it into `frontend/` in its own pull request, and run `npm run check` there.

## See it

```bash
python3 -m http.server 4322 --directory redesign
# → http://localhost:4322   every part on one page
```

## What's here

```
index.html              every part, as plain HTML to copy from
styles/tokens.css       colours, type, spacing, depth
styles/components.css   the parts
styles/reference.css    layout for index.html only
fonts/                  Schibsted Grotesk and Spline Sans Mono, with licences
logo/                   the emblem with the name, alone, small, and for dark backgrounds
bookworm/               reading and asleep
motion.md               what moves, when, and for how long
```

## Rules

- Plain HTML and CSS. No React here: these parts get ported to templ.
- No inline styles or scripts, and nothing loaded from another site. The public pages' security policy limits both.
- Books are links, and every page makes sense with JavaScript off.
- Use the token names, never a raw colour.
- Dots show a level and always carry words. No stars, scores or verdicts.
- With reduced motion on, nothing animates.
- Under 64px, use `logo/notavibe-mark-small.svg`.
