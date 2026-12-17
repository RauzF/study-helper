"""Migrate a Study Helper set.json from the old English-only translation fields to the language-neutral ones.

Usage:  python tools/migrate_lang_fields.py sets/<set-id>/set.json [--dry-run]

- renames every "<field>_en" key to "<field>_tr", at any depth (term_en -> term_tr, options_en -> options_tr, ...)
- renames glossary entries {"sr": ..., "en": ...} to {"term": ..., "tr": ...}
- writes "languages" if it is missing: sr/en when *_en fields existed, else en/en;
  a legacy "languages.questions" becomes "material"
- only keys change, never values; key order is kept
- keeps a backup set.json.bak, prints a count per renamed field, then runs the validator
"""
import json
import shutil
import sys
from collections import Counter
from pathlib import Path


def migrate(data):
    counts = Counter()

    def walk(o):
        if isinstance(o, dict):
            out = {}
            for k, v in o.items():
                if isinstance(k, str) and k.endswith("_en") and len(k) > 3:
                    nk = k[:-3] + "_tr"
                    if nk in o:
                        raise SystemExit(f"both {k!r} and {nk!r} exist in one object; fix it by hand")
                    counts[k] += 1
                    k = nk
                out[k] = walk(v)
            return out
        if isinstance(o, list):
            return [walk(v) for v in o]
        return o

    new = walk(data)
    had_en = bool(counts)

    gl = new.get("glossary")
    if isinstance(gl, list):
        for i, g in enumerate(gl):
            if not isinstance(g, dict) or not ("sr" in g or "en" in g):
                continue
            if "term" in g or "tr" in g:
                raise SystemExit(f"glossary[{i}] has both old (sr/en) and new (term/tr) keys; fix it by hand")
            gl[i] = {({"sr": "term", "en": "tr"}.get(k, k)): v for k, v in g.items()}
            counts["glossary sr/en"] += 1

    langs = new.get("languages")
    if not isinstance(langs, dict) or not langs:
        langs = {"material": "sr", "explanations": "en"} if had_en else {"material": "en", "explanations": "en"}
        counts["languages (added)"] += 1
    elif "questions" in langs:
        q = langs["questions"]
        langs = {("material" if k == "questions" else k): v for k, v in langs.items() if not (k == "questions" and "material" in langs)}
        langs.setdefault("material", q)
        counts["languages.questions -> material"] += 1
    if not langs.get("explanations"):
        langs["explanations"] = "en"
    if "languages" in new:
        new["languages"] = langs
    else:  # put it right after "type" (or "id"), where new sets have it
        items, out, placed = list(new.items()), {}, False
        anchor = "type" if "type" in new else "id" if "id" in new else None
        for k, v in items:
            out[k] = v
            if k == anchor:
                out["languages"] = langs; placed = True
        if not placed:
            out = {"languages": langs, **out}
        new = out
    return new, counts


def main():
    args = [a for a in sys.argv[1:] if a != "--dry-run"]
    dry = "--dry-run" in sys.argv[1:]
    if len(args) != 1:
        print(__doc__)
        sys.exit(2)
    p = Path(args[0])
    text = p.read_text(encoding="utf-8")
    data = json.loads(text)
    new, counts = migrate(data)
    if not counts:
        print(f"{p}: nothing to migrate")
    else:
        for k, n in sorted(counts.items()):
            print(f"  {k:<34} {n}")
        print(f"  {'total':<34} {sum(counts.values())}")
    if dry:
        print("(dry run, nothing written)")
        return
    if counts:
        indent = 1
        for line in text.splitlines()[1:2]:
            stripped = len(line) - len(line.lstrip(" "))
            if stripped:
                indent = stripped
        shutil.copyfile(p, p.with_name(p.name + ".bak"))
        p.write_text(json.dumps(new, ensure_ascii=False, indent=indent) + "\n", encoding="utf-8")
        print(f"written {p} (backup: {p.name}.bak)")
    print("\nvalidator:")
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from validate_set import validate
    errors, warns = validate(str(p))
    for w in warns:
        print("warn :", w)
    for e in errors:
        print("ERROR:", e)
    print("OK" if not errors else f"{len(errors)} error(s)")
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
