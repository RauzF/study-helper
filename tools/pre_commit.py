"""Pre-commit checks for the repo rules that a script can verify (see CLAUDE.md).

Run by git through .githooks/pre-commit; enable once per clone with:
    git config core.hooksPath .githooks
Can also be run by hand: python tools/pre_commit.py

Errors block the commit; warnings only print. Stdlib only.
"""
import io
import re
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKILL = "theory-study-sets.skill"
SKILL_VALIDATOR = "theory-study-sets/scripts/validate_set.py"
LOCAL_MODULES = {"validate_set", "migrate_lang_fields", "pre_commit", "app"}

errors, warnings = [], []


def git(*args, binary=False):
    out = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, check=False).stdout
    return out if binary else out.decode("utf-8", "replace")


def staged():
    """{path: status letter} of staged changes (renames count as added)."""
    files = {}
    parts = git("diff", "--cached", "--name-status", "-z").split("\0")
    i = 0
    while i < len(parts) and parts[i]:
        status = parts[i][0]
        if status in "RC":
            files[parts[i + 2]] = "A"
            i += 3
        else:
            files[parts[i + 1]] = status
            i += 2
    return files


def added_lines(path):
    diff = git("diff", "--cached", "-U0", "--", path)
    return [l[1:] for l in diff.splitlines() if l.startswith("+") and not l.startswith("+++")]


def check_personal(files):
    """No e-mail of the committer and no home-folder paths with a user name."""
    email = git("config", "user.email").strip()
    home_name = Path.home().name
    name = r"(?!Public\b|<)[\w.-]+"
    pats = [re.compile(rf"[A-Za-z]:[\\/]+Users[\\/]+{name}", re.I),
            re.compile(rf"/(?:[a-z]/)?Users/{name}"),
            re.compile(rf"/home/{name}")]
    for path, st in files.items():
        if st == "D":
            continue
        for n, line in enumerate(added_lines(path), 1):
            hit = (email and email.lower() in line.lower()) or any(p.search(line) for p in pats) \
                or (len(home_name) > 3 and re.search(rf"\b{re.escape(home_name)}\b", line))
            if hit:
                errors.append(f"{path}: added line looks like a personal detail (e-mail / home path): "
                              f"{line.strip()[:90]}")


def check_offline(files):
    """web/ must not load anything from the network (no CDN)."""
    pat = re.compile(r"""(src|href)\s*=\s*["']?(https?:)?//|@import\s+(url\()?["']?(https?:)?//|"""
                     r"""(from|import\()\s*["'](https?:)?//|fetch\(\s*["'`]https?://""", re.I)
    for path, st in files.items():
        if st != "D" and path.startswith("web/") and not path.startswith("web/vendor/") \
                and path.endswith((".html", ".js", ".css")):
            for line in added_lines(path):
                if pat.search(line):
                    errors.append(f"{path}: loads something from the network (the app must work offline; "
                                  f"vendor it under web/vendor/): {line.strip()[:90]}")


def check_stdlib(files):
    """Python files may import only the standard library (and the repo's own modules)."""
    std = set(sys.stdlib_module_names) | LOCAL_MODULES | {"__future__"}
    pat = re.compile(r"^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w., ]+))")
    for path, st in files.items():
        if st == "D" or not path.endswith(".py"):
            continue
        for line in added_lines(path):
            m = pat.match(line)
            if not m:
                continue
            names = [m.group(1)] if m.group(1) else [n.split(" as ")[0] for n in m.group(2).split(",")]
            for name in names:
                top = name.strip().split(".")[0]
                if top and top not in std:
                    errors.append(f"{path}: imports '{top}', which is not in the Python standard library")


def check_sets(files):
    """Every staged set.json must validate with 0 errors."""
    for path in files:
        if re.fullmatch(r"sets/[^/]+/set\.json", path) and files[path] != "D":
            r = subprocess.run([sys.executable, str(ROOT / "tools/validate_set.py"), str(ROOT / path)],
                               capture_output=True, text=True, encoding="utf-8", errors="replace")
            if r.returncode != 0:
                errors.append(f"{path}: validate_set.py reports errors:\n" + r.stdout.strip())


def check_skill_copy(files):
    """tools/validate_set.py and the skill's scripts/validate_set.py must stay identical."""
    if "tools/validate_set.py" not in files and SKILL not in files:
        return
    tool = git("show", ":tools/validate_set.py", binary=True).replace(b"\r\n", b"\n")
    try:
        with zipfile.ZipFile(io.BytesIO(git("show", f":{SKILL}", binary=True))) as z:
            copy = z.read(SKILL_VALIDATOR).replace(b"\r\n", b"\n")
    except (zipfile.BadZipFile, KeyError):
        errors.append(f"{SKILL}: can't read {SKILL_VALIDATOR} from it")
        return
    if tool != copy:
        errors.append(f"tools/validate_set.py differs from {SKILL_VALIDATOR} in {SKILL}: "
                      "copy it into the skill, rebuild the .skill and stage it")


def check_docs(files):
    """The 'also update' table in CLAUDE.md, as far as a script can tell."""
    new = [p for p, st in files.items() if st == "A"]
    if any(p.startswith("tools/") for p in new) and "README.md" not in files:
        errors.append("new file in tools/: add it to the README 'Files' list")
    if any(p.startswith("web/vendor/") for p in new) and "README.md" not in files:
        errors.append("new library in web/vendor/: name it and its license file in the README 'License' section")
    if "app.py" in files and "add_argument" in "".join(added_lines("app.py")) and "README.md" not in files:
        errors.append("new app.py option: add it to the README 'Run' section")
    ui = [p for p in files if p.startswith("web/") and not p.startswith("web/vendor/")]
    if ui and "USER-GUIDE.md" not in files:
        warnings.append(f"{', '.join(ui)} changed without USER-GUIDE.md: fine for bug fixes, refactors and "
                        "style tweaks; anything users can see needs its view's section updated")
    if "theory-study-sets.skill" in files and "tools/validate_set.py" not in files:
        warnings.append("the .skill changed: if its own text changed, remind the user to save it in Claude again")


def main():
    files = staged()
    if not files:
        return 0
    for check in (check_personal, check_offline, check_stdlib, check_sets, check_skill_copy, check_docs):
        check(files)
    for w in warnings:
        print(f"pre-commit warning: {w}")
    for e in errors:
        print(f"pre-commit ERROR: {e}")
    if errors:
        print(f"\n{len(errors)} error(s): commit blocked. Fix them (see CLAUDE.md) and commit again.")
        return 1
    return 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main())
