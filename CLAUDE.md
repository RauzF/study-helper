# Study Helper — notes for Claude Code

Local study app for university / self-study exam prep: one app, many study sets. Developed on Windows.
Scope: understanding and remembering theory; calculations appear as worked examples and result-checking questions,
not as a problem trainer (no step-by-step procedure exercises unless the user asks).
User-facing docs: `README.md` (run, modes overview, files), `USER-GUIDE.md` (every feature, view by view) and
`HOW-TO-ASK.md` (request templates). Don't duplicate them here; which change updates which doc: see below.
`AGENTS.md` sends other agents (Codex, Cursor, …) to this file; keep it a short pointer, the rules live here.
`DESIGN.md` (local, gitignored): agreed designs; a section marked **Done** is history, not work to do.

## Code vs data — what to read
- **Code (read/edit these):** `app.py` (stdlib HTTP server + JSON API), `web/app.js` (whole UI, plain JS),
  `web/style.css`, `web/index.html`, `tools/validate_set.py`, `tools/migrate_lang_fields.py`,
  `tools/pre_commit.py` (+ `.githooks/pre-commit`).
- **Don't read unless the task needs it:** `sets/` (big JSON data, a set can be ~300 KB — grep it instead of opening it; only `sets/demo-math-en` is in git,
  the user's own sets are local and gitignored),
  `progress/` (the user's real progress — never delete or rewrite), `web/vendor/katex/` (third-party),
  `theory-study-sets.skill` (zip of the skill, see below).

## Hard rules
- **Python standard library + plain JS only.** No pip/npm packages, no build step, no CDN — the app must work offline.
  New libraries get vendored under `web/vendor/`.
- **Never break existing sets or progress files.** New `set.json` fields are optional with a sensible fallback;
  sets without them must look exactly as before (check with `sets/demo-math-en` and one of the user's local sets, if present).
- Progress format: `progress/<set-id>.json` per set (`concepts` read flags, Leitner `cards`, `streak`, `history`, `settings`),
  plus `progress/@overall.json` = overall streak (`@` can't occur in a set id). Keep old files loadable.
- Header bar must stay on one line at ~1300 px width (it wraps easily — measure after adding anything to it).
- Don't change `sets/*/set.json` content unless asked; if you do, run `python tools/validate_set.py sets/<id>/set.json`.

## Running and testing
- Run: `python app.py --port 8765 --no-browser` (or `start.bat`). Restart after changing `app.py`; reload the page for `web/` changes.
- After a UI change, actually open the affected parts in a browser: the views (Learn, Map, Quiz, Flashcards, Duel,
  Glossary) and whatever else you touched (home page, peek drawer, Download theory dialog, ⓘ popovers, Back/Forward)
  and check the console for errors; test one set with the new feature and one old set without it.
- Validator: `python tools/validate_set.py sets/<id>/set.json` — 0 errors required; read the warnings.

## Code conventions (web/app.js)
- Global state `S` (current set, progress `P()`, lookup maps). Routing is hash-based: `#/<setId>/<view>/<arg>`; `route()` re-renders.
- Helpers: `$`/`$$` (query), `esc` (HTML escape — use for every set string), `md`/`mdi` (markdown-lite + KaTeX),
  `T(c)`, `chT(ch)`, `secT(ch)` (language-aware names), `saveProgress()` (debounced POST).
- Set language switch: material vs explanation language (any two codes); translation mode uses `*_tr` fields with fallback to the original. Modes `both` / `mat` / `tr` (`TR()`, `showTr()`, `trf()`).
- Literal `$` in set text must be `\$` (math delimiter).
- Back/Forward restores each page (the user guide promises it): a view gets `snap` and sets `S.viewState = () => ({…})`
  with JSON-safe state it can restore. A new view, or new state in a view (open panel, selection, choices), does the same.

## What a change must also update (same commit as the change)
| Change | Also update |
|---|---|
| Anything users can see: new button, view, option, key, label, changed behaviour | `USER-GUIDE.md`, the section for that view |
| A new tab, or a tab's purpose changes noticeably | also the README "Modes" table (one line per tab) |
| New `app.py` option, new file in `tools/` | README "Run" / "Files" |
| New library in `web/vendor/` | README "License" (bundled third-party code and its license file) |
| New kind of request to Claude | `HOW-TO-ASK.md` |
| New or changed `set.json` field | skill `references/set-format.md`, the validator if checkable, rebuild the skill; `USER-GUIDE.md` if visible; validate every local set |
| `tools/validate_set.py` | copy into the skill, rebuild it; validate every local set |
| The skill's own text | rebuild the skill |
| Progress format | old files must still load (convert in `openSet()`); update the progress line under Hard rules |
| A feature from `DESIGN.md` is finished | mark its section **Done** (commit hash) and note where it differs from the design |

No doc update for: bug fixes that restore documented behaviour, refactors, small style tweaks, test data.

## When you change a feature — keep the skill in sync
The study-set generator is the Claude skill **theory-study-sets**; `theory-study-sets.skill` here is its zip
(top folder `theory-study-sets/` with `SKILL.md`, `NOTICE.md`, `references/`, `scripts/`). It does **not** contain
the app: the app lives only in this repo, and the skill points new users to the GitHub repo.
Rebuild the `.skill` **only when something the skill itself reads changes**: the set format (new/changed fields),
`tools/validate_set.py`, or the skill's own text. App-only changes (UI, views, CSS, `app.py` without a format
change) never need a rebuild. When a rebuild is due:
1. Unzip the `.skill` to a temp folder.
2. Copy `tools/validate_set.py` to `scripts/validate_set.py` (they must stay identical).
3. If the set format changed: document the new field in `references/set-format.md`.
   `SKILL.md` doesn't list app features (it points to `USER-GUIDE.md`), so app changes never touch it.
4. Re-zip with `theory-study-sets/` as the top folder and replace `theory-study-sets.skill` here.
5. End the reply with a clear line telling the user to save the new `.skill` in Claude again.

## Git
Default branch: `master` (not `main`). Remote: public GitHub repo — keep personal details out of committed files.
Commit after each finished, tested feature with a short message (what + why).
`progress/` is gitignored, so it can't be committed, but it is the user's real progress: never test in a way that
changes it. Test on a copy (`app.py`, `web/`, `sets/`, `progress/` in a temp folder, `--port 9xxx`).
The pre-commit hook (`tools/pre_commit.py`, enabled by `git config core.hooksPath .githooks`) enforces the
mechanical rules; a blocked commit means fix the cause, never `--no-verify`. Read its warnings. A new rule a
script can check goes into the hook, not only into this file.
Before each commit: tested in the browser (see above); header width measured if anything was added to it;
no personal details in committed files; the docs from the table above are in the same commit.
