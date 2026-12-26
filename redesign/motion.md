# Motion

Things move the way they would in a library. Books are put down, turned and opened. Cards are dealt. Stamps land. If a movement has no place in a library, leave it out.

| Movement | When it plays | How long |
|---|---|---|
| Shelve | Books arrive on a shelf, first to last, 28ms apart | 320ms each |
| Turn | A picked spine slides out and turns face out, while the last one tucks back in | 1000ms, tuck 380ms |
| Lift | A book facing out is picked. It floats up, comes forward and opens into its page. Closing plays it backwards, faster | 2600ms |
| Deal | A library card changes to another package | 320ms |
| Stamp | A package is saved. "My shelf" then hops | 260ms |
| Open | A project page loads and the left page swings open | 640ms |
| Count | Dots fill in from the left, 70ms apart | 220ms each |
| Press | A button goes down 3px | 80ms |
| Leaf | Something is loading. A small book turns its pages | 1300ms, repeating |

## Rules

- **The same tap does the same thing everywhere.** Tapping a package on any shelf lifts and opens it. Only a shelf for picking, such as Compare, works differently.
- **An opened book is the package page.** Same width, order, words and sizes. Going on to the page doesn’t open it again.
- **Every movement answers something**: a page arriving, a choice, a click or a wait. Only the loading book loops, and it stops when loading ends. Nothing moves on scroll.
- **Play it once.** Filtering a shelf moves only the books that arrive, not the ones that stayed.
- **Nobody waits.** Everything can be clicked while it moves, and a full shelf settles in under a second.
- **One big movement per page.** The open book on a project page, the shelf everywhere else.
- **Dots fill, they don’t score.** Don’t add sound, colour or a flourish to a high reading.
- **Respect reduced motion.** When someone asks their device for less motion, everything appears in place.

The timings are variables in `styles/components.css`: `--move-press`, `--move-quick`, `--move-settle`, `--move-turn`, `--move-open` and `--ease-settle`.
