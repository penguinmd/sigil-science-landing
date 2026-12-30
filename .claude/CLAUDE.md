# Sigil Science site

The public site at sigilscience.com. Static files, no build step, no libraries. GitHub Pages serves `main` from the root.

**A push to `main` is a deploy.** Work on a branch and open a pull request. Merging is Mark's decision.

This repository is public. Never put private or internal information in code, comments, tests, docs, commit messages or pull requests.

## The idea

A sigil is a seal, and on this site the seal is a surgical schedule. A clock face runs from 7 AM to 5 PM, each ring is an operating room, each arc is a patient, each gap is a turnover, and the red hand is the real time in San Diego. Scrolling unrolls the seal into a board you can play with. After that the page zooms: one turnover (minutes), the day, the year (compliance), ten years, then the founder on paper, then "your day".

## Files

| File | What it holds |
|---|---|
| `index.html` | All the words. The page must read properly with scripts off. |
| `assets/site.css` | Layout for every screen shape. The media blocks run from large to small, and each says what it is for. |
| `assets/fonts/` | Commissioner and Faculty Glyphic, with their licenses. All three pages load fonts locally. |
| `assets/day.js` | The invented surgical day: cases, rules, metrics, upsets and the re-planning search. No DOM, so Node can test it. |
| `assets/seal.js` | The painter: WebGL2 shading, and a flat 2D version for when WebGL is missing or fails. |
| `assets/stage.js` | The choreography: scroll to scene, layout, lettering, board, wheel, steppers. |
| `privacy.html`, `terms.html` | Legal pages. See the first rule below. |
| `_tests/` | Not published, because Pages skips folders that start with an underscore. |

## Rules

- `privacy.html` and `terms.html` are legal text. Restyle them freely, but change a word only when Mark asks for that change.
- Product claims stay within what Mark has already published. The patients, dates and survey results are invented, and the page says so next to each one. Keep those notes.
- Red is for the clock hand and for lateness. Nothing else is red.
- `site.css` and `stage.js` ask the same two media questions (upright, sideways). Change both together.

## Check a change

```sh
node --test _tests/          # the scheduler, and every control on the page in WebKit (needs a global Playwright)
python3 -m http.server 8790  # then open http://127.0.0.1:8790
```

Add `?at=2027-01-07T10:42` to see the page at another moment. `index.html` also opens straight from the folder.

@LEARNINGS.md
