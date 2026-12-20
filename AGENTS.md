# Study Helper — notes for AI coding agents

**Read [`CLAUDE.md`](CLAUDE.md) first and follow it.** It holds this project's rules for every agent, not only
Claude: what to read and what not to, the hard rules (standard-library Python + plain JS, offline, never break
existing sets or `progress/`), how to run and test, code conventions, which docs a change must update, and git.
Where it says "Claude", read "you".

## Making a study set
The instructions for generating study sets are in the skill `theory-study-sets.skill`, a zip file:
1. Unzip it to a temporary folder (not into this repo) and follow `theory-study-sets/SKILL.md`.
   The set format is `theory-study-sets/references/set-format.md`; a full example is `references/example-math-set.json`.
2. Write the set to `sets/<set-id>/set.json` (figures to `sets/<set-id>/img/`) in this folder.
3. Validate: `python tools/validate_set.py sets/<set-id>/set.json` — 0 errors required; read the warnings.

`SKILL.md` mentions a few things that exist only in Claude's apps (`/mnt/user-data/outputs`, `device_commit_files`,
"add the folder in the desktop app"). Skip those and write the files into this folder directly.
