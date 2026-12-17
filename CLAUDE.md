# Study Helper — notes for Claude Code

Local study app for university / self-study exam prep: one app, many study sets. Developed on Windows.
User-facing docs: `README.md` (modes, files) and `HOW-TO-ASK.md` (request templates). Don't duplicate them here.

## Code vs data — what to read
- **Code (read/edit these):** `app.py` (stdlib HTTP server + JSON API), `web/app.js` (whole UI, plain JS),
  `web/style.css`, `web/index.html`, `tools/validate_set.py`.
- **Don't read unless the task needs it:** `sets/` (big JSON data, a set can be ~300 KB — grep it instead of opening it; only `sets/demo-math-en` is in git,
  the user's own sets are local and gitignored),
  `progress/` (the user's real progress — never delete or rewrite), `web/vendor/katex/` (third-party),
  `theory-study-sets.skill` (zip of the skill, see below).

## Hard rules
- **Python standard library + plain JS only.** No pip/npm packages, no build step, no CDN — the app must work offline.
  New libraries get vendored under `web/vendor/`.
- **Never break existing sets or progress files.** New `set.json` fields are optional with a sensible fallback;
  sets without them must look exactly as before (check with `sets/demo-math-en` and one of the user's local sets, if present).
- Progress format: `progress/<set-id>.json` per set (read flags, Leitner `cards`, `streak`, `history`, `settings`),
  plus `progress/@overall.json` = overall streak (`@` can't occur in a set id). Keep old files loadable.
- Header bar must stay on one line at ~1300 px width (it wraps easily — measure after adding anything to it).
- Don't change `sets/*/set.json` content unless asked; if you do, run `python tools/validate_set.py sets/<id>/set.json`.

## Running and testing
- Run: `python app.py --port 8765 --no-browser` (or `start.bat`). Restart after changing `app.py`; reload the page for `web/` changes.
- After a UI change, actually open the affected views (Learn, Map, Quiz, Flashcards, Duel, Glossary) in a browser
  and check the console for errors; test one set with the new feature and one old set without it.
- Validator: `python tools/validate_set.py sets/<id>/set.json` — 0 errors required; read the warnings.

## Code conventions (web/app.js)
- Global state `S` (current set, progress `P()`, lookup maps). Routing is hash-based: `#/<setId>/<view>/<arg>`; `route()` re-renders.
- Helpers: `$`/`$$` (query), `esc` (HTML escape — use for every set string), `md`/`mdi` (markdown-lite + KaTeX),
  `T(c)`, `chT(ch)`, `secT(ch)` (language-aware names), `saveProgress()` (debounced POST).
- Set language switch: material vs explanation language (any two codes); translation mode uses `*_tr` fields with fallback to the original. Modes `both` / `mat` / `tr` (`TR()`, `showTr()`, `trf()`).
- Literal `$` in set text must be `\$` (math delimiter).

## When you change a feature — keep the skill in sync
The study-set generator is the Claude skill **theory-study-sets**; `theory-study-sets.skill` here is its zip
(top folder `theory-study-sets/` with `SKILL.md`, `references/set-format.md`, `scripts/`, `assets/app/`).
Rebuild the `.skill` **only when something the skill itself reads changes**: the set format (new/changed fields),
`tools/validate_set.py`, or the skill's own text (`SKILL.md`, `references/`, `scripts/`). App-only changes (UI, views,
CSS, `app.py` without a format change) need no rebuild: the skill reads the app from the user's folder, and
`assets/app/` is only an offline fallback install. It catches up at the next rebuild. When a rebuild is due:
1. Unzip the `.skill` to a temp folder.
2. Copy every app file that differs from `assets/app/` (same paths; this also brings in earlier app-only changes), copy `tools/validate_set.py` to both
   `assets/app/tools/` and `scripts/`.
3. If the set format changed: document the new field in `references/set-format.md` and update the
   "Done so far" line in `SKILL.md`.
4. Re-zip with `theory-study-sets/` as the top folder and replace `theory-study-sets.skill` here.
   Tell the user to save the new `.skill` in Claude again.

## Git
Default branch: `master` (not `main`). Remote: public GitHub repo — keep personal details out of committed files.
Commit after each finished, tested feature with a short message (what + why). Don't commit `progress/`
changes made during testing — restore them, or test on a copy (`--port 9xxx` in a temp folder).
