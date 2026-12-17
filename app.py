"""Study Helper - a tiny local study app.

Run:  python app.py            (opens http://127.0.0.1:8765 in your browser)
      python app.py --port 9000 --no-browser

Study sets live in  sets/<set-id>/set.json  (plus optional images in sets/<set-id>/img/).
Progress is saved in  progress/<set-id>.json  next to this file.
Only the Python standard library is used.
"""
import argparse
import datetime
import json
import mimetypes
import os
import re
import sys
import threading
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"
SETS = ROOT / "sets"
PROGRESS = ROOT / "progress"
SAFE_ID = re.compile(r"^[A-Za-z0-9_\-]+$")

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("text/css", ".css")


def load_set(set_id):
    path = SETS / set_id / "set.json"
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def list_sets():
    out = []
    if not SETS.exists():
        return out
    for d in sorted(SETS.iterdir()):
        f = d / "set.json"
        if not (d.is_dir() and f.exists() and SAFE_ID.match(d.name)):
            continue
        try:
            data = load_set(d.name)
        except Exception as e:  # broken set: show it with the error instead of crashing
            out.append({"id": d.name, "title": d.name, "error": str(e)})
            continue
        prog = read_progress(d.name)
        out.append({
            "id": d.name,
            "title": data.get("title", d.name),
            "subject": data.get("subject", ""),
            "description": data.get("description", ""),
            "exam": data.get("exam", {}),
            "type": data.get("type"),
            "languages": data.get("languages", {}),
            "counts": {
                "chapters": len(data.get("chapters", [])),
                "concepts": len(data.get("concepts", [])),
                "questions": len(data.get("questions", [])),
            },
            "progress": summarize_progress(prog, data),
        })
    return out


def read_progress(set_id):
    f = PROGRESS / f"{set_id}.json"
    if f.exists():
        try:
            return json.loads(f.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {}


def write_progress(set_id, data):
    PROGRESS.mkdir(exist_ok=True)
    tmp = PROGRESS / f"{set_id}.json.tmp"
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, PROGRESS / f"{set_id}.json")


OVERALL = "@overall.json"  # '@' can't appear in a set id, so it never clashes with a set's progress file


def read_overall_streak():
    """Overall streak (days in a row with study in any set). First run: seeded from the best per-set streak
    that is still alive (last studied today or yesterday) - per-set files keep no day-by-day history."""
    f = PROGRESS / OVERALL
    if f.exists():
        try:
            return json.loads(f.read_text(encoding="utf-8"))
        except Exception:
            pass
    today = datetime.date.today()
    alive = {today.isoformat(), (today - datetime.timedelta(days=1)).isoformat()}
    best = {"count": 0, "last": None}
    if PROGRESS.exists():
        for pf in PROGRESS.glob("*.json"):
            if pf.name == OVERALL:
                continue
            try:
                st = json.loads(pf.read_text(encoding="utf-8")).get("streak") or {}
            except Exception:
                continue
            if st.get("last") in alive and st.get("count", 0) > best["count"]:
                best = {"count": st["count"], "last": st["last"]}
    write_overall_streak(best)
    return best


def write_overall_streak(data):
    PROGRESS.mkdir(exist_ok=True)
    tmp = PROGRESS / (OVERALL + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, PROGRESS / OVERALL)


def summarize_progress(prog, data):
    concepts = data.get("concepts", [])
    questions = data.get("questions", [])
    read = sum(1 for c in concepts if prog.get("concepts", {}).get(c["id"], {}).get("read"))
    cards = prog.get("cards", {})
    mastered = sum(1 for q in questions if cards.get(q["id"], {}).get("box", 0) >= 3)
    return {"read": read, "mastered": mastered, "streak": prog.get("streak", {}).get("count", 0)}


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):  # keep the console quiet
        pass

    def _json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _file(self, path: Path):
        if not path.is_file():
            return self._json({"error": "not found"}, 404)
        ctype = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        body = path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", ctype + ("; charset=utf-8" if ctype.startswith("text") or "javascript" in ctype else ""))
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parts = [unquote(p) for p in urlparse(self.path).path.split("/") if p]
        if not parts:
            return self._file(WEB / "index.html")
        if parts[0] == "api":
            if parts[1:] == ["sets"]:
                return self._json(list_sets())
            if parts[1:] == ["streak"]:
                return self._json(read_overall_streak())
            if len(parts) == 3 and parts[1] == "sets" and SAFE_ID.match(parts[2]):
                try:
                    return self._json(load_set(parts[2]))
                except FileNotFoundError:
                    return self._json({"error": "set not found"}, 404)
                except json.JSONDecodeError as e:
                    return self._json({"error": f"set.json is not valid JSON: {e}"}, 500)
            if len(parts) == 3 and parts[1] == "progress" and SAFE_ID.match(parts[2]):
                return self._json(read_progress(parts[2]))
            return self._json({"error": "unknown endpoint"}, 404)
        if parts[0] == "sets" and len(parts) >= 3 and SAFE_ID.match(parts[1]):
            base = (SETS / parts[1]).resolve()
            target = (base / Path(*parts[2:])).resolve()
            if base in target.parents:
                return self._file(target)
            return self._json({"error": "forbidden"}, 403)
        if parts[0] == "web":
            target = (WEB / Path(*parts[1:])).resolve()
            if WEB.resolve() in target.parents:
                return self._file(target)
        return self._json({"error": "not found"}, 404)

    def do_POST(self):
        parts = [p for p in urlparse(self.path).path.split("/") if p]
        if parts == ["api", "streak"]:
            length = int(self.headers.get("Content-Length", 0))
            try:
                data = json.loads(self.rfile.read(length).decode("utf-8"))
                data = {"count": int(data.get("count", 0)), "last": data.get("last")}
            except Exception:
                return self._json({"error": "bad json"}, 400)
            write_overall_streak(data)
            return self._json({"ok": True})
        if len(parts) == 3 and parts[:2] == ["api", "progress"] and SAFE_ID.match(parts[2]):
            length = int(self.headers.get("Content-Length", 0))
            try:
                data = json.loads(self.rfile.read(length).decode("utf-8"))
            except Exception:
                return self._json({"error": "bad json"}, 400)
            write_progress(parts[2], data)
            return self._json({"ok": True})
        return self._json({"error": "unknown endpoint"}, 404)


def main():
    ap = argparse.ArgumentParser(description="Local study app")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--no-browser", action="store_true")
    args = ap.parse_args()
    SETS.mkdir(exist_ok=True)
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    url = f"http://127.0.0.1:{args.port}/"
    print(f"Study Helper running at {url}  (Ctrl+C to stop)")
    for s in list_sets():
        flag = f"  !! {s['error']}" if "error" in s else ""
        print(f"  set: {s['id']}{flag}")
    if not args.no_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nbye")
        sys.exit(0)


if __name__ == "__main__":
    main()
