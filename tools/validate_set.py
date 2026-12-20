"""Validate a Study Helper set.json.

Usage:  python tools/validate_set.py sets/<set-id>/set.json
Exit code 0 = valid (warnings may still be printed), 1 = errors.
"""
import json
import re
import sys
from collections import Counter
from pathlib import Path

ID = re.compile(r"^[a-z0-9][a-z0-9_\-]*$")
TYPES = {"mcq", "multi", "tf", "short", "order"}
COMMA_NUM = re.compile(r"^\s*[-−+]?\d+,\d+\s*%?\s*$")


def table_cells(line):
    """Cells of a markdown table row, as the app splits them ("\\|" = literal bar)."""
    s = re.sub(r"(^|[^\\])\|$", r"\1", line.strip().lstrip("|")) if line.strip().startswith("|") else line.strip()
    return re.split(r"(?<!\\)\|", s)


def is_table_sep(line):
    return line.strip().startswith("|") and all(re.fullmatch(r":?-{2,}:?", c.strip()) for c in table_cells(line))


def table_problems(text):
    """Markdown tables the app would render wrongly (math and code already removed from text)."""
    probs, after_table = [], False
    for para in re.split(r"\n\s*\n", text):
        lines = [l for l in para.split("\n") if l.strip()]
        i, first = 0, True
        while i < len(lines):
            l = lines[i]
            if not l.strip().startswith("|"):
                i, first, after_table = i + 1, False, False
                continue
            if i + 1 < len(lines) and is_table_sep(lines[i + 1]):
                n = len(table_cells(l))
                i += 2
                while i < len(lines) and lines[i].strip().startswith("|"):
                    k = len(table_cells(lines[i]))
                    if k != n:
                        probs.append(f"table row has {k} cells, the header has {n} "
                                     f"({'the last ones are dropped' if k > n else 'the missing ones stay empty'}): {lines[i].strip()[:60]!r}")
                    i += 1
                first, after_table = False, True
                continue
            j = i
            while j < len(lines) and lines[j].strip().startswith("|"):
                j += 1
            if first and after_table:
                probs.append(f"blank line inside a table: the rows after it show as plain text: {l.strip()[:60]!r}")
            elif is_table_sep(l):
                probs.append("table separator row (|---|) without a header row right above it")
            elif j - i >= 2:
                probs.append(f"lines starting with '|' but no separator row (|---|---|) under the first one, "
                             f"so they show as plain text: {l.strip()[:60]!r}")
            i, first, after_table = j, False, False
    return probs


