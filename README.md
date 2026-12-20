# Study Helper

A small local study app: one app, many study sets. Pure Python standard library — nothing to install, works offline.

Study sets are JSON files. You can write them by hand or have Claude generate them from your slides, PDFs or notes
with the bundled **theory-study-sets** skill — see [HOW-TO-ASK.md](HOW-TO-ASK.md). Other AI agents (Codex, Cursor,
Copilot, Gemini CLI …) find the project rules and set instructions through [AGENTS.md](AGENTS.md).

**Scope:** the app is for understanding and remembering theory. Calculations appear as worked examples and
questions that check a result; it is not a problem trainer that walks you through procedures step by step.

> 📖 **[User guide: everything the app can do →](USER-GUIDE.md)**  
> Learn, Map, Quiz, Flashcards, Duel, Glossary, Download theory, languages, progress, keyboard shortcuts.

## Run

- Windows: double-click `start.bat`
- Or: `python app.py` (opens http://127.0.0.1:8765 in your browser)
- Options: `python app.py --port 9000 --no-browser`

Stop it with Ctrl+C in the console window.

## Modes

A short overview; the [user guide](USER-GUIDE.md) has the details.

| Tab | What it does |
|---|---|
| Learn | Concepts in dependency order: definition, explanation, slide figures, "remember for the test", "don't confuse with", exam traps, unclear-source notes, links to prerequisites. Mark as understood; test yourself under each concept. **⬇ Download theory** (under the search field) saves the chosen chapters as one offline HTML file: copy it to your phone (cable, cloud drive, a message to yourself) and open it in any browser. |
| Map | Concept graph per chapter (arrows = "builds on"). Click a node to see everything it builds on (all chapters), open it, or step through a learning path. |
| Quiz | Practice (instant feedback) or **Exam sprint** (timed, feedback at the end). Weakest questions first. Keys: 1–4 / A–D, Enter = next. |
| Flashcards | Concepts ("explain in your own words") and questions, Leitner boxes (spaced repetition). Click a box to see its cards or study only that box. Space = flip, 1/2/3 = grade. |
| Duel | Easily-confused concept pairs: which one does this statement describe? |
| Glossary | Material language ↔ explanation language, searchable. |

**Two kinds of sets** (tag on the home page):
- *university* — exam prep: exam countdown, "Exam sprint" (exam length), boxes "Remember for the test" / "Exam trap" / "Source is unclear here".
- *self-study* — learning on your own: no exam framing, "Timed challenge" (you choose the minutes), boxes "Key points" / "Common mistake" / "Note".

**Languages**: each set has a *material* language (terms, definitions, questions) and an *explanation* language. Any two languages work (e.g. a German course explained in French). When they differ, the top bar shows a switch: *DE + FR* (the German question with the French line under it), *DE only* (like the real test: no translation lines anywhere), *Français* (uses the set's translation fields, `*_tr`; text without a translation stays as it is). The ⓘ next to the switch lists what the open set has translated and what it hasn't. When they're the same there's no switch. Sets made before translations became language-neutral used `*_en` fields; convert them once with `python tools/migrate_lang_fields.py sets/<id>/set.json` (keeps a `.bak`).

**Math**: sets can contain LaTeX formulas (`$...$` inline, `$$...$$` on their own line), rendered offline with the bundled KaTeX (`web/vendor/katex`). The `demo-math-en` set shows it — delete `sets/demo-math-en` if you don't need it.
Short answers are checked leniently (no diacritics needed, small typos OK); if the checker is wrong, press "I was right".

## Files

```
app.py                        server (stdlib only)
web/                          the interface (index.html, app.js, style.css)
sets/<set-id>/set.json        one study set  (+ sets/<set-id>/img/ for figures)
progress/<set-id>.json        your progress (created automatically)
tools/validate_set.py         checks a set:  python tools/validate_set.py sets/<id>/set.json
tools/migrate_lang_fields.py  renames old *_en translation fields to *_tr (one-time, per set)
tools/pre_commit.py           checks the repo rules before each commit (for contributors, see below)
.githooks/pre-commit          runs tools/pre_commit.py from git
theory-study-sets.skill       Claude skill that generates study sets (a zip; save it as a skill in Claude)
CLAUDE.md                     project rules for AI agents (Claude Code reads it automatically)
AGENTS.md                     entry point for other AI agents: points them to CLAUDE.md and the skill
```

To add a set: drop a new folder into `sets/` and reload the page. Only `sets/demo-math-en` is in this repository;
your own sets and `progress/` are ignored by git (see `.gitignore`).
To reset progress for a set: delete `progress/<set-id>.json`.

Changing the code? Turn on the pre-commit checks once per clone: `git config core.hooksPath .githooks`.
They block commits that break a repo rule (non-stdlib import, network loads in `web/`, a set that fails
validation, the skill's validator out of sync, personal paths or e-mail, missing README lines) and
remind you about `USER-GUIDE.md` when `web/` changes.

## License

Copyright (c) 2026 Maksym Khilskyi.

The app code (`app.py`, `web/`, `tools/`, `start.bat`), the Claude skill (`theory-study-sets.skill`) and the
demo set are licensed under the
[PolyForm Noncommercial License 1.0.0](LICENSE.md): you may use, change and share them for any
**non-commercial** purpose (personal use, study, research, schools, non-profits). Commercial use needs
written permission from the author.

Bundled third-party code keeps its own license: KaTeX (`web/vendor/katex/`) is MIT-licensed,
see `web/vendor/katex/LICENSE.txt`.

Study sets you make yourself (e.g. from course material) are yours; they are not part of this repository.
