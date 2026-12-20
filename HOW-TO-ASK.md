# How to ask Claude for Study Helper work

## Before you ask
1. **Skill**: save `theory-study-sets.skill` (in this folder) as a skill in Claude, if your plan or organization allows it.
   Then any request for a "study set" loads it automatically.
2. **Folder**: in the Claude desktop app, **+ → Add folder** → the folder you cloned this repo into, so Claude can read
   the app and save sets into `sets/`.
3. **Words**: say **"Study Helper app"** and **"study set"**. Claude recognizes the project by those names.

## Using another AI instead of Claude
`theory-study-sets.skill` is an ordinary zip file (rename it to `.zip` if your system won't open it). Inside,
`theory-study-sets/SKILL.md` is the instruction for making a study set, and `references/set-format.md` is the format.

- **Coding agent** (Codex, Cursor, Copilot, Gemini CLI …): open it in the folder you cloned this repo into.
  It reads `AGENTS.md`, which tells it to unzip the skill and follow it. The templates below work the same way.
- **Chat AI without file access** (ChatGPT, Gemini … in the browser): unzip the skill and attach `SKILL.md`,
  `references/set-format.md` and `references/example-math-set.json` together with your sources. Ask:
  *"Follow SKILL.md to make a study set; give me the finished set.json."* Save the answer as
  `sets/<set-id>/set.json` and check it with `python tools/validate_set.py sets/<set-id>/set.json`;
  paste any errors back to the AI to fix. Steps in `SKILL.md` that need a shell (scripts, cropping slide
  figures) are skipped, so such a set has no figures.

## Pattern
**Which app/folder** + **what to add or make** + **university or self-study** + **attach the sources**.

For a study set, Claude confirms the **type** and the **two languages** (material / explanations) in one line.
Defaults: university → the course's language for the material, English explanations; self-study → English / English.
Say it if you want something else (e.g. "Serbian material, Serbian explanations").

App changes keep the skill and the docs in sync on their own: if a change adds a set field, Claude updates the
skill's format doc and rebuilds the skill, and then tells you to save it in Claude again.

## Copy-paste templates

### New university study set
> Make a university study set for my Study Helper app. Subject: [subject], theory test on [date], format:
> [multiple choice + short answers / written answers / …], [N] minutes. Material: the attached [file], pages [A–B].
> [Here are old tests too.]

### Math-heavy subject (math rendering is built in)
> Make a study set for my Study Helper app: [subject], math-heavy. Write formulas in LaTeX, include worked examples and
> calculation questions. Material: the attached [files], [pages].

### Self-study set (e.g. an online course)
> Make a self-study set for my Study Helper app on [course / topic]. Here is the course outline: [paste unit + lesson
> names]. [Or: transcripts attached.] [Math-heavy: yes/no.]

### Translation mode for an existing set
> In my Study Helper app, add translation fields (`*_tr`: definition_tr, options_tr, …, in the set's explanation
> language) to the set `[set-id]` so the translation mode is complete.

### Add to / fix an existing set
> In my Study Helper app, the set `[set-id]` (in sets/): add pages [X–Y] from the attached PDF / more questions on
> [topic] / fix [concept]: [what is wrong].

### Something else in the app
> In my Study Helper app, [describe the feature or bug]. Keep it standard-library Python + plain JS, no installs.

## Useful facts to mention if relevant
- Exam language and the language you want explanations in, and how much translation you want (e.g. French
  explanations, original-language terms and questions with a French translation).
- Whether the professor grades by exact wording or by steps from specific PDFs.
- Scanned PDF, Word or PowerPoint sources (these are handled differently from text PDFs).