def validate(path):
    errors, warns = [], []
    p = Path(path)
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
    except Exception as e:
        return [f"cannot parse JSON: {e}"], []

    def err(m): errors.append(m)
    def warn(m): warns.append(m)

    for k in ("title", "chapters", "concepts", "questions"):
        if k not in data:
            err(f"missing top-level key '{k}'")
    if errors:
        return errors, warns

    if data.get("type") not in (None, "university", "self-study"):
        err("type must be 'university' or 'self-study'")
    if data.get("type") is None:
        warn("no 'type' (university / self-study); the app will guess")
    langs = data.get("languages") or {}
    if not (langs.get("material") or langs.get("questions")) or not langs.get("explanations"):
        warn("languages should have 'material' and 'explanations' (language codes, e.g. de/en or en/en)")
    for k in ("tf_words", "tf_words_tr"):
        tf = data.get(k)
        if tf is not None and not (isinstance(tf, list) and len(tf) == 2 and all(isinstance(w, str) and w.strip() for w in tf)):
            err(f"{k} must be a list of two non-empty strings: [\"<true>\", \"<false>\"]")

    # old field names (before translations became language-neutral): *_en keys, glossary sr/en
    old = Counter()
    def find_old(o):
        if isinstance(o, dict):
            for k, v in o.items():
                if isinstance(k, str) and k.endswith("_en") and len(k) > 3:
                    old[k] += 1
                find_old(v)
        elif isinstance(o, list):
            for v in o:
                find_old(v)
    find_old(data)
    for g in data.get("glossary") or []:
        if isinstance(g, dict) and ("sr" in g or "en" in g):
            old["glossary sr/en"] += 1
    if old:
        err("old field name(s) " + ", ".join(f"{k} x{n}" for k, n in sorted(old.items()))
            + " - run: python tools/migrate_lang_fields.py <set.json>")
    mat = langs.get("material") or langs.get("questions")
    if mat and langs.get("explanations") and mat != langs.get("explanations"):
        has_tr = any(c.get("term_tr") for c in data["concepts"]) or any(q.get("q_tr") for q in data["questions"])
        if not has_tr:
            warn(f"material ({mat}) and explanations ({langs.get('explanations')}) differ, but no concept has term_tr "
                 "and no question has q_tr: the language switch would show nothing new")
    # same language (or none given: the app reads that as en/en): no switch, so translation lines can't be hidden
    exp = langs.get("explanations") or "en"
    if (mat or "en") == exp:
        tr = Counter()
        def find_tr(o):
            if isinstance(o, dict):
                for k, v in o.items():
                    if isinstance(k, str) and k.endswith("_tr") and k != "tf_words_tr" and v not in (None, "", []):
                        tr[k] += 1
                    find_tr(v)
            elif isinstance(o, list):
                for v in o:
                    find_tr(v)
        find_tr(data)
        if tr:
            warn(f"material and explanations are both '{exp}', so the app has no language switch, but the set has "
                 "translation field(s) " + ", ".join(f"{k} x{n}" for k, n in sorted(tr.items()))
                 + ": they show as extra lines that can't be hidden - remove them, or set a different 'explanations' language")
    for i, g in enumerate(data.get("glossary") or []):
        if isinstance(g, dict) and not ("sr" in g or "en" in g) and not (isinstance(g.get("term"), str) and g["term"].strip()):
            err(f"glossary[{i}]: needs a 'term'")

    chapters = {}
    for i, ch in enumerate(data["chapters"]):
        cid = ch.get("id")
        if not cid or not ID.match(cid):
            err(f"chapter[{i}] bad id {cid!r}")
        if cid in chapters:
            err(f"duplicate chapter id {cid}")
        if not ch.get("title"):
            err(f"chapter {cid} has no title")
        chapters[cid] = ch
        for k in ("section", "section_tr"):
            if k in ch and (not isinstance(ch[k], str) or not ch[k].strip()):
                err(f"chapter {cid}: '{k}' must be a non-empty string")

    # optional sections: if used, every chapter should have one, and each section's chapters should be contiguous
    secs = [ch.get("section") for ch in data["chapters"]]
    if any(secs):
        if not all(secs):
            warn("some chapters have a 'section' and some don't; the others are grouped under 'Other'")
        seen, prev = set(), object()
        for s in secs:
            if s != prev and s in seen:
                warn(f"section {s!r} is split (its chapters aren't next to each other); the app groups them under the first occurrence")
            seen.add(s); prev = s

    concepts = {}
    for i, c in enumerate(data["concepts"]):
        cid = c.get("id")
        where = f"concept {cid or i}"
        if not cid or not ID.match(cid):
            err(f"{where}: bad id")
        if cid in concepts:
            err(f"duplicate concept id {cid}")
        concepts[cid] = c
        for k in ("chapter", "term", "definition"):
            if not c.get(k):
                err(f"{where}: missing '{k}'")
        if c.get("chapter") not in chapters:
            err(f"{where}: unknown chapter {c.get('chapter')!r}")
        if not c.get("explanation"):
            warn(f"{where}: no explanation")
        if not c.get("key_points"):
            warn(f"{where}: no key_points (duel + flashcards use them)")
        if not c.get("src"):
            warn(f"{where}: no src (source reference)")
        for f in c.get("figures", []) or []:
            img = p.parent / f.get("src", "")
            if not f.get("src") or not img.is_file():
                err(f"{where}: figure file not found: {f.get('src')!r}")
        for k in ("key_points", "steps", "depends_on", "aliases"):
            if k in c and not isinstance(c[k], list):
                err(f"{where}: '{k}' must be a list")

    for cid, c in concepts.items():
        for d in c.get("depends_on", []) or []:
            if d not in concepts:
                err(f"concept {cid}: depends_on unknown {d!r}")
        for v in c.get("confused_with", []) or []:
            if v.get("id") not in concepts:
                err(f"concept {cid}: confused_with unknown {v.get('id')!r}")
            if not v.get("difference"):
                err(f"concept {cid}: confused_with {v.get('id')} needs a 'difference'")

    # dependency order: a concept should come after what it depends on (warn only)
    order = {c.get("id"): i for i, c in enumerate(data["concepts"])}
    for cid, c in concepts.items():
        for d in c.get("depends_on", []) or []:
            if d in order and order[d] > order[cid]:
                warn(f"concept {cid} appears before its dependency {d}")

    # cycles
    state = {}
    def visit(n, stack):
        if state.get(n) == 1:
            err(f"dependency cycle: {' -> '.join(stack + [n])}")
            return
        if state.get(n) == 2:
            return
        state[n] = 1
        for d in concepts.get(n, {}).get("depends_on", []) or []:
            if d in concepts:
                visit(d, stack + [n])
        state[n] = 2
    for n in concepts:
        visit(n, [])

    qids = set()
    per_concept = {k: 0 for k in concepts}
    for i, q in enumerate(data["questions"]):
        qid = q.get("id")
        where = f"question {qid or i}"
        if not qid or not ID.match(qid):
            err(f"{where}: bad id")
        if qid in qids:
            err(f"duplicate question id {qid}")
        qids.add(qid)
        if q.get("concept") not in concepts:
            err(f"{where}: unknown concept {q.get('concept')!r}")
        else:
            per_concept[q["concept"]] += 1
        t = q.get("type")
        if t not in TYPES:
            err(f"{where}: type must be one of {sorted(TYPES)}")
            continue
        if not q.get("q"):
            err(f"{where}: missing prompt 'q'")
        if not q.get("explanation"):
            warn(f"{where}: no explanation")
        opts, ans = q.get("options"), q.get("answer")
        if t in ("mcq", "multi", "order"):
            if not isinstance(opts, list) or len(opts) < 2:
                err(f"{where}: needs >= 2 options")
                continue
            if len(set(map(str, opts))) != len(opts):
                err(f"{where}: duplicate options")
        if t == "mcq" and not (isinstance(ans, int) and 0 <= ans < len(opts)):
            err(f"{where}: mcq answer must be an index into options")
        if t == "multi" and not (isinstance(ans, list) and ans and all(isinstance(a, int) and 0 <= a < len(opts) for a in ans)):
            err(f"{where}: multi answer must be a non-empty list of option indexes")
        if t == "tf" and not isinstance(ans, bool):
            err(f"{where}: tf answer must be true/false")
        if t == "short" and not (isinstance(ans, list) and ans and all(isinstance(a, str) and a.strip() for a in ans)):
            err(f"{where}: short answer must be a list of accepted strings")
        if t == "order" and ans is not None:
            warn(f"{where}: order questions list options in the correct order; 'answer' is ignored")
        # the app compares an accepted answer by value only if it is a number with a "." decimal point
        if t == "short":
            for a in (ans if isinstance(ans, list) else []) + (q.get("answer_tr") if isinstance(q.get("answer_tr"), list) else []):
                if isinstance(a, str) and COMMA_NUM.match(a):
                    warn(f"{where}: short answer {a!r} is checked as text, not as a number; write it with '.' "
                         f"if it is a decimal (ignore this for a pair like a coordinate)")

    # translation fields (*_tr, in the explanation language) must line up with the originals
    for q in data["questions"]:
        where = f"question {q.get('id')}"
        if "options_tr" in q:
            if not isinstance(q["options_tr"], list) or len(q["options_tr"]) != len(q.get("options") or []):
                err(f"{where}: options_tr must have the same length/order as options")
        if "answer_tr" in q and not (isinstance(q["answer_tr"], list) and all(isinstance(a, str) for a in q["answer_tr"])):
            err(f"{where}: answer_tr must be a list of strings")
    for c in data["concepts"]:
        for f in ("steps", "key_points"):
            if f + "_tr" in c and not isinstance(c[f + "_tr"], list):
                err(f"concept {c.get('id')}: {f}_tr must be a list")

    # LaTeX checks: unbalanced $ and backslashes eaten by JSON ("\frac" written as "\f"+"rac" etc.)
    bad_ctrl = re.compile("[\x08\x0c\t\r]")
    eaten = re.compile(r"\n(?:abla|eq|u\b|ot|e\b|i\b|orm|ewline|exists|subseteq|leq|geq)")
    def walk(o, path):
        if isinstance(o, dict):
            for k, v in o.items():
                walk(v, f"{path}.{k}")
        elif isinstance(o, list):
            for i, v in enumerate(o):
                walk(v, f"{path}[{i}]")
        elif isinstance(o, str):
            if bad_ctrl.search(o):
                err(f"{path}: contains a tab/backspace/formfeed/CR character — a LaTeX backslash was probably not doubled in JSON (write \\\\frac, \\\\beta, \\\\theta, \\\\rho)")
            body = re.sub(r"\\\$", "", re.sub(r"```[\s\S]*?```", "", o))
            disp = body.count("$$")
            if disp % 2:
                err(f"{path}: unbalanced $$ (display math)")
            inline = re.sub(r"\$\$[\s\S]*?\$\$", "", body)
            if inline.count("$") % 2:
                err(f"{path}: unbalanced $ (inline math); write \\$ for a literal dollar")
            for m in re.finditer(r"\$([^$]*)\$", inline):
                if "\n" in m.group(1) or eaten.search(m.group(0)):
                    err(f"{path}: inline math contains a newline — probably \\n... (e.g. \\nabla) with a single backslash in JSON")
            if "|" in o:
                for m in table_problems(re.sub(r"\$[^$\n]*\$", "", re.sub(r"\$\$[\s\S]*?\$\$", "", body))):
                    warn(f"{path}: {m}")
    walk(data, "set")

    for cid, n in per_concept.items():
        if n == 0:
            warn(f"concept {cid}: no questions")

    return errors, warns


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(2)
    errors, warns = validate(sys.argv[1])
    for w in warns:
        print("warn :", w)
    for e in errors:
        print("ERROR:", e)
    try:
        data = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
        types = Counter(q.get("type") for q in data.get("questions", []))
        print(f"\n{len(data.get('chapters', []))} chapters, {len(data.get('concepts', []))} concepts, "
              f"{len(data.get('questions', []))} questions {dict(types)}, {len(data.get('glossary', []))} glossary entries")
    except Exception:
        pass
    print("OK" if not errors else f"{len(errors)} error(s)")
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
