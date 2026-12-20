/* Study Helper front end. Plain JS, no build step.
   Routes: #/  (set list)   #/<setId>/<view>[/<arg>/<more…>]
   Views: learn[/<conceptId>], map[/<chapterId|all>/<conceptId>], quiz[/run|/results], cards, duel, glossary.
   Each view is called as view(arg, rest, snap); snap = the remembered state of this history entry (see route()). */
"use strict";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const main = $("#main");
const S = { sets: [], set: null, setId: null, prog: null, overall: null, byId: {}, qByConcept: {}, saveTimer: null };

/* ---------- helpers ---------- */
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
// markdown-lite: **bold**, *italic*, `code`, ``` blocks, "- " / "1. " lists, blank-line paragraphs, [[concept-id]] links
function md(src) {
  if (!src) return "";
  const blocks = [];
  let s = String(src).replace(/```([\s\S]*?)```/g, (_, code) => { blocks.push(code.replace(/^\n/, "")); return `\u0000${blocks.length - 1}\u0000`; });
  // math: $$display$$ and $inline$ (\$ = literal dollar); rendered with KaTeX after the markdown pass
  const maths = [];
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, t) => { maths.push([t, true]); return `\u0001${maths.length - 1}\u0001`; })
       .replace(/(^|[^\\])\$([^\n$]+?)\$/g, (_, pre, t) => { maths.push([t, false]); return `${pre}\u0001${maths.length - 1}\u0001`; })
       .replace(/\\\$/g, "$");
  s = esc(s);
  const inline = t => t
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
    .replace(/\[\[([A-Za-z0-9_\-]+)(?:\|([^\]]+))?\]\]/g, (_, id, label) => {
      const c = S.byId[id];
      return `<a href="#/${S.setId}/learn/${id}">${label || (c ? esc(plain(T(c))) : id)}</a>`;
    });
  const out = [];
  for (const para of s.split(/\n\s*\n/)) {
    const lines = para.split("\n").filter(l => l.trim() !== "");
    let list = null, text = [];
    const flushText = () => { if (text.length) { out.push(`<p>${inline(text.join("<br>"))}</p>`); text = []; } };
    const flushList = () => { if (list) { out.push(`<${list.tag}>${list.items.join("")}</${list.tag}>`); list = null; } };
    for (let li = 0; li < lines.length; li++) {
      const l = lines[li];
      // table: a "| a | b |" row followed by a "|---|:--:|" separator; rows run until a line not starting with "|"
      if (/^\s*\|/.test(l) && li + 1 < lines.length && isTableSep(lines[li + 1])) {
        flushText(); flushList();
        const align = tableCells(lines[li + 1]).map(c => /^:-+:$/.test(c) ? "center" : /-:$/.test(c) ? "right" : "");
        const cell = (tag, c, i) => `<${tag}${align[i] ? ` style="text-align:${align[i]}"` : ""}>${inline(c)}</${tag}>`;
        const head = tableCells(l);
        let rows = "";
        for (li += 2; li < lines.length && /^\s*\|/.test(lines[li]); li++)
          rows += `<tr>${head.map((_, i) => cell("td", tableCells(lines[li])[i] || "", i)).join("")}</tr>`;
        li--;
        out.push(`<div class="mdt"><table><thead><tr>${head.map((c, i) => cell("th", c, i)).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`);
        continue;
      }
      const blk = l.trim().match(/^\u0000(\d+)\u0000$/);
      const ul = l.match(/^(\s*)[-•]\s+(.*)$/), ol = l.match(/^(\s*)\d+[.)]\s+(.*)$/);
      if (blk) { flushText(); flushList(); out.push(`<pre><code>${esc(blocks[+blk[1]])}</code></pre>`); continue; }
      const m = ul || ol;
      if (m) {
        flushText();
        const tag = ul ? "ul" : "ol", sub = m[1].length >= 2;
        if (!list || (list.tag !== tag && !sub)) { flushList(); list = { tag, items: [] }; }
        list.items.push(`<li${sub ? ' class="sub"' : ""}>${inline(m[2])}</li>`);
      } else { flushList(); text.push(l); }
    }
    flushText(); flushList();
  }
  return out.join("").replace(/\u0000(\d+)\u0000/g, (_, i) => `<pre><code>${esc(blocks[+i])}</code></pre>`)
    .replace(/\u0001(\d+)\u0001/g, (_, i) => tex(...maths[+i]));
}
// markdown table helpers ("|" inside $math$ is safe: math is swapped out before this runs; "\|" = literal bar)
function tableCells(l) {
  return l.trim().replace(/^\|/, "").replace(/(^|[^\\])\|$/, "$1").split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, "|"));
}
function isTableSep(l) { return /^\s*\|/.test(l) && tableCells(l).every(c => /^:?-{2,}:?$/.test(c)); }
function tex(t, display) {
  if (window.katex) {
    try { return katex.renderToString(t, { displayMode: display, throwOnError: false, output: "html", strict: false }); } catch (e) {}
  }
  return `<code>${esc(t)}</code>`;
}
// inline markdown (no wrapping <p>)
function mdi(s) { return md(s).replace(/^<p>|<\/p>$/g, ""); }
// plain text for places that can't hold HTML (SVG labels, tooltips)
function plain(s) { return String(s ?? "").replace(/\$+/g, "").replace(/\\(?:mathbf|mathrm|text|operatorname)\{([^}]*)\}/g, "$1").replace(/\\/g, ""); }

/* ---------- set kind & languages ---------- */
// languages: material = terms/definitions/questions (source or exam language); explanations = explanation text.
// Translations of material fields into the explanation language live in *_tr fields (term_tr, q_tr, title_tr, …).
// Legacy sets used "questions" instead of "material". Sets without `languages` are English.
function setLangs(d = S.set) {
  const l = d?.languages || {};
  return { mat: l.material || l.questions || "en", exp: l.explanations || "en" };
}
// type: "university" (exam prep) or "self-study"; legacy sets without it are inferred
function setType(d = S.set) {
  if (d?.type) return d.type;
  return setLangs(d).mat === "en" && !d?.exam?.date ? "self-study" : "university";
}
const UNI = () => setType() === "university";
const LBL = () => UNI()
  ? { key: "Remember for the test", trap: "Exam trap", note: "Source is unclear here" }
  : { key: "Key points", trap: "Common mistake", note: "Note" };
// the language switch exists only when material and explanations differ
function hasSwitch() { const { mat, exp } = setLangs(); return !!S.set && mat !== exp; }
/* language mode: "both" (material + translation line), "mat" (material only), "tr" (translation = explanation language).
   Old progress files stored "sr" / "en" (and before that showEn: false); openSet() maps them. */
function L() {
  if (!hasSwitch()) return "mat";
  const st = settings();
  return { sr: "mat", en: "tr" }[st.lang] || st.lang || (st.showEn === false ? "mat" : "both");
}
const TR = () => L() === "tr";
// show the small translation lines (translated term under the original, chapter title_tr, …)? Not in "material only"
// mode, which is for practising like the real test. Sets without a switch have no *_tr fields to show.
const showTr = () => L() === "both" || !hasSwitch();
function trf(o, f) { return TR() && o[f + "_tr"] != null && o[f + "_tr"] !== "" ? o[f + "_tr"] : o[f]; }
function T(c) { return TR() ? (c.term_tr || c.term) : c.term; }          // concept name in current language
function chT(ch) { return TR() ? (ch?.title_tr || ch?.title || "") : (ch?.title || ""); }
// optional chapter sections ("Backend", "Tests", …): chapters with the same `section` are grouped, in first-appearance order
function secT(ch) { return TR() ? (ch?.section_tr || ch?.section || "") : (ch?.section || ""); }
function sectionsOf(set) {
  if (!set.chapters.some(ch => ch.section)) return [];
  const out = [];
  for (const ch of set.chapters) {
    const key = ch.section || "";
    let s = out.find(x => x.key === key);
    if (!s) out.push(s = { key, title: secT(ch) || "Other", chapters: [] });
    s.chapters.push(ch);
  }
  return out;
}
// language names from a code, via the browser (no list to maintain): langName("sr") = "Serbian", nativeName("sr") = "Srpski"
function langName(code) { try { return new Intl.DisplayNames(["en"], { type: "language" }).of(code) || code.toUpperCase(); } catch (e) { return code.toUpperCase(); } }
function nativeName(code) {
  const loc = ["sr", "bs"].includes(code) ? code + "-Latn" : code;   // Latin script, as the sets are written
  try { const n = new Intl.DisplayNames([loc], { type: "language" }).of(code); return n ? n[0].toLocaleUpperCase(loc) + n.slice(1) : code.toUpperCase(); }
  catch (e) { return code.toUpperCase(); }
}
// True/False words: the set's own pair wins (`tf_words` in the material language, `tf_words_tr` in the explanation
// language), then this table (by primary language code), then English. Missing languages: add them here or give the set the pair.
const TF_WORDS = {
  en: ["True", "False"], sr: ["Tačno", "Netačno"], hr: ["Točno", "Netočno"], bs: ["Tačno", "Netačno"], sl: ["Pravilno", "Napačno"],
  mk: ["Точно", "Неточно"], bg: ["Вярно", "Невярно"], ru: ["Верно", "Неверно"], uk: ["Правильно", "Неправильно"],
  pl: ["Prawda", "Fałsz"], cs: ["Pravda", "Nepravda"], sk: ["Pravda", "Nepravda"], hu: ["Igaz", "Hamis"], ro: ["Adevărat", "Fals"],
  de: ["Wahr", "Falsch"], nl: ["Waar", "Onwaar"], fr: ["Vrai", "Faux"], es: ["Verdadero", "Falso"], it: ["Vero", "Falso"],
  pt: ["Verdadeiro", "Falso"], sv: ["Sant", "Falskt"], da: ["Sand", "Falsk"], nb: ["Sant", "Usant"], no: ["Sant", "Usant"],
  fi: ["Tosi", "Epätosi"], el: ["Σωστό", "Λάθος"], tr: ["Doğru", "Yanlış"], sq: ["E vërtetë", "E gabuar"],
};
function TF(v) {
  const pair = (k, code) => Array.isArray(S.set?.[k]) && S.set[k].length === 2 ? S.set[k] : TF_WORDS[code.split("-")[0]] || TF_WORDS.en;
  const { mat, exp } = setLangs(), m = pair("tf_words", mat)[v ? 0 : 1], t = pair("tf_words_tr", exp)[v ? 0 : 1];
  return L() === "tr" ? t : L() === "mat" || m === t ? m : `${m} / ${t}`;
}
// localized view of a concept
function cv(c) {
  if (!TR()) return showTr() ? c : { ...c, term_tr: null };
  const o = { ...c, term: T(c), term_tr: null };
  for (const f of ["definition", "explanation", "formula", "steps", "key_points", "example", "pitfall", "ambiguity"]) o[f] = trf(c, f);
  o.figures = (c.figures || []).map(f => ({ ...f, caption: trf(f, "caption") }));
  o.confused_with = (c.confused_with || []).map(v => ({ ...v, difference: trf(v, "difference") }));
  return o;
}
// localized view of a question (accepted short answers always include both languages)
function qv(q) {
  const o = { ...q };
  if (q.type === "short") o.answer = [...(q.answer || []), ...(q.answer_tr || [])];
  if (TR()) {
    o.q = q.q_tr || q.q; o.q_tr = null;
    if (q.options_tr) o.options = q.options_tr;
    o.explanation = trf(q, "explanation");
  } else if (!showTr()) o.q_tr = null;
  return o;
}
function shuffle(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
/* Reusable help popover: helpHTML(body) gives an ⓘ button + popover. Opens on hover and focus,
   a click pins/unpins it, Esc or a click outside closes it. Handlers are delegated (initHelp, once). */
function helpHTML(body, label = "How this works") {
  return `<span class="help"><button type="button" class="help-btn" aria-label="${esc(label)}" aria-expanded="false">ⓘ</button><span class="help-pop" role="note" hidden>${body}</span></span>`;
}
function initHelp() {
  const show = (h, open) => {
    const p = h.querySelector(".help-pop");
    p.hidden = !open;
    h.querySelector(".help-btn").setAttribute("aria-expanded", open);
    if (open) { // keep it inside the window on narrow screens
      p.style.left = "0px";
      const over = p.getBoundingClientRect().right - (document.documentElement.clientWidth - 8);
      if (over > 0) p.style.left = -over + "px";
    }
    if (!open) h.dataset.pinned = "";
  };
  const closeAll = except => $$(".help").forEach(h => h !== except && !h.querySelector(".help-pop").hidden && show(h, false));
  const keep = (h, to) => h.dataset.pinned === "1" || h.contains(to) || h.contains(document.activeElement);
  document.addEventListener("mouseover", e => { const h = e.target.closest?.(".help"); if (h) { closeAll(h); show(h, true); } });
  document.addEventListener("mouseout", e => { const h = e.target.closest?.(".help"); if (h && !keep(h, e.relatedTarget)) show(h, false); });
  document.addEventListener("focusin", e => { const h = e.target.closest?.(".help"); if (h) { closeAll(h); show(h, true); } });
  document.addEventListener("focusout", e => { const h = e.target.closest?.(".help"); if (h && h.dataset.pinned !== "1" && !h.contains(e.relatedTarget)) show(h, false); });
  document.addEventListener("click", e => {
    const btn = e.target.closest?.(".help-btn"), h = e.target.closest?.(".help");
    if (btn) { const pin = h.dataset.pinned !== "1"; show(h, pin); h.dataset.pinned = pin ? "1" : ""; }
    closeAll(h);
  });
  window.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    const open = $$(".help").filter(h => !h.querySelector(".help-pop").hidden);
    if (!open.length) return;
    open.forEach(h => show(h, false)); e.stopPropagation();
  }, true);
}
function toast(msg, ms = 1800) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(t._h); t._h = setTimeout(() => t.hidden = true, ms); }
// lenient comparison form for search and short answers: lower case, no diacritics, letters/digits of ANY script kept
const FOLD = { "đ": "dj", "ß": "ss", "æ": "ae", "œ": "oe", "ø": "o", "ł": "l", "þ": "th", "ı": "i" };
function norm(s) {
  return String(s).toLowerCase()
    .replace(/[đßæœøłþı]/g, ch => FOLD[ch]).normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}+#]+/gu, " ").trim().replace(/\s+/g, " ");
}
function lev(a, b) {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
// a number as typed: 0.25, 0,25, -3, 1/4, 25% → candidate values with their decimals (Infinity = exact)
const NUM_RE = /[-−+]?\d+(?:[.,]\d+)?(?:\s*\/\s*\d+(?:[.,]\d+)?)?\s*%?/g;
function parseNum(t) {
  t = t.replace(/\s+/g, "").replace("−", "-");
  const pct = t.endsWith("%"); if (pct) t = t.slice(0, -1);
  const dec = s => (s.split(".")[1] || "").length;
  let v, d, sig;
  const [p, q] = t.replace(/,/g, ".").split("/");
  if (q !== undefined) { v = +p / +q; d = Infinity; sig = Infinity; if (!isFinite(v)) return null; }
  else { v = +p; d = dec(p); sig = p.replace(/[-+.]/g, "").replace(/^0+/, "").length; }
  if (isNaN(v)) return null;
  const c = [{ v, d, sig }];
  if (pct) c.unshift({ v: v / 100, d: d + 2, sig });
  return c;
}
// the number the user answered: the one after the last "=", else the only number in the answer
function answerNum(input) {
  const tail = input.includes("=") ? input.slice(input.lastIndexOf("=") + 1) : input;
  const nums = tail.match(NUM_RE) || [];
  return nums.length === 1 ? parseNum(nums[0]) : null;
}
// numeric answers compare by value: 0.2500 = 0.25 = 1/4 = 25%; sign matters, no typo tolerance.
// Rounding counts both ways: the user may round the accepted value (0.13 for 0.125: ≥ 2 significant
// digits and at least min(accepted decimals, 2) decimals), and may give more decimals than a rounded
// accepted decimal (0.3333 for 0.33). Integer answers are exact.
function numMatch(input, acc) {
  const us = answerNum(input), as = parseNum(acc);
  if (!us || !as) return false;
  const near = (a, b, d) => Math.abs(a - b) <= (d === Infinity ? 1e-9 * Math.max(1, Math.abs(b)) : 0.5 * 10 ** -d + 1e-12);
  return us.some(u => as.some(a => near(u.v, a.v, Infinity)
    || (u.sig >= 2 && u.d >= Math.min(a.d, 2) && near(a.v, u.v, u.d))
    || (a.d >= 1 && a.d !== Infinity && near(u.v, a.v, a.d))));
}
// an accepted answer counts as a number only with a "." decimal point ("0,0" may be a coordinate);
// the user may type either 0.25 or 0,25
const isNum = s => /^\s*[-−+]?\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?\s*%?\s*$/.test(s);
// short answer check: numbers by value; text exact / contained as whole words / small typo
function checkShort(input, accepted) {
  const x = norm(input); if (!x) return false;
  return accepted.some(a => {
    if (isNum(String(a))) return numMatch(String(input), String(a));
    const y = norm(a); if (!y) return false;
    if (x === y) return true;
    if ((" " + x + " ").includes(" " + y + " ")) return true;
    // no typo tolerance when the answer holds digits: O(n^2) must not pass for O(n^3)
    const tol = /\d/.test(y) ? 0 : y.length <= 4 ? 0 : y.length <= 8 ? 1 : 2;
    return lev(x, y) <= tol;
  });
}

/* ---------- progress ---------- */
function P() { return S.prog; }
function saveProgress() {
  clearTimeout(S.saveTimer);
  S.saveTimer = setTimeout(() => {
    fetch(`/api/progress/${S.setId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(S.prog) })
      .catch(() => toast("Could not save progress (is app.py still running?)"));
  }, 300);
}
// streaks: per set (progress/<set>.json) and overall across all sets (progress/@overall.json via /api/streak)
function yesterday() { const y = new Date(); y.setDate(y.getDate() - 1); return `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, "0")}-${String(y.getDate()).padStart(2, "0")}`; }
function bump(st) { const t = today(); if (st.last === t) return false; st.count = st.last === yesterday() ? st.count + 1 : 1; st.last = t; return true; }
function alive(st) { return !!st && !!st.count && (st.last === today() || st.last === yesterday()); }
function touchStreak() {
  bump(P().streak || (P().streak = { count: 0, last: null }));
  const o = S.overall || (S.overall = { count: 0, last: null });
  if (bump(o)) fetch("/api/streak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(o) }).catch(() => {});
  renderStreak();
}
async function loadOverall() {
  try { S.overall = await (await fetch("/api/streak")).json(); } catch (e) { S.overall = null; }
  renderStreak();
}
function renderStreak() {
  const days = n => `${n} day${n > 1 ? "s" : ""}`;
  const o = S.overall, el = $("#streak");
  if (alive(o)) { el.hidden = false; el.textContent = `🔥 ${days(o.count)}`; } else el.hidden = true;
}
// Leitner boxes 0..5: 0 = new. Intervals (minutes) until the card is due again.
const INTERVALS = [0, 5, 30, 60 * 12, 60 * 24 * 2, 60 * 24 * 5];
// Display names for the boxes; only labels, progress still stores the box number.
const BOXES = [
  { name: "New", meaning: "cards you haven't studied yet" },
  { name: "Again soon", meaning: "new to you, or you missed these last time" },
  { name: "Learning", meaning: "you knew these 2 times in a row" },
  { name: "Familiar", meaning: "you knew these 3 times in a row" },
  { name: "Solid", meaning: "you knew these 4 times in a row" },
  { name: "Mastered", meaning: "you knew these 5 times or more in a row" },
];
function fmtInterval(m) {
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${+(m / 60).toFixed(1)} h`;
  const d = +(m / 1440).toFixed(1); return `${d} day${d === 1 ? "" : "s"}`;
}
const boxSub = i => i ? `every ${fmtInterval(INTERVALS[i])}` : "not seen yet";
const boxTip = i => `${BOXES[i].name} — ${BOXES[i].meaning}` + (i ? `; next review ${fmtInterval(INTERVALS[i])} after the last one` : "");
function card(key) { const c = P().cards || (P().cards = {}); return c[key] || (c[key] = { box: 0, due: 0, right: 0, wrong: 0 }); }
function grade(key, result) { // result: "right" | "wrong" | "hard"
  const c = card(key);
  if (result === "right") { c.box = Math.min(5, c.box + 1); c.right++; }
  else if (result === "wrong") { c.box = 1; c.wrong++; }
  else { c.box = Math.max(1, c.box); }
  c.due = Date.now() + INTERVALS[c.box] * 60000;
  c.last = Date.now();
  touchStreak(); saveProgress();
}
function isRead(id) { return !!P().concepts?.[id]?.read; }
function setRead(id, v) { (P().concepts || (P().concepts = {}))[id] = { read: v }; touchStreak(); saveProgress(); }
function logRun(mode, score, total) { (P().history || (P().history = [])).push({ t: Date.now(), mode, score, total }); saveProgress(); }
function settings() { return P()?.settings || {}; }

/* ---------- loading & routing ---------- */
async function loadSets() { S.sets = await (await fetch("/api/sets")).json(); }
async function openSet(id) {
  if (S.setId === id && S.set) return true;
  const r = await fetch(`/api/sets/${id}`);
  const data = await r.json();
  if (!r.ok) { main.innerHTML = `<div class="panel"><h2>Could not load set “${esc(id)}”</h2><p>${esc(data.error)}</p></div>`; return false; }
  S.set = data; S.setId = id;
  S.prog = await (await fetch(`/api/progress/${id}`)).json();
  const st = S.prog?.settings;   // old language modes: "sr" (material only) / "en" (translation), or showEn: false
  if (st && (st.lang === "sr" || st.lang === "en" || (!st.lang && st.showEn === false))) { st.lang = st.lang === "en" ? "tr" : "mat"; delete st.showEn; }
  S.byId = {}; S.qByConcept = {};
  data.concepts.forEach((c, i) => { c._i = i; S.byId[c.id] = c; });
  S.qById = {};
  data.questions.forEach(q => { S.qById[q.id] = q; (S.qByConcept[q.concept] || (S.qByConcept[q.concept] = [])).push(q); });
  S.chapters = Object.fromEntries(data.chapters.map(c => [c.id, c]));
  syncLang();
  renderStreak();
  return true;
}
/* Remembered page state: every history entry gets a key (history.state.key). When route() leaves an entry it stores
   a snapshot {scroll, view}: view = S.viewState?.(), JSON-safe state a view may offer. Coming back to the entry
   (Back/Forward, reload, language switch) passes the snapshot to the view, which restores itself. Snapshots live in
   memory + sessionStorage (this tab only), the last 50 entries. */
const SNAPS = new Map(), SNAP_MAX = 50;
function snapGet(key) {
  let s = SNAPS.get(key);
  if (s == null) try { s = sessionStorage.getItem("sh:snap:" + key); } catch (e) {}
  if (s == null) return null;
  try { return JSON.parse(s); } catch (e) { return null; }
}
function snapPut(key, v) {
  const s = JSON.stringify(v);
  SNAPS.delete(key); SNAPS.set(key, s);
  let keys = [];
  try { keys = JSON.parse(sessionStorage.getItem("sh:snapkeys") || "[]").filter(k => k !== key); } catch (e) {}
  keys.push(key);
  while (keys.length > SNAP_MAX) { const old = keys.shift(); SNAPS.delete(old); try { sessionStorage.removeItem("sh:snap:" + old); } catch (e) {} }
  try { sessionStorage.setItem("sh:snapkeys", JSON.stringify(keys)); sessionStorage.setItem("sh:snap:" + key, s); } catch (e) {}
}
function saveSnap() {
  if (!S.curKey) return;
  let view = null;
  try { view = S.viewState?.() ?? null; } catch (e) { console.error(e); }
  snapPut(S.curKey, { scroll: $("#scroller").scrollTop, view });
}
// change the URL of the current history entry (map chapter, quiz results) without a new entry or a re-render
function replaceHash(hash) { history.replaceState(history.state, "", hash); }
async function route() {
  closePeek();
  saveSnap();
  S.leave?.(); S.leave = null; S.viewState = null; S.onRead = null;
  if (!history.state?.key) history.replaceState({ ...(history.state || {}), key: Date.now().toString(36) + Math.random().toString(36).slice(2, 7) }, "");
  S.curKey = history.state.key;
  const snap = snapGet(S.curKey);
  const [setId, view = "learn", arg, ...rest] = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  const sc = $("#scroller");
  if (!snap) sc.scrollTop = 0;
  document.onkeydown = null;
  if (!setId) {
    S.set = null; S.setId = null; $("#tabs").hidden = true; $("#lang").hidden = true; $("#langHelp").hidden = true; $("#setTitle").textContent = ""; renderStreak();
    await loadSets(); viewHome();
  } else {
    if (!(await openSet(setId))) return;
    $("#tabs").hidden = false;
    $("#setTitle").textContent = TR() ? (S.set.title_tr || S.set.title) : S.set.title;
    syncLang();
    $$("#tabs a").forEach(a => { a.href = `#/${setId}/${a.dataset.v}`; a.classList.toggle("on", a.dataset.v === view); });
    ({ learn: viewLearn, map: viewMap, quiz: viewQuiz, cards: viewCards, duel: viewDuel, glossary: viewGlossary }[view] || viewLearn)(arg, rest, snap);
  }
  if (snap) sc.scrollTop = snap.scroll || 0;
}
window.addEventListener("hashchange", route);
// a reload keeps the page state too (e.g. the answers of a running quiz)
window.addEventListener("pagehide", saveSnap);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") saveSnap(); });

/* ---------- peek drawer: a concept in a panel over the current page ----------
   Links with data-peek="<conceptId>" open it (they keep their href, so Ctrl/Shift/middle-click still open a tab).
   Links inside the drawer add a step to its own history (← walks back). It never changes the URL. */
const PK = { stack: [], prevFocus: null, ctx: null, path: null };
const peekOpen = () => !!$("#peek") && !$("#peek").hidden;
/* opts.ctx.reroot(id): opened from the map → extra "Show its prerequisites" button.
   opts.path: concept ids to step through (learning path): "Step i / n" with Previous / Next. */
function openPeek(id, push, opts) {
  if (!S.byId[id]) return;
  let d = $("#peek");
  if (!d) {
    d = document.createElement("div"); d.id = "peek"; d.hidden = true;
    d.innerHTML = `<div class="peek-dim"></div><aside class="peek-panel" role="dialog" aria-modal="true" aria-label="Concept" tabindex="-1"><div class="peek-head"></div><div class="peek-body"></div></aside>`;
    document.body.appendChild(d);
    $(".peek-dim", d).onclick = closePeek;
  }
  if (d.hidden) PK.prevFocus = document.activeElement;
  if (!push || d.hidden) { PK.stack = []; PK.ctx = opts?.ctx || null; PK.path = opts?.path ? { ids: opts.path, i: 0 } : null; }
  if (PK.stack[PK.stack.length - 1] !== id) PK.stack.push(id);
  d.hidden = false;
  renderPeek();
  $(".peek-panel", d).focus({ preventScroll: true });
}
function closePeek() {
  const d = $("#peek");
  if (!d || d.hidden) return;
  d.hidden = true; PK.stack = []; PK.ctx = PK.path = null; $(".peek-body", d).innerHTML = "";
  const f = PK.prevFocus; PK.prevFocus = null;
  if (f && document.contains(f)) f.focus?.({ preventScroll: true });
}
function renderPeek(keepScroll) {
  const d = $("#peek"), panel = $(".peek-panel", d), id = PK.stack[PK.stack.length - 1];
  const c = cv(S.byId[id]), ch = S.chapters[c.chapter], read = isRead(id);
  $(".peek-head", d).innerHTML = `<div class="peek-top">
      ${PK.stack.length > 1 ? `<button class="btn icon" id="pkback" title="Back to ${esc(plain(T(S.byId[PK.stack[PK.stack.length - 2]])))}" aria-label="Back">←</button>` : ""}
      <div class="peek-title"><div class="small muted">${esc(chT(ch))}${showTr() && ch?.title_tr ? ` · <span class="en-term">${esc(ch.title_tr)}</span>` : ""}</div>
        <div class="terms"><b>${mdi(c.term)}</b>${c.term_tr ? `<span class="en-term">${mdi(c.term_tr)}</span>` : ""}</div></div>
      <button class="btn icon" id="pkx" title="Close (Esc)" aria-label="Close">✕</button></div>
    <div class="row"><a class="btn" id="pkfull" href="#/${S.setId}/learn/${id}">Open full page</a>
      <button class="btn${read ? "" : " primary"}" id="pkmark">${read ? "✓ Understood (undo)" : "Mark as understood"}</button>
      ${PK.ctx?.reroot ? `<button class="btn" id="pkroot">Show its prerequisites</button>` : ""}</div>
    ${PK.path ? `<div class="row peek-path"><button class="btn" id="pkprev"${PK.path.i ? "" : " disabled"}>← Previous</button>
      <span class="small"><b>Step ${PK.path.i + 1} / ${PK.path.ids.length}</b> · learning path</span>
      <button class="btn${PK.path.i < PK.path.ids.length - 1 ? " primary" : ""}" id="pknext"${PK.path.i < PK.path.ids.length - 1 ? "" : " disabled"}>Next →</button></div>` : ""}`;
  $(".peek-body", d).innerHTML = `<div class="concept">${conceptHTML(S.byId[id], { head: false })}</div>`;
  if (!keepScroll) panel.scrollTop = 0;
  $("#pkx").onclick = closePeek;
  if ($("#pkback")) $("#pkback").onclick = () => { PK.stack.pop(); renderPeek(); };
  $("#pkfull").onclick = e => { if (!e.ctrlKey && !e.metaKey && !e.shiftKey) closePeek(); };
  const step = i => { PK.path.i = i; PK.stack = [PK.path.ids[i]]; renderPeek(); };
  if (PK.path) { $("#pkprev").onclick = () => step(PK.path.i - 1); $("#pknext").onclick = () => step(PK.path.i + 1); }
  if ($("#pkroot")) $("#pkroot").onclick = () => { const f = PK.ctx.reroot; closePeek(); f(id); };
  $("#pkmark").onclick = () => {
    const v = !isRead(id);
    setRead(id, v); refreshRead(id);
    // learning path: understanding the current step moves on to the next one
    if (v && PK.path && id === PK.path.ids[PK.path.i] && PK.path.i < PK.path.ids.length - 1) step(PK.path.i + 1);
    else renderPeek(true);
  };
}
document.addEventListener("click", e => {
  const a = e.target.closest?.("a[data-peek]");
  if (!a || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  openPeek(a.dataset.peek, !!a.closest("#peek"));
});
// while the drawer is open it owns the keyboard: Esc closes it, other keys (arrows scroll it) never reach the
// view's document.onkeydown (quiz 1–6 / A–F / Enter, flashcard Space / 1–3)
window.addEventListener("keydown", e => {
  if (!peekOpen()) return;
  if (e.key === "Escape") { e.preventDefault(); closePeek(); }
  e.stopPropagation();
}, true);
// after "Mark as understood" somewhere: update whatever shows that concept's read state
function refreshRead(id) {
  const v = isRead(id);
  $$(`.side a.c[data-id="${id}"] .dot`).forEach(d => d.classList.toggle("read", v));
  if ($(".side")) updateSecCounts();
  $$(`#mw .node[data-id="${id}"]`).forEach(g => g.classList.toggle("read", v));
  const m = $("#mark");
  if (m && m.dataset.id === id) { m.textContent = v ? "✓ Understood (undo)" : "Mark as understood"; m.classList.toggle("primary", !v); }
  S.onRead?.(id);
}
initHelp();
function syncLang() {
  const sel = $("#lang");
  const fixed = !hasSwitch();
  sel.hidden = fixed;
  if (!fixed) {
    const { mat, exp } = setLangs(), M = mat.toUpperCase();
    sel.options[0].textContent = `${M} + ${exp.toUpperCase()}`; sel.options[1].textContent = `${M} only`; sel.options[2].textContent = nativeName(exp);
    sel.value = L();
  }
  const help = $("#langHelp");
  help.hidden = fixed;
  help.innerHTML = fixed ? "" : helpHTML(langHelpBody(), "What the language switch translates");
}
// the ⓘ next to the language switch: what each mode does and what THIS set has translated
function langHelpBody() {
  const set = S.set, { mat, exp } = setLangs(), M = mat.toUpperCase(), Mn = esc(langName(mat)), En = esc(langName(exp));
  const has = v => v != null && v !== "" && !(Array.isArray(v) && !v.length);
  const qOpt = set.questions.filter(q => q.options?.length);
  // [what, items that have the original, items that also have the translation]
  const parts = [
    ["concept names", set.concepts, set.concepts.filter(c => has(c.term_tr))],
    ["chapter titles", set.chapters, set.chapters.filter(ch => has(ch.title_tr))],
    ["definitions", set.concepts.filter(c => has(c.definition)), set.concepts.filter(c => has(c.definition_tr))],
    ["algorithm steps", set.concepts.filter(c => has(c.steps)), set.concepts.filter(c => has(c.steps_tr))],
    ["questions", set.questions, set.questions.filter(q => has(q.q_tr))],
    ["answer options", qOpt, qOpt.filter(q => has(q.options_tr))],
  ].filter(([, all]) => all.length);
  const done = parts.filter(([, all, tr]) => tr.length).map(([w, all, tr]) => tr.length === all.length ? w : `${w} (${tr.length} of ${all.length})`);
  const none = parts.filter(([, , tr]) => !tr.length).map(([w]) => w);
  return `<b>${M} + ${exp.toUpperCase()}</b>: ${Mn}, with the ${En} translation in small purple text under names and questions.<br>
    <b>${M} only</b>: like the real test, no translation lines anywhere (the Glossary keeps both columns).<br>
    <b>${esc(nativeName(exp))}</b>: uses this set's ${En} translations; text without one stays as written.
    <p style="margin:8px 0 0"><b>Translated in this set:</b> ${done.length ? done.join(", ") : "nothing yet"}.</p>
    ${none.length ? `<p style="margin:4px 0 0"><b>Not translated</b> (the same in every mode): ${none.join(", ")}.</p>` : ""}
    <p style="margin:4px 0 0">Explanations are written in ${En} only, so they look the same in every mode.
    Short answers in either language count.</p>`;
}
$("#lang").addEventListener("change", e => {
  if (!S.prog) return;
  const st = S.prog.settings || (S.prog.settings = {});
  st.lang = e.target.value; delete st.showEn; saveProgress();
  route();
});
$("#theme").addEventListener("click", () => {
  const dark = document.documentElement.dataset.theme !== "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  try { localStorage.setItem("theme", dark ? "dark" : "light"); } catch (e) {}
});
try {
  const t = localStorage.getItem("theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  document.documentElement.dataset.theme = t;
} catch (e) {}

/* ---------- home ---------- */
function daysUntil(date) {
  if (!date) return null;
  const d = new Date(date + "T00:00:00"), n = new Date(today() + "T00:00:00");
  return Math.round((d - n) / 86400000);
}
function viewHome() {
  if (!S.sets.length) {
    main.innerHTML = `<div class="panel"><h2>No study sets yet</h2><p>Put a set in <code>sets/&lt;set-id&gt;/set.json</code> and reload this page.</p></div>`;
    return;
  }
  main.innerHTML = `<h1 style="margin-bottom:24px">Your study sets</h1><div class="grid">${S.sets.map(s => {
    if (s.error) return `<div class="panel setcard"><h2>${esc(s.title)}</h2><p class="small" style="color:var(--bad)">Broken set: ${esc(s.error)}</p></div>`;
    const c = s.counts, p = s.progress, uni = setType(s) === "university", du = uni ? daysUntil(s.exam?.date) : null;
    const when = du == null ? "" : du < 0 ? "exam passed" : du === 0 ? "exam is TODAY" : du === 1 ? "exam tomorrow" : `exam in ${du} days`;
    const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
    return `<a class="panel setcard" href="#/${s.id}/learn">
      <div class="small muted sub" title="${esc(s.subject)}"><span class="tag ${uni ? "uni" : "self"}">${uni ? "university" : "self-study"}</span> ${esc(s.subject)}</div>
      <h2 title="${esc(s.title)}">${esc(s.title)}</h2>
      <p class="small muted desc" title="${esc(s.description)}">${esc(s.description)}</p>
      <div class="foot">
      ${when ? `<div class="countdown small">⏳ ${when}${s.exam?.name ? " · " + esc(s.exam.name) : ""}</div>` : ""}
      <div class="stats">
        <span>Read</span><div class="bar-track"><div class="bar-fill" style="width:${pct(p.read, c.concepts)}%"></div></div><span>${p.read}/${c.concepts}</span>
        <span>Mastered</span><div class="bar-track"><div class="bar-fill ok" style="width:${pct(p.mastered, c.questions)}%"></div></div><span>${p.mastered}/${c.questions}</span>
      </div>
      <div class="small muted">${c.chapters} chapter${c.chapters === 1 ? "" : "s"} · ${c.concepts} concepts · ${c.questions} questions${p.streak ? ` · 🔥 ${p.streak}` : ""}</div>
      </div>
    </a>`;
  }).join("")}</div>`;
}

/* ---------- learn ---------- */
// "read / total" next to each section header in the Learn sidebar
function updateSecCounts() {
  $$(".side details.sec").forEach(d => {
    const dots = $$("a.c .dot", d);
    const el = $(".cnt", d);
    if (el) el.textContent = `${dots.filter(x => x.classList.contains("read")).length}/${dots.length}`;
  });
}
function viewLearn(conceptId, rest, snap) {
  const set = S.set;
  const cur = S.byId[conceptId] || set.concepts.find(c => !isRead(c.id)) || set.concepts[0];
  const chBlock = ch => {
    const cs = set.concepts.filter(c => c.chapter === ch.id);
    return `<div class="ch" data-ch="${ch.id}">${esc(chT(ch))}</div>` + cs.map(c =>
      `<a class="c${c.id === cur.id ? " on" : ""}" href="#/${S.setId}/learn/${c.id}" data-id="${c.id}" data-ch="${ch.id}" data-s="${esc(norm([c.term, c.term_tr, ...(c.aliases || [])].filter(Boolean).join(" ")))}"><span class="dot${isRead(c.id) ? " read" : ""}"></span><span>${mdi(T(c))}</span></a>`).join("");
  };
  const secs = sectionsOf(set);
  const closed = new Set(settings().closedSections || []);
  const curCh = cur?.chapter;
  const side = secs.length
    ? secs.map((s, i) => `<details class="sec" data-sec="${i}"${closed.has(s.key) && !s.chapters.some(ch => ch.id === curCh) ? "" : " open"}>
        <summary><span>${esc(s.title)}</span><span class="cnt small muted"></span></summary>${s.chapters.map(chBlock).join("")}</details>`).join("")
    : set.chapters.map(chBlock).join("");
  main.innerHTML = `<div class="learn">
    <aside class="panel side"><input id="find" placeholder="Search concepts…"><button class="btn xbtn" id="xopen" title="The theory as one HTML file, to read offline (e.g. on a phone)">⬇ Download theory</button>${side}</aside>
    <article id="cview"></article></div>`;
  updateSecCounts();
  $$(".side details.sec").forEach(d => d.addEventListener("toggle", () => {
    if ($("#find").value) return;                       // opened by search, not by the user
    const st = P().settings || (P().settings = {});
    const names = new Set(st.closedSections || []), key = secs[+d.dataset.sec].key;
    d.open ? names.delete(key) : names.add(key);
    st.closedSections = [...names]; saveProgress();
  }));
  $("#find").addEventListener("input", e => {
    const q = norm(e.target.value);
    $$(".side a.c").forEach(a => a.hidden = !!q && !a.dataset.s.includes(q));
    $$(".side .ch").forEach(h => h.hidden = !!q && !$$(`.side a.c[data-ch="${h.dataset.ch}"]`).some(a => !a.hidden));
    $$(".side details.sec").forEach(d => {
      const any = $$("a.c", d).some(a => !a.hidden);
      d.hidden = !!q && !any;
      if (q && any) d.open = true;
    });
  });
  $("#xopen").onclick = openExport;
  renderConcept(cur);
  const sideEl = $(".side");
  if (snap?.view) sideEl.scrollTop = snap.view.side || 0;
  else $(".side a.c.on")?.scrollIntoView({ block: "center" });
  S.viewState = () => ({ side: sideEl.scrollTop });
}
/* The body of a concept, as on the Learn page: used by Learn and the peek drawer.
   opts.head = false leaves out the chapter line and the term (the drawer has them in its header);
   opts.linkTo(id) = href of a concept link; opts.peek = false makes those links plain navigation;
   opts.figures = false leaves out the figures (theory export). */
function conceptHTML(c0, { head = true, linkTo = id => `#/${S.setId}/learn/${id}`, peek = true, figures = true } = {}) {
  const c = cv(c0);
  const ch = S.chapters[c.chapter];
  const deps = (c.depends_on || []).map(id => S.byId[id]).filter(Boolean);
  const usedBy = S.set.concepts.filter(x => (x.depends_on || []).includes(c.id));
  const link = (id, inner) => `<a href="${linkTo(id)}"${peek ? ` data-peek="${id}"` : ""}>${inner}</a>`;
  return `${head ? `<div class="small muted">${esc(chT(ch))}${showTr() && ch?.title_tr ? ` · <span class="en-term">${esc(ch.title_tr)}</span>` : ""}</div>
    <div class="terms"><h1>${mdi(c.term)}</h1>${c.term_tr ? `<span class="en-term">${mdi(c.term_tr)}</span>` : ""}</div>` : ""}
    <div class="def">${md(c.definition)}</div>
    ${md(c.explanation)}
    ${c.formula ? `<h3>Formula</h3>${/\$/.test(c.formula) ? `<div class="formula">${md(c.formula)}</div>` : `<pre>${esc(c.formula)}</pre>`}` : ""}
    ${c.steps?.length ? `<h3>Steps</h3><ol>${c.steps.map(s => `<li>${md(s).replace(/^<p>|<\/p>$/g, "")}</li>`).join("")}</ol>` : ""}
    ${(figures ? c.figures || [] : []).map(f => `<figure><img src="/sets/${S.setId}/${esc(f.src)}" alt="${esc(f.caption || "")}" loading="lazy"><figcaption>${md(f.caption).replace(/^<p>|<\/p>$/g, "")}</figcaption></figure>`).join("")}
    ${c.key_points?.length ? `<div class="box key"><h4>${LBL().key}</h4><ul>${c.key_points.map(k => `<li>${md(k).replace(/^<p>|<\/p>$/g, "")}</li>`).join("")}</ul></div>` : ""}
    ${c.example ? `<div class="box ex"><h4>Example</h4>${md(c.example)}</div>` : ""}
    ${(c.confused_with || []).map(v => S.byId[v.id] ? `<div class="box vs"><h4>Don't confuse with: ${link(v.id, mdi(T(S.byId[v.id])))}</h4>${md(v.difference)}</div>` : "").join("")}
    ${c.pitfall ? `<div class="box pit"><h4>${LBL().trap}</h4>${md(c.pitfall)}</div>` : ""}
    ${c.ambiguity ? `<div class="box amb"><h4>${LBL().note}</h4>${md(c.ambiguity)}</div>` : ""}
    ${deps.length ? `<h3>Builds on</h3><div class="links">${deps.map(d => link(d.id, `← ${mdi(T(d))}`)).join("")}</div>` : ""}
    ${usedBy.length ? `<h3>Needed for</h3><div class="links">${usedBy.map(d => link(d.id, `${mdi(T(d))} →`)).join("")}</div>` : ""}
    ${c.src ? `<p class="src" style="margin-top:14px">Source: ${esc(c.src)}</p>` : ""}`;
}
function renderConcept(c0) {
  const c = cv(c0);
  const list = S.set.concepts, prev = list[c._i - 1], next = list[c._i + 1];
  const qs = S.qByConcept[c.id] || [];
  const el = $("#cview");
  el.innerHTML = `<div class="panel concept">${conceptHTML(c0)}</div>
  ${qs.length ? `<details class="inq"><summary>Test yourself on this concept (${qs.length})</summary><div class="qwrap" id="inq"></div></details>` : ""}
    <div class="navrow below">
      ${prev ? `<a class="btn" title="${esc(plain(T(prev)))}" href="#/${S.setId}/learn/${prev.id}">← ${mdi(T(prev))}</a>` : "<span></span>"}
      <button class="btn${isRead(c.id) ? "" : " primary"}" id="mark" data-id="${c.id}">${isRead(c.id) ? "✓ Understood (undo)" : "Mark as understood"}</button>
      ${next ? `<a class="btn" title="${esc(plain(T(next)))}" href="#/${S.setId}/learn/${next.id}">${mdi(T(next))} →</a>` : "<span></span>"}
    </div>`;
  $("#mark").onclick = () => {
    const v = !isRead(c.id); setRead(c.id, v);
    refreshRead(c.id);
    if (v && next) location.hash = `#/${S.setId}/learn/${next.id}`;
  };
  const inq = $("#inq");
  if (inq) qs.forEach(q => inq.appendChild(questionEl(q, { onDone: ok => grade(q.id, ok ? "right" : "wrong") })));
}

/* ---------- question widget ---------- */
const TYPE_LABEL = { mcq: "multiple choice", multi: "select all that apply", tf: "true / false", short: "short answer", order: "put in order" };
// opts.onDone(correct) is called once when answered; opts.deferred = collect answer without feedback (exam sprint)
function questionEl(q0, opts = {}) {
  const q = qv(q0);
  const el = document.createElement("div");
  el.className = "q";
  el.innerHTML = `<div class="meta"><span class="tag">${TYPE_LABEL[q.type] || q.type}</span>${q.difficulty ? `<span class="tag">${"★".repeat(q.difficulty)}</span>` : ""}${opts.number ? `<span class="tag">#${opts.number}</span>` : ""}</div>
    <div class="prompt">${md(q.q).replace(/^<p>|<\/p>$/g, "")}</div>
    ${q.q_tr ? `<div class="prompt-en">${mdi(q.q_tr)}</div>` : ""}
    <div class="body"></div><div class="fb"></div>`;
  const body = $(".body", el), fb = $(".fb", el);
  let done = false, quiet = false;   // quiet: replaying a saved answer (opts.restore) — no grading, no callbacks
  const onDone = ok => { if (!quiet) opts.onDone?.(ok); };
  const onPick = () => { if (!quiet) opts.onPick?.(); };
  const fbo = { onOverride: () => { el._over = true; el.dataset.result = "right"; if (!quiet) { opts.onOverride?.(); grade(q0.id, "right"); } } };
  const feedback = (ok, detail) => showFeedback(q, fb, ok, detail, fbo);
  const finish = (ok, detail) => {
    if (done) return; done = true;
    el.dataset.result = ok ? "right" : "wrong";
    if (opts.deferred) { onDone(ok); return; }
    feedback(ok, detail);
    onDone(ok);
  };
  // what was answered, for remembered page state: {result, given, over}; opts.restore takes the same object
  el._snapshot = () => ({ result: el.dataset.result || null, given: el._given, over: !!el._over });
  const keyOf = i => String.fromCharCode(65 + i);

  if (q.type === "mcq" || q.type === "multi") {
    const order = shuffle(q.options.map((t, i) => i));
    body.innerHTML = `<div class="opts">${order.map((oi, k) => `<button class="opt" data-i="${oi}"><span class="k">${keyOf(k)}</span><span>${md(q.options[oi]).replace(/^<p>|<\/p>$/g, "")}</span></button>`).join("")}</div>
      ${q.type === "multi" ? `<div class="row" style="margin-top:10px"><button class="btn primary chk">Check</button></div>` : ""}`;
    const btns = $$(".opt", body);
    const correctSet = new Set(q.type === "mcq" ? [q.answer] : q.answer);
    const reveal = picked => btns.forEach(b => {
      const i = +b.dataset.i; b.disabled = true;
      if (correctSet.has(i)) b.classList.add("right"); else if (picked.has(i)) b.classList.add("wrong");
    });
    if (q.type === "mcq") {
      btns.forEach(b => b.onclick = () => {
        const i = +b.dataset.i;
        el._given = i;
        if (opts.deferred) { btns.forEach(x => x.classList.toggle("sel", x === b)); el.dataset.result = i === q.answer ? "right" : "wrong"; el._commit = () => { reveal(new Set([i])); feedback(i === q.answer); }; onPick(); return; }
        reveal(new Set([i])); finish(i === q.answer);
      });
    } else {
      btns.forEach(b => b.onclick = () => b.classList.toggle("sel"));
      $(".chk", body).onclick = () => {
        const picked = new Set(btns.filter(b => b.classList.contains("sel")).map(b => +b.dataset.i));
        const ok = picked.size === correctSet.size && [...picked].every(i => correctSet.has(i));
        $(".chk", body).disabled = true;
        el._given = [...picked];
        if (opts.deferred) { // exam sprint: lock the choice, no feedback until the end
          btns.forEach(b => b.disabled = true);
          el.dataset.result = ok ? "right" : "wrong";
          el._commit = () => { reveal(picked); feedback(ok); };
          onPick(); return;
        }
        reveal(picked); finish(ok);
      };
    }
    el._keys = k => { const b = btns[k]; if (b && !b.disabled) b.click(); };
  } else if (q.type === "tf") {
    body.innerHTML = `<div class="opts" style="grid-template-columns:1fr 1fr"><button class="opt" data-v="true"><span class="k">T</span>${TF(true)}</button><button class="opt" data-v="false"><span class="k">${esc(TF(false).trim()[0]?.toUpperCase() || "F")}</span>${TF(false)}</button></div>`;
    const btns = $$(".opt", body);
    btns.forEach(b => b.onclick = () => {
      const v = b.dataset.v === "true", ok = v === q.answer;
      el._given = v;
      if (opts.deferred) { btns.forEach(x => x.classList.toggle("sel", x === b)); el.dataset.result = ok ? "right" : "wrong"; el._commit = () => { btns.forEach(x => { x.disabled = true; if ((x.dataset.v === "true") === q.answer) x.classList.add("right"); else if (x === b) x.classList.add("wrong"); }); feedback(ok); }; onPick(); return; }
      btns.forEach(x => { x.disabled = true; if ((x.dataset.v === "true") === q.answer) x.classList.add("right"); else if (x === b) x.classList.add("wrong"); });
      finish(ok);
    });
    el._keys = k => btns[k]?.click();
  } else if (q.type === "short") {
    body.innerHTML = `<div class="short"><input placeholder="Type a few words… (Enter to check)" autocomplete="off"></div>
      <div class="row" style="margin-top:8px"><button class="btn primary chk">Check</button><button class="btn idk">I don't know</button></div>`;
    const inp = $("input", body);
    const go = give => {
      const v = give ? "" : inp.value;
      if (!give && !v.trim()) return inp.focus();
      const ok = !give && checkShort(v, q.answer);
      inp.disabled = true; $$("button", body).forEach(b => b.disabled = true);
      el._given = v;   // "" = "I don't know"
      if (opts.deferred) { el.dataset.result = ok ? "right" : "wrong"; el._commit = () => feedback(ok, { typed: v }); onPick(); return; }
      finish(ok, { typed: v });
    };
    $(".chk", body).onclick = () => go(false);
    $(".idk", body).onclick = () => go(true);
    inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.stopPropagation(); go(false); } });
    el._focus = () => inp.focus();
  } else if (q.type === "order") {
    const order = shuffle(q.options.map((t, i) => i));
    body.innerHTML = `<p class="small muted" style="margin-top:8px">Click the items in the correct order (click a placed item to remove it).</p>
      <div class="opts">${order.map(i => `<button class="opt" data-i="${i}"><span>${mdi(q.options[i])}</span></button>`).join("")}</div>
      <div class="seq"></div><div class="row" style="margin-top:8px"><button class="btn primary chk" disabled>Check</button></div>`;
    const seq = [], seqEl = $(".seq", body), chk = $(".chk", body);
    const draw = () => {
      seqEl.innerHTML = seq.map((i, k) => `<span class="it" data-k="${k}">${k + 1}. ${mdi(q.options[i])}</span>`).join("");
      $$(".opt", body).forEach(b => b.disabled = seq.includes(+b.dataset.i));
      $$(".it", seqEl).forEach(s => s.onclick = () => { if (done) return; seq.splice(+s.dataset.k, 1); draw(); });
      chk.disabled = seq.length !== q.options.length;
    };
    $$(".opt", body).forEach(b => b.onclick = () => { seq.push(+b.dataset.i); draw(); });
    chk.onclick = () => {
      const ok = seq.every((v, k) => v === k);
      chk.disabled = true; $$(".opt", body).forEach(b => b.disabled = true);
      el._given = [...seq];
      if (opts.deferred) { el.dataset.result = ok ? "right" : "wrong"; el._commit = () => feedback(ok); onPick(); return; }
      finish(ok);
    };
  }
  // opts.restore: draw an already-answered question by replaying the saved answer quietly. Not deferred: with its
  // feedback. Deferred (exam sprint): picked, feedback later via el._commit(), as after a real pick.
  const r = opts.restore;
  if (r && r.given != null) {
    const g = r.given, opt = test => $$(".opt", body).find(test);
    quiet = true;
    try {
      if (q.type === "mcq") opt(b => +b.dataset.i === g)?.click();
      else if (q.type === "multi") { $$(".opt", body).forEach(b => b.classList.toggle("sel", g.includes(+b.dataset.i))); $(".chk", body).click(); }
      else if (q.type === "tf") opt(b => (b.dataset.v === "true") === g)?.click();
      else if (q.type === "short") { if (g === "") $(".idk", body).click(); else { $("input", body).value = g; $(".chk", body).click(); } }
      else if (q.type === "order") { g.forEach(i => opt(b => +b.dataset.i === i)?.click()); $(".chk", body).click(); }
    } finally { quiet = false; }
    if (r.over) {
      const over = () => { quiet = true; try { $(".override", fb)?.click(); } finally { quiet = false; } };
      if (el._commit) { const c = el._commit; el._commit = () => { c(); over(); }; } else over();
    }
  }
  return el;
}
function showFeedback(q, fb, ok, detail, opts) {
  let ans = "";
  if (q.type === "short") ans = `<p><b>Accepted:</b> ${q.answer.map(esc).join(" · ")}</p>`;
  if (q.type === "order") ans = `<ol>${q.options.map(o => `<li>${mdi(o)}</li>`).join("")}</ol>`;
  if (q.type === "tf") ans = `<p><b>Answer:</b> ${TF(q.answer)}</p>`;
  const c = S.byId[q.concept];
  fb.innerHTML = `<div class="feedback ${ok ? "ok" : "bad"}">
    <div class="verdict">${ok ? "Correct" : "Not quite"}${detail?.typed ? ` <span class="muted small">— you wrote “${esc(detail.typed)}”</span>` : ""}</div>
    ${ans}${md(q.explanation)}
    <div class="row small">${c ? `<a href="#/${S.setId}/learn/${c.id}" data-peek="${c.id}">Open concept: ${mdi(T(c))}</a>` : ""}
    ${!ok && q.type === "short" && detail?.typed ? `<span class="spacer"></span><button class="btn override">I was right</button>` : ""}</div>
  </div>`;
  const ov = $(".override", fb);
  if (ov) ov.onclick = () => { opts.onOverride?.(); fb.querySelector(".feedback").className = "feedback ok"; fb.querySelector(".verdict").textContent = "Counted as correct"; ov.remove(); };
}

/* ---------- quiz ----------
   #/<set>/quiz = setup, #/<set>/quiz/run = a running quiz (its own history entry, so Back returns to the setup),
   which becomes #/<set>/quiz/results in the same entry when it ends. Run and results restore from the snapshot. */
const lastResKey = () => "sh:lastres:" + S.setId;
function lastResults() { try { return JSON.parse(sessionStorage.getItem(lastResKey()) || "null"); } catch (e) { return null; } }
function startRun(qs, sprint, seconds) { S.pendingRun = { qs, sprint, seconds }; location.hash = `#/${S.setId}/quiz/run`; }
function viewQuiz(arg, rest, snap) {
  const v = snap?.view;
  if (arg === "run" || arg === "results") {
    if (v?.mode === "run" && runQuiz(null, null, null, v) !== false) return;
    if (v?.mode === "results") return renderResults(v);
    if (arg === "run" && S.pendingRun) { const r = S.pendingRun; S.pendingRun = null; return runQuiz(r.qs, r.sprint, r.seconds); }
    const last = arg === "results" && lastResults();
    if (last) return renderResults(last);
    replaceHash(`#/${S.setId}/quiz`);   // nothing to show: back to the setup
  }
  const set = S.set, ex = set.exam || {};
  const types = [...new Set(set.questions.map(q => q.type))];
  const secs = sectionsOf(set);
  const box = ch => `<label><input type="checkbox" name="ch" value="${ch.id}" checked> ${esc(chT(ch))} <span class="muted small">(${set.questions.filter(q => S.byId[q.concept]?.chapter === ch.id).length})</span></label>`;
  const chapterBoxes = () => secs.length
    ? secs.map(s => `<div class="secgroup"><div class="sechead">${esc(s.title)}</div><div class="cols">${s.chapters.map(box).join("")}</div></div>`).join("")
    : `<div class="cols">${set.chapters.map(box).join("")}</div>`;
  const last = lastResults();
  main.innerHTML = `<div class="panel setup">
    <h2>Quiz</h2>
    <fieldset><legend>Chapters</legend>${chapterBoxes()}
      <div class="row small" style="margin-top:6px"><a id="all">all</a><a id="none">none</a>${secs.map((s, i) => `<a class="secpick" data-sec="${i}" title="Only the ${esc(s.title)} chapters">only ${esc(s.title)}</a>`).join("")}</div></fieldset>
    <fieldset><legend>Question types</legend><div class="cols">${types.map(t => `<label><input type="checkbox" name="ty" value="${t}" checked> ${TYPE_LABEL[t] || t}</label>`).join("")}</div></fieldset>
    <fieldset><legend>How many & which first</legend><div class="row">
      <label><input type="radio" name="n" value="10" checked> 10</label><label><input type="radio" name="n" value="20"> 20</label><label><input type="radio" name="n" value="40"> 40</label><label><input type="radio" name="n" value="9999"> all</label>
      <span class="spacer"></span>
      <label><input type="checkbox" id="weak" checked> weakest first (wrong / unseen)</label></div></fieldset>
    <div class="row">
      <button class="btn primary" id="go">Start practice</button>
      ${UNI() ? `<button class="btn" id="sprint" title="Timed, feedback only at the end — like the real test">⏱ Exam sprint${ex.minutes ? ` (${ex.minutes} min)` : ""}</button>`
        : `<button class="btn" id="sprint" title="Timed, feedback only at the end">⏱ Timed challenge</button><label class="small">for <input id="mins" type="number" min="1" max="120" value="${settings().challengeMin || 10}" style="width:56px;font:inherit;padding:4px 6px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:var(--fg)"> min</label>`}
      ${last ? `<a class="btn" href="#/${S.setId}/quiz/results" title="The last results in this browser tab">↩ Last results (${last.score}/${last.total})</a>` : ""}
      <span class="spacer"></span><span class="small muted" id="hist"></span>
    </div></div>`;
  const h = (P().history || []).filter(r => r.mode === "sprint").slice(-3);
  if (h.length) $("#hist").textContent = (UNI() ? "Last sprints: " : "Last challenges: ") + h.map(r => `${r.score}/${r.total}`).join(", ");
  $("#all").onclick = () => $$("input[name=ch]").forEach(i => i.checked = true);
  $("#none").onclick = () => $$("input[name=ch]").forEach(i => i.checked = false);
  $$(".secpick").forEach(a => a.onclick = () => {
    const ids = new Set(secs[+a.dataset.sec].chapters.map(ch => ch.id));
    $$("input[name=ch]").forEach(i => i.checked = ids.has(i.value));
  });
  // remembered choices (Back from a running quiz, reload)
  if (v?.mode === "setup") {
    const ch = new Set(v.ch || []), ty = new Set(v.ty || []);
    $$("input[name=ch]").forEach(i => i.checked = ch.has(i.value));
    $$("input[name=ty]").forEach(i => i.checked = ty.has(i.value));
    const n = $(`input[name=n][value="${v.n}"]`); if (n) n.checked = true;
    $("#weak").checked = !!v.weak;
    if ($("#mins") && v.mins) $("#mins").value = v.mins;
  }
  S.viewState = () => ({
    mode: "setup", ch: $$("input[name=ch]:checked").map(i => i.value), ty: $$("input[name=ty]:checked").map(i => i.value),
    n: $("input[name=n]:checked")?.value, weak: $("#weak").checked, mins: $("#mins")?.value,
  });
  const pick = () => {
    const chs = new Set($$("input[name=ch]:checked").map(i => i.value));
    const tys = new Set($$("input[name=ty]:checked").map(i => i.value));
    const n = +$("input[name=n]:checked").value;
    let pool = set.questions.filter(q => chs.has(S.byId[q.concept]?.chapter) && tys.has(q.type));
    pool = shuffle(pool);
    if ($("#weak").checked) {
      const score = q => { const c = P().cards?.[q.id]; return c ? c.box - (c.wrong > c.right ? 1 : 0) : -0.5; };
      pool.sort((a, b) => score(a) - score(b));
    }
    return shuffle(pool.slice(0, n));
  };
  $("#go").onclick = () => { const qs = pick(); if (qs.length) startRun(qs, false); else toast("No questions match"); };
  $("#sprint").onclick = () => {
    const qs = pick(); if (!qs.length) return toast("No questions match");
    if (UNI()) return startRun(qs.slice(0, Math.max(10, Math.min(qs.length, ex.questions || 15))), true, (ex.minutes || 10) * 60);
    const m = Math.max(1, Math.min(120, +$("#mins").value || 10));
    (S.prog.settings || (S.prog.settings = {})).challengeMin = m; saveProgress();
    startRun(qs, true, m * 60);
  };
}
// st = saved state of a running quiz (snapshot); returns false when it can't be restored
function runQuiz(qs, sprint, seconds, st) {
  if (st) {
    qs = (st.qids || []).map(id => S.qById[id]);
    if (!qs.length || qs.some(q => !q)) return false;
    ({ sprint, seconds } = st);
  }
  let i = st?.i || 0, right = st?.right || 0, timerH = null;
  const endsAt = sprint ? st?.endsAt || Date.now() + seconds * 1000 : 0;   // timed runs keep running in real time
  const secsLeft = () => Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
  const results = [];
  main.innerHTML = `<div class="qtop"><span id="qn" class="chip"></span><div class="bar-track"><div class="bar-fill" id="qbar"></div></div>${sprint ? `<span class="timer" id="timer"></span>` : ""}<button class="btn" id="quit">End</button></div><div id="qhost"></div><div class="row" id="qnav"></div>`;
  const host = $("#qhost"), nav = $("#qnav");
  const make = (q, k, restore) => questionEl(q, {
    number: k + 1, deferred: sprint, restore,
    onDone: ok => { if (!sprint) { grade(q.id, ok ? "right" : "wrong"); if (ok) right++; nextBtn(); } },
    onPick: () => nextBtn(),
    onOverride: () => right++,
  });
  const finishAll = () => {
    clearInterval(timerH); document.onkeydown = null;
    if (sprint) {
      results.forEach(r => { if (r.el.dataset.result) grade(r.q.id, r.el.dataset.result === "right" ? "right" : "wrong"); });
      right = results.filter(r => r.el.dataset.result === "right").length;
    }
    const total = sprint ? qs.length : Math.max(1, results.filter(r => r.el.dataset.result).length);
    logRun(sprint ? "sprint" : "practice", right, total);
    const wrong = results.filter(r => sprint ? r.el.dataset.result !== "right" : r.el.dataset.result === "wrong");
    const res = { mode: "results", sprint, score: right, total, used: sprint ? seconds - secsLeft() : null,
      missed: wrong.map(r => ({ id: r.q.id, ...r.el._snapshot() })) };
    try { sessionStorage.setItem(lastResKey(), JSON.stringify(res)); } catch (e) {}
    replaceHash(`#/${S.setId}/quiz/results`);   // same history entry: Back from here goes to the setup
    renderResults(res);
  };
  const show = () => {
    if (i >= qs.length) return finishAll();
    $("#qn").textContent = `${i + 1} / ${qs.length}`;
    $("#qbar").style.width = `${100 * i / qs.length}%`;
    if (results.length <= i) results.push({ q: qs[i], el: make(qs[i], i) });
    const el = results[i].el;
    host.innerHTML = ""; host.appendChild(el); nav.innerHTML = "";
    if (el.dataset.result) nextBtn(); else el._focus?.();
  };
  const nextBtn = () => {
    nav.innerHTML = `<button class="btn primary" id="next">${i + 1 < qs.length ? "Next →" : "Finish"}</button><span class="small muted">Enter</span>`;
    $("#next").onclick = () => { i++; show(); };
    $("#next").focus();
  };
  document.onkeydown = e => {
    if (e.target.tagName === "INPUT") return;
    const el = results[i]?.el;
    if (/^[1-6]$/.test(e.key)) el?._keys?.(+e.key - 1);
    else if (/^[a-f]$/i.test(e.key) && el?._keys) el._keys(e.key.toUpperCase().charCodeAt(0) - 65);
    else if (e.key === "Enter" && $("#next")) { e.preventDefault(); $("#next").click(); }
  };
  $("#quit").onclick = () => finishAll();
  if (st) (st.answers || []).slice(0, qs.length).forEach((a, k) => results.push({ q: qs[k], el: make(qs[k], k, a?.result ? a : null) }));
  S.viewState = () => ({ mode: "run", qids: qs.map(q => q.id), sprint, seconds, endsAt, i, right, answers: results.map(r => r.el._snapshot()) });
  S.leave = () => clearInterval(timerH);
  if (sprint) {
    if (!secsLeft()) { toast("Time is up!"); finishAll(); return; }
    const tick = () => {
      const t = $("#timer"); if (!t) return clearInterval(timerH);
      const left = secsLeft();
      t.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
      t.classList.toggle("low", left <= 60);
      if (left <= 0) { toast("Time is up!"); finishAll(); }
    };
    tick(); timerH = setInterval(tick, 1000);
  }
  show();
}
// results page; res = {sprint, score, total, used (seconds, timed runs), missed: [{id, result, given, over}]}
function renderResults(res) {
  document.onkeydown = null;
  const { score: right, total, sprint, used } = res;
  const missed = (res.missed || []).filter(m => S.qById[m.id]);
  main.innerHTML = `<div class="panel" style="text-align:center"><div class="score">${right} / ${total}</div>
    <p class="muted">${Math.round(100 * right / total)}%${used != null ? ` · ${Math.floor(used / 60)}:${String(used % 60).padStart(2, "0")} used` : ""}</p>
    <div class="row" style="justify-content:center"><a class="btn primary" href="#/${S.setId}/quiz">New quiz</a>${missed.length ? `<button class="btn" id="retry">Retry the ${missed.length} I missed</button>` : ""}</div></div>
    ${missed.length ? `<h2 style="margin-top:22px">Review</h2><div id="rev"></div>` : ""}`;
  const els = [];
  if (missed.length) {
    $("#retry").onclick = () => startRun(shuffle(missed.map(m => S.qById[m.id])), false);
    const rev = $("#rev");
    missed.forEach(m => {
      const q = S.qById[m.id], el = questionEl(q, { deferred: sprint, restore: m.result ? m : null });
      rev.appendChild(el);
      if (el._commit) el._commit();
      else if (!el.dataset.result) showFeedback(qv(q), $(".fb", el), false, null, {});
      els.push({ id: m.id, el });
    });
  }
  S.viewState = () => ({ ...res, missed: els.map(({ id, el }) => ({ id, ...el._snapshot() })) });
}

/* ---------- flashcards (concepts + questions, Leitner) ---------- */
function viewCards(arg, rest, snap) {
  const set = S.set;
  const all = [
    ...set.concepts.map(c => ({ key: "c:" + c.id, kind: "concept", c })),
    ...set.questions.filter(q => q.type !== "order").map(q => ({ key: q.id, kind: "q", q })),
  ];
  const BOX_NAMES = BOXES.map(b => b.name);
  let only = null; // study only this box (null = all)
  let cur = null, curAhead = false; // the card on screen
  const help = `Cards move through 6 boxes. <b>Knew it</b> moves a card one box up, and it comes back later each time
    (${INTERVALS.slice(1).map(fmtInterval).join(" → ")}). <b>Partly</b> keeps it where it is. <b>Didn't know</b> sends it
    back to <i>${BOX_NAMES[1]}</i>. Quiz answers move cards too.<br><br>Due cards come first, starting with the lowest box,
    then new cards. When nothing is due you're “studying ahead”. Click a box to see its cards or study only that box.`;
  main.innerHTML = `<div class="row viewhead"><h2 style="margin:0">Flashcards</h2>${helpHTML(help, "How flashcard boxes work")}<span class="spacer"></span>
      <label class="chip toggle"><input type="radio" name="fk" value="concept" checked> concepts</label>
      <label class="chip toggle"><input type="radio" name="fk" value="q"> questions</label>
      <label class="chip toggle"><input type="radio" name="fk" value="all"> both</label></div>
    <div class="boxes">${BOX_NAMES.map((n, i) => `<button class="b" data-b="${i}" title="${esc(boxTip(i))}"><b>0</b><span class="bn">${n}</span><span class="bs">${boxSub(i)}</span></button>`).join("")}</div>
    <div id="boxlist"></div>
    <div id="onlybar"></div>
    <div id="fc"></div>`;
  const kindPool = () => { const kind = $("input[name=fk]:checked").value; return all.filter(x => kind === "all" || x.kind === kind); };
  const boxOf = x => P().cards?.[x.key]?.box || 0;
  const refresh = () => {
    const pool = kindPool();
    $$(".boxes .b").forEach(btn => {
      const i = +btn.dataset.b;
      btn.querySelector("b").textContent = pool.filter(x => boxOf(x) === i).length;
      btn.classList.toggle("on", btn.dataset.open === "1" || only === i);
    });
    $("#onlybar").innerHTML = only == null ? "" : `<div class="row small" style="margin:-6px 0 14px"><span class="chip">Studying only ${BOX_NAMES[only]}</span><a id="allboxes">back to all boxes</a></div>`;
    if (only != null) $("#allboxes").onclick = () => { only = null; refresh(); next(); };
  };
  const when = due => {
    const m = Math.round((due - Date.now()) / 60000);
    if (!due || m <= 0) return "due now";
    return m < 60 ? `in ${m} min` : m < 60 * 24 ? `in ${Math.round(m / 60)} h` : `in ${Math.round(m / 1440)} d`;
  };
  const showList = i => {
    const host = $("#boxlist");
    const btn = $(`.boxes .b[data-b="${i}"]`);
    const wasOpen = btn.dataset.open === "1";
    $$(".boxes .b").forEach(b => b.dataset.open = "");
    if (wasOpen) { host.innerHTML = ""; refresh(); return; }
    btn.dataset.open = "1";
    const items = kindPool().filter(x => boxOf(x) === i);
    host.innerHTML = `<div class="panel boxpanel"><div class="row"><h3 style="margin:0">${BOX_NAMES[i]} · ${items.length} card${items.length === 1 ? "" : "s"}</h3><span class="spacer"></span>
        ${items.length ? `<button class="btn primary" id="studybox">Study only these</button>` : ""}<button class="btn" id="closebox">Close</button></div>
      ${items.length ? `<ul class="boxitems">${items.map(x => {
        const c = P().cards?.[x.key];
        const stats = c ? `<span class="muted small">✓${c.right} ✗${c.wrong} · ${when(c.due)}</span>` : "";
        if (x.kind === "concept") return `<li><a href="#/${S.setId}/learn/${x.c.id}" data-peek="${x.c.id}">${mdi(T(x.c))}</a> ${showTr() && x.c.term_tr ? `<span class="small" style="color:var(--purple)">${mdi(x.c.term_tr)}</span>` : ""} ${stats}</li>`;
        const q = qv(x.q), ans = q.type === "mcq" ? mdi(q.options[q.answer]) : q.type === "multi" ? q.answer.map(k => mdi(q.options[k])).join(" · ") : q.type === "tf" ? TF(q.answer) : q.answer.map(esc).join(" · ");
        return `<li><details><summary>${md(q.q).replace(/^<p>|<\/p>$/g, "")} ${stats}</summary><div class="small" style="margin:6px 0 4px"><b>${ans}</b> — ${md(q.explanation).replace(/^<p>|<\/p>$/g, "")}</div></details></li>`;
      }).join("")}</ul>` : `<p class="muted" style="margin-top:10px">Empty.</p>`}</div>`;
    $("#closebox").onclick = () => showList(i);
    const sb = $("#studybox");
    if (sb) sb.onclick = () => { only = i; btn.dataset.open = ""; host.innerHTML = ""; refresh(); next(); };
    refresh();
  };
  $$(".boxes .b").forEach(b => b.onclick = () => showList(+b.dataset.b));
  const next = () => {
    let pool = kindPool();
    if (only != null) {
      pool = pool.filter(x => boxOf(x) === only);
      if (!pool.length) { toast(`${BOX_NAMES[only]} is empty now`); only = null; refresh(); pool = kindPool(); }
      else return showCard(pool[Math.floor(Math.random() * pool.length)], false);
    }
    const now = Date.now();
    const due = pool.filter(x => (P().cards?.[x.key]?.due || 0) <= now);
    const src = due.length ? due : pool;
    // missed / partly-known cards that are due come back first (lowest box first), new cards after them
    const rank = x => { const b = boxOf(x); return b === 0 ? 99 : b; };
    const lowest = Math.min(...src.map(rank));
    const cand = src.filter(x => rank(x) === lowest);
    showCard(cand[Math.floor(Math.random() * cand.length)], !due.length);
  };
  const showCard = (x, ahead, flipped) => {
    const fc = $("#fc");
    cur = x; curAhead = ahead;
    let front, back;
    if (x.kind === "concept") {
      const c = cv(x.c);
      front = `<div class="small muted">Explain in your own words</div><div class="front">${mdi(c.term)}</div>${c.term_tr ? `<div class="en-term" style="color:var(--purple)">${mdi(c.term_tr)}</div>` : ""}`;
      back = `<div class="def">${md(c.definition)}</div>${c.key_points?.length ? `<ul>${c.key_points.map(k => `<li>${md(k).replace(/^<p>|<\/p>$/g, "")}</li>`).join("")}</ul>` : ""}<a href="#/${S.setId}/learn/${c.id}" data-peek="${c.id}" class="small">Open concept</a>`;
    } else {
      const q = qv(x.q);
      front = `<div class="front">${mdi(q.q)}</div>${q.q_tr ? `<div class="prompt-en" style="color:var(--purple);font-style:italic">${mdi(q.q_tr)}</div>` : ""}`;
      const ans = q.type === "mcq" ? mdi(q.options[q.answer]) : q.type === "multi" ? q.answer.map(i => mdi(q.options[i])).join("<br>") : q.type === "tf" ? TF(q.answer) : q.answer.map(esc).join(" · ");
      back = `<p style="font-size:1.1rem"><b>${ans}</b></p>${md(q.explanation)}`;
    }
    const c = P().cards?.[x.key];
    fc.innerHTML = `${ahead ? `<p class="small muted">Nothing due right now — studying ahead.</p>` : ""}
      <div class="panel card" id="flip"><span class="face-label tag">${x.kind === "concept" ? "concept" : "question"} · ${BOX_NAMES[c?.box || 0]}</span>${front}<div class="back" hidden>${back}</div>
      <p class="small muted hint" style="margin-top:14px">Click or press Space to flip</p></div>
      <div class="grade" hidden><button class="btn bad" data-r="wrong">Didn't know (1)</button><button class="btn mid" data-r="hard">Partly (2)</button><button class="btn good" data-r="right">Knew it (3)</button></div>`;
    const flip = () => { $(".back", fc).hidden = false; $(".hint", fc).hidden = true; $(".grade", fc).hidden = false; };
    $("#flip").onclick = e => { if (!e.target.closest("a")) flip(); };
    if (flipped) flip();
    $$(".grade .btn", fc).forEach(b => b.onclick = () => { grade(x.key, b.dataset.r); refresh(); next(); });
    document.onkeydown = e => {
      if (e.code === "Space") { e.preventDefault(); flip(); }
      else if (!$(".grade", fc).hidden && ["1", "2", "3"].includes(e.key)) $$(".grade .btn", fc)[+e.key - 1].click();
    };
  };
  $$("input[name=fk]").forEach(r => r.onchange = () => { $("#boxlist").innerHTML = ""; $$(".boxes .b").forEach(b => b.dataset.open = ""); refresh(); next(); });
  // remembered state: concepts / questions / both, open box list, "study only box N", current card, flipped or not
  const v = snap?.view;
  S.viewState = () => ({ fk: $("input[name=fk]:checked").value, open: $(".boxes .b[data-open='1']")?.dataset.b ?? null,
    only, cur: cur?.key, ahead: curAhead, flipped: !!$("#fc .back") && !$("#fc .back").hidden });
  if (v) {
    const r = $(`input[name=fk][value="${v.fk}"]`); if (r) r.checked = true;
    if (v.only != null && BOXES[v.only]) only = +v.only;
  }
  refresh();
  const x = v && all.find(y => y.key === v.cur);
  if (x && kindPool().includes(x)) showCard(x, !!v.ahead, !!v.flipped); else next();
  if (v?.open != null && BOXES[v.open]) showList(+v.open);
}
/* ---------- duel: which of two easily-confused concepts does a statement describe? ---------- */
function maskTerms(text, ...concepts) {
  let t = text;
  for (const c of concepts) for (const term of [c.term, c.term_tr, ...(c.aliases || [])].filter(Boolean)) {
    const re = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    t = t.replace(re, "▢▢▢");
  }
  return t;
}
function viewDuel() {
  const pairs = [];
  const seen = new Set();
  S.set.concepts.forEach(a => (a.confused_with || []).forEach(v => {
    const b = S.byId[v.id]; if (!b) return;
    const k = [a.id, b.id].sort().join("|"); if (seen.has(k)) return; seen.add(k);
    if ((a.key_points?.length || 0) + (b.key_points?.length || 0) >= 2) pairs.push([a, b]);
  }));
  for (const pr of pairs) { pr[0] = cv(pr[0]); pr[1] = cv(pr[1]); }
  if (!pairs.length) { main.innerHTML = `<div class="panel"><h2>Duel</h2><p>This set has no “don't confuse with” pairs yet.</p></div>`; return; }
  let round = 0, score = 0, combo = 0, best = 0;
  const ROUNDS = 12;
  main.innerHTML = `<div class="panel duel"><div class="row"><h2 style="margin:0">Confusion duel</h2><span class="spacer"></span><span class="chip" id="dr"></span><span class="chip">Score <b id="ds">0</b></span><span class="combo" id="dc"></span></div>
    <p class="small muted">A statement about one of two easily-confused concepts. Which one is it? (keys 1 / 2)</p><div id="dh"></div></div>`;
  const play = () => {
    if (round >= ROUNDS) {
      logRun("duel", score, ROUNDS);
      $("#dh").innerHTML = `<div style="text-align:center"><div class="score">${score} / ${ROUNDS}</div><p class="muted">Best combo: ${best}</p><button class="btn primary" id="dagain">Play again</button></div>`;
      $("#dagain").onclick = viewDuel; document.onkeydown = null; return;
    }
    const [a, b] = pairs[Math.floor(Math.random() * pairs.length)];
    const pool = [...(a.key_points || []).map(k => [a, k]), ...(b.key_points || []).map(k => [b, k])];
    const [owner, stmt] = pool[Math.floor(Math.random() * pool.length)];
    const sides = shuffle([a, b]);
    $("#dr").textContent = `Round ${round + 1}/${ROUNDS}`;
    $("#dh").innerHTML = `<div class="stmt">${md(maskTerms(stmt, a, b)).replace(/^<p>|<\/p>$/g, "")}</div>
      <div class="pick">${sides.map((c, i) => `<button class="opt" data-id="${c.id}"><span class="k">${i + 1}</span>${mdi(T(c))}</button>`).join("")}</div><div id="dfb"></div>`;
    const btns = $$(".pick .opt");
    const answer = btn => {
      if (btns[0].disabled) return;
      const ok = btn.dataset.id === owner.id;
      btns.forEach(x => { x.disabled = true; if (x.dataset.id === owner.id) x.classList.add("right"); else if (x === btn) x.classList.add("wrong"); });
      combo = ok ? combo + 1 : 0; best = Math.max(best, combo); score += ok ? 1 : 0;
      $("#ds").textContent = score; $("#dc").textContent = combo >= 2 ? `combo ×${combo}` : "";
      const diff = (a.confused_with || []).find(v => v.id === b.id)?.difference || (b.confused_with || []).find(v => v.id === a.id)?.difference || "";
      $("#dfb").innerHTML = `<div class="feedback ${ok ? "ok" : "bad"}"><div class="verdict">${ok ? "Correct" : "No"} — it's ${mdi(owner.term)}</div>${md(diff)}<div class="row"><button class="btn primary" id="dn">Next (Enter)</button></div></div>`;
      $("#dn").onclick = () => { round++; play(); }; $("#dn").focus();
    };
    btns.forEach(x => x.onclick = () => answer(x));
    document.onkeydown = e => { if (e.key === "1" || e.key === "2") answer(btns[+e.key - 1]); };
  };
  play();
}

/* ---------- glossary ---------- */
function viewGlossary(arg, rest, snap) {
  const rows = [
    ...(S.set.glossary || []).map(g => ({ term: g.term || "", tr: g.tr || "", note: g.note || "" })),
    ...S.set.concepts.map(c => ({ term: c.term, tr: c.term_tr || "", note: c.definition, id: c.id })),
  ].sort((a, b) => a.term.localeCompare(b.term, setLangs().mat));
  // glossary entries: term = material language, tr = explanation language
  const { mat, exp } = setLangs(), two = mat !== exp;
  const intro = two ? `${esc(langName(mat))} ↔ ${esc(langName(exp))}. Concept terms link to their explanation.` : "Terms of this set. Concept terms link to their explanation.";
  main.innerHTML = `<h2 style="margin-bottom:6px">Glossary</h2><p class="small muted">${intro}</p>
    <input class="search" id="gq" placeholder="${two ? `Search in ${esc(langName(mat))} or ${esc(langName(exp))}…` : "Search terms…"}">
    <table class="gl"><thead><tr><th>${two ? esc(nativeName(mat)) : "Term"}</th>${two ? `<th>${esc(nativeName(exp))}</th>` : ""}<th>Note</th></tr></thead><tbody>${rows.map(r =>
      `<tr data-s="${esc(norm(r.term + " " + r.tr + " " + r.note))}"><td>${r.id ? `<a href="#/${S.setId}/learn/${r.id}" data-peek="${r.id}">${esc(r.term)}</a>` : esc(r.term)}</td>${two ? `<td>${esc(r.tr)}</td>` : ""}<td class="small">${md(r.note).replace(/^<p>|<\/p>$/g, "")}</td></tr>`).join("")}</tbody></table>`;
  $("#gq").addEventListener("input", e => { const q = norm(e.target.value); $$("tbody tr").forEach(tr => tr.hidden = !!q && !tr.dataset.s.includes(q)); });
  if (snap?.view?.q) { $("#gq").value = snap.view.q; $("#gq").dispatchEvent(new Event("input")); }
  $("#gq").focus({ preventScroll: true });
  S.viewState = () => ({ q: $("#gq").value });
}

/* ---------- theory export: the theory as one self-contained HTML file (read it offline, e.g. on a phone) ----------
   Built in the browser: CSS, KaTeX fonts and figures are inlined as data URLs; the file has no JavaScript, so it also
   opens in phone file viewers that block scripts. Learn's conceptHTML() renders the concepts. */
const XP = { css: null, blobs: new Map() };
function dataURL(blob, type) {
  return new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(type ? r.result.replace(/^data:[^;,]*/, "data:" + type) : r.result);
    r.onerror = () => no(r.error);
    r.readAsDataURL(blob);
  });
}
// fetched once per page load; null when it can't be loaded
async function fetchBlob(url) {
  if (!XP.blobs.has(url)) XP.blobs.set(url, fetch(url).then(r => r.ok ? r.blob() : null).catch(() => null));
  return XP.blobs.get(url);
}
const mb = n => (n / 1048576).toFixed(1) + " MB";
// KaTeX's stylesheet with only the woff2 fonts (the only ones vendored), as data URLs (~300 KB)
async function katexCSS() {
  if (XP.css) return XP.css;
  const css = await (await fetch("/web/vendor/katex/katex.min.css")).text();
  const fonts = {};
  await Promise.all([...new Set([...css.matchAll(/url\(fonts\/([\w-]+\.woff2)\)/g)].map(m => m[1]))].map(async f => {
    const b = await fetchBlob("/web/vendor/katex/fonts/" + f);
    fonts[f] = b && await dataURL(b, "font/woff2");
  }));
  return XP.css = css.replace(/src:url\(fonts\/([\w-]+\.woff2)\)[^;}]*/g, (_, f) => fonts[f] ? `src:url(${fonts[f]}) format("woff2")` : "");
}
// render with language mode `mode` without touching the top-bar setting
function withLang(mode, fn) {
  if (!hasSwitch()) return fn();
  const p = P(), created = !p.settings, st = p.settings || (p.settings = {}), had = "lang" in st, old = st.lang;
  st.lang = mode;
  try { return fn(); }
  finally { if (created) delete p.settings; else if (had) st.lang = old; else delete st.lang; }
}
const fmtDate = d => new Date(d + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
// the <body> content; o = { chapters: Set of chapter ids, figures, glossary }; call inside withLang()
function exportBody(o) {
  const set = S.set, tr = TR(), { mat, exp } = setLangs();
  const chs = set.chapters.filter(ch => o.chapters.has(ch.id));
  const csOf = ch => set.concepts.filter(c => c.chapter === ch.id);
  const inFile = new Set(chs.flatMap(csOf).map(c => c.id));
  const secs = sectionsOf(set).map(s => ({ ...s, chapters: s.chapters.filter(ch => o.chapters.has(ch.id)) })).filter(s => s.chapters.length);
  const groups = secs.length ? secs : [{ title: "", chapters: chs }];
  const title = tr ? set.title_tr || set.title : set.title;
  const ex = set.exam || {};
  const trLine = t => showTr() && !tr && t ? `<div class="tr">${esc(t)}</div>` : "";
  let h = `<header id="top"><h1>${esc(title)}</h1>${trLine(set.title_tr)}
    ${set.subject ? `<p class="muted">${esc(set.subject)}</p>` : ""}
    ${ex.date ? `<p><b>Exam:</b> ${ex.name ? esc(ex.name) + " · " : ""}${fmtDate(ex.date)}</p>` : ""}
    <p class="muted small">Exported ${fmtDate(today())}</p></header>`;
  h += `<nav class="toc"><h2>Contents</h2>${groups.map(g => `${g.title ? `<h3>${esc(g.title)}</h3>` : ""}<ol>${g.chapters.map(ch =>
    `<li><a href="#ch-${ch.id}"><b>${esc(chT(ch))}</b></a><ul>${csOf(ch).map(c => `<li><a href="#c-${c.id}">${mdi(T(c))}</a></li>`).join("")}</ul></li>`).join("")}</ol>`).join("")}
    ${o.glossary ? `<p><a href="#glossary"><b>Glossary</b></a></p>` : ""}</nav>`;
  for (const g of groups) {
    if (g.title) h += `<div class="sec">${esc(g.title)}</div>`;
    for (const ch of g.chapters) {
      const sum = trf(ch, "summary");
      h += `<section class="chap" id="ch-${ch.id}"><h2>${esc(chT(ch))}</h2>${trLine(ch.title_tr)}${sum ? `<div class="sum">${md(sum)}</div>` : ""}</section>`;
      for (const c of csOf(ch)) h += `<article class="concept" id="c-${c.id}">${conceptHTML(c, { peek: false, figures: o.figures })}<p class="up"><a href="#top">↑ contents</a></p></article>`;
    }
  }
  if (o.glossary) {
    // like the Glossary view; "material only" leaves out the translation column
    const two = mat !== exp && L() !== "mat";
    const rows = [
      ...(set.glossary || []).map(g => ({ term: g.term || "", tr: g.tr || "", note: trf(g, "note") || "" })),
      ...set.concepts.map(c => ({ term: c.term, tr: c.term_tr || "", note: trf(c, "definition"), id: c.id })),
    ].sort((a, b) => a.term.localeCompare(b.term, mat));
    h += `<section id="glossary"><h2>Glossary</h2><div class="tbl"><table><thead><tr><th>${two ? esc(nativeName(mat)) : "Term"}</th>${two ? `<th>${esc(nativeName(exp))}</th>` : ""}<th>Note</th></tr></thead><tbody>${rows.map(r =>
      `<tr><td>${r.id ? `<a href="#/${S.setId}/learn/${r.id}">${esc(r.term)}</a>` : esc(r.term)}</td>${two ? `<td>${esc(r.tr)}</td>` : ""}<td>${mdi(r.note)}</td></tr>`).join("")}</tbody></table></div>
      <p class="up"><a href="#top">↑ contents</a></p></section>`;
  }
  // concept links (conceptHTML, [[id]] in text, glossary): an anchor when the concept is in the file, plain text otherwise
  return h.replace(/<a href="#\/[^/"]+\/learn\/([A-Za-z0-9_\-]+)"[^>]*>([\s\S]*?)<\/a>/g,
    (_, id, inner) => inFile.has(id) ? `<a href="#c-${id}">${inner}</a>` : `<span class="nolink">${inner}</span>`);
}
async function buildExport(o) {
  let body = withLang(o.lang, () => exportBody(o));
  const srcs = [...new Set([...body.matchAll(/<img src="(\/sets\/[^"]+)"/g)].map(m => m[1]))];
  const data = {};
  await Promise.all(srcs.map(async s => {
    const b = await fetchBlob(s.replace(/&amp;/g, "&"));
    data[s] = b && await dataURL(b);
  }));
  body = body.replace(/<img src="(\/sets\/[^"]+)"([^>]*)>/g, (_, s, rest) =>
    data[s] ? `<img src="${data[s]}"${rest.replace(/ loading="lazy"/, "")}>` : `<p class="muted small">[figure not available]</p>`);
  const math = /class="katex/.test(body) ? `<style>${await katexCSS()}</style>` : "";
  const { mat, exp } = setLangs(), tr = o.lang === "tr" && hasSwitch();
  const title = tr ? S.set.title_tr || S.set.title : S.set.title;
  return `<!DOCTYPE html>
<html lang="${tr ? exp : mat}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(plain(title))}</title>
${math}<style>${EXPORT_CSS}</style>
</head>
<body><main>
${body}
</main></body>
</html>
`;
}
// compact stylesheet of the exported file: phone-readable, the app's box colours, dark mode, print
const EXPORT_CSS = `
:root{--bg:#fff;--fg:#1b2130;--muted:#5d6678;--line:#d9dde5;--sunk:#eceef3;--accent:#1f5fbf;--accent-soft:#e3ecfa;
--ok:#0f8a4a;--ok-soft:#dff3e8;--bad:#b3261e;--bad-soft:#fbe5e3;--warn:#a86400;--warn-soft:#fbf0de;--purple:#7a4fd0;--purple-soft:#efe8fb;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#12151b;--fg:#e4e8ef;--muted:#9aa3b3;--line:#323a48;--sunk:#232935;--accent:#7aa7ef;--accent-soft:#1f2c44;
--ok:#5fd394;--ok-soft:#15301f;--bad:#f08a80;--bad-soft:#3a1d1b;--warn:#e8a94a;--warn-soft:#33280f;--purple:#b597f0;--purple-soft:#2a2340}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--fg);font:17px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;overflow-wrap:break-word}
main{max-width:720px;margin:0 auto;padding:20px 16px 60px}
a{color:var(--accent)}
h1,h2,h3{line-height:1.25}
h1{font-size:1.7rem;margin:0 0 6px}
h2{font-size:1.35rem;margin:0 0 8px}
h3{font-size:1.05rem;margin:20px 0 6px}
p{margin:0 0 10px}
ul,ol{margin:4px 0 10px;padding-left:22px}
li{margin:3px 0}
li.sub{margin-left:20px;list-style:circle}
.muted{color:var(--muted)}
.small{font-size:.86rem}
.tr{color:var(--purple);font-weight:600}
header{padding-bottom:14px;border-bottom:1px solid var(--line);margin-bottom:20px}
code{font-family:ui-monospace,Consolas,monospace;font-size:.86em;background:var(--sunk);padding:1px 5px;border-radius:4px}
pre{font-family:ui-monospace,Consolas,monospace;font-size:.82rem;background:var(--sunk);padding:10px 12px;border-radius:8px;overflow-x:auto;margin:8px 0}
pre code{background:none;padding:0}
.toc ol{padding-left:24px}
.toc ol>li{margin:8px 0}
.toc ul{padding-left:18px;font-size:.92rem}
.toc ul li{margin:1px 0}
.toc a{text-decoration:none}
.sec{margin:36px 0 0;padding:8px 12px;border-radius:8px;background:var(--sunk);font-weight:800;font-size:.85rem;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.chap{margin:32px 0 8px;padding-top:14px;border-top:3px solid var(--accent)}
.sum{color:var(--muted)}
.concept{margin:20px 0;padding:18px 0 6px;border-top:1px solid var(--line)}
.concept .terms{display:flex;flex-wrap:wrap;gap:2px 10px;align-items:baseline;margin-bottom:4px}
.concept h1{font-size:1.4rem;margin:0}
.en-term{color:var(--purple);font-weight:600}
.def{font-size:1.05rem;border-left:4px solid var(--accent);padding:10px 14px;background:var(--accent-soft);border-radius:0 8px 8px 0;margin:12px 0 16px}
.def p:last-child,.box p:last-child{margin-bottom:0}
.box{border-radius:8px;padding:12px 14px;margin:16px 0}
.box h4{margin:0 0 4px;font-size:.74rem;font-weight:700;letter-spacing:.07em;text-transform:uppercase}
.box.key{background:var(--ok-soft)}.box.key h4{color:var(--ok)}
.box.pit{background:var(--bad-soft)}.box.pit h4{color:var(--bad)}
.box.amb{background:var(--warn-soft)}.box.amb h4{color:var(--warn)}
.box.ex{background:var(--sunk)}.box.ex h4{color:var(--muted)}
.box.vs{background:var(--purple-soft)}.box.vs h4{color:var(--purple)}
.links{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0}
.links a,.links .nolink{font-size:.88rem;border:1px solid var(--line);padding:2px 9px;border-radius:999px;text-decoration:none;color:var(--fg)}
.links .nolink{color:var(--muted);border-style:dashed}
figure{margin:18px 0;border:1px solid var(--line);border-radius:8px;padding:8px}
figure img{max-width:100%;height:auto;display:block;margin:0 auto;border-radius:4px;background:#fff}
figcaption{font-size:.85rem;color:var(--muted);margin-top:6px;text-align:center}
.src{font-family:ui-monospace,Consolas,monospace;font-size:.76rem;color:var(--muted)}
.formula{background:var(--sunk);border-radius:8px;padding:4px 12px;margin:8px 0;overflow-x:auto}
.katex-display{margin:.6em 0;overflow-x:auto;overflow-y:hidden;padding:2px 0}
.def,.box{overflow-x:auto}
.up{text-align:right;font-size:.85rem;margin:6px 0 0}
.up a{text-decoration:none}
.tbl{overflow-x:auto}
.mdt{overflow-x:auto;margin:8px 0}
.mdt table{border-collapse:collapse;font-size:.92em}
.mdt th,.mdt td{border:1px solid var(--line);padding:5px 10px;text-align:left;vertical-align:top}
.mdt th{background:var(--sunk);font-weight:600}
table{border-collapse:collapse;width:100%;font-size:.92rem}
th,td{border:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}
th{background:var(--sunk)}
#glossary{margin-top:36px;padding-top:14px;border-top:3px solid var(--accent)}
@media print{
  body{font-size:11pt}main{max-width:none;padding:0}.up{display:none}
  .chap,.sec,#glossary{break-after:avoid}figure,.box{break-inside:avoid}
  a{color:inherit;text-decoration:none}
}`;
function openExport() {
  if ($("#xdlg")) return;
  const set = S.set, secs = sectionsOf(set);
  const nCon = ch => set.concepts.filter(c => c.chapter === ch.id).length;
  const box = ch => `<label><input type="checkbox" name="xch" value="${ch.id}" checked> ${esc(chT(ch))} <span class="muted small">(${nCon(ch)})</span></label>`;
  const chapterBoxes = secs.length
    ? secs.map(s => `<div class="secgroup"><div class="sechead">${esc(s.title)}</div><div class="cols">${s.chapters.map(box).join("")}</div></div>`).join("")
    : `<div class="cols">${set.chapters.map(box).join("")}</div>`;
  const anyFig = set.concepts.some(c => c.figures?.length), gl = !!set.glossary?.length;
  const { mat, exp } = setLangs(), M = mat.toUpperCase();
  const langs = [["both", `${M} + ${exp.toUpperCase()}`], ["mat", `${M} only`], ["tr", nativeName(exp)]];
  const d = document.createElement("div");
  d.id = "xdlg"; d.className = "modal";
  d.innerHTML = `<div class="modal-dim"></div>
    <div class="panel setup modal-panel" role="dialog" aria-modal="true" aria-labelledby="xh">
    <h2 id="xh">Download theory</h2>
    <p class="small muted">One HTML file with the theory: no app needed, works offline. Copy it to your phone (cable, cloud drive, a message to yourself) and open it in any browser.</p>
    <fieldset><legend>Chapters</legend>${chapterBoxes}
      <div class="row small" style="margin-top:6px"><a id="xall">all</a><a id="xnone">none</a></div></fieldset>
    ${anyFig || gl ? `<fieldset><legend>Include</legend><div class="row">
      ${anyFig ? `<label id="xfigrow"><input type="checkbox" id="xfig" checked> figures <span class="muted small" id="xfigsz"></span></label>` : ""}
      ${gl ? `<label><input type="checkbox" id="xgl" checked> glossary</label>` : ""}</div></fieldset>` : ""}
    ${hasSwitch() ? `<fieldset><legend>Language</legend><div class="row">${langs.map(([v, t]) =>
      `<label><input type="radio" name="xlang" value="${v}"${L() === v ? " checked" : ""}> ${esc(t)}</label>`).join("")}</div></fieldset>` : ""}
    <div class="row"><button class="btn primary" id="xgo">Download</button><button class="btn" id="xcancel">Cancel</button>
      <span class="spacer"></span><span class="small muted" id="xinfo"></span></div>
    </div>`;
  document.body.appendChild(d);
  const prevFocus = document.activeElement;
  const picked = () => new Set($$("input[name=xch]:checked", d).map(i => i.value));
  let busy = false, figRun = 0;
  const close = () => {
    if (busy) return;
    d.remove();
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("hashchange", close);
    prevFocus?.focus?.({ preventScroll: true });
  };
  function onKey(e) {
    if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "Tab") {   // keep focus inside the dialog
      const f = $$("input,button,a", d).filter(x => !x.disabled && x.offsetParent);
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
      else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
    }
    e.stopPropagation();
  }
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("hashchange", close);
  // figures row: hidden when the chosen chapters have none, otherwise "27 images, ~1.8 MB"
  const update = async () => {
    const ids = picked();
    $("#xgo", d).disabled = !ids.size;
    $("#xinfo", d).textContent = ids.size ? "" : "Pick at least one chapter.";
    if (!anyFig) return;
    const figs = [...new Set(set.concepts.filter(c => ids.has(c.chapter)).flatMap(c => (c.figures || []).map(f => f.src)))];
    $("#xfigrow", d).hidden = !figs.length;
    if (!figs.length) return;
    const run = ++figRun, n = `${figs.length} image${figs.length === 1 ? "" : "s"}`;
    $("#xfigsz", d).textContent = `(${n})`;
    const blobs = await Promise.all(figs.map(src => fetchBlob(`/sets/${S.setId}/${src}`)));
    if (run === figRun) $("#xfigsz", d).textContent = `(${n}, ~${mb(blobs.reduce((a, b) => a + (b?.size || 0), 0) * 4 / 3)})`;
  };
  $$("input[name=xch]", d).forEach(i => i.onchange = update);
  $("#xall", d).onclick = () => { $$("input[name=xch]", d).forEach(i => i.checked = true); update(); };
  $("#xnone", d).onclick = () => { $$("input[name=xch]", d).forEach(i => i.checked = false); update(); };
  $(".modal-dim", d).onclick = close;
  $("#xcancel", d).onclick = close;
  $("#xgo", d).onclick = async () => {
    const o = {
      chapters: picked(), figures: anyFig && $("#xfig", d).checked, glossary: gl && $("#xgl", d).checked,
      lang: $("input[name=xlang]:checked", d)?.value || L(),
    };
    const go = $("#xgo", d);
    busy = true; go.disabled = true; go.textContent = "Building…";
    try {
      const html = await buildExport(o);
      const blob = new Blob([html], { type: "text/html" });
      const name = `${S.setId}-theory${hasSwitch() && o.lang === "tr" ? "-" + exp : ""}.html`;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      busy = false; close();
      if (blob.size > 10 * 1048576) toast(`${name} is ${mb(blob.size)}: large for a phone. Try fewer chapters or no figures.`, 6000);
      else toast(`Downloaded ${name} (${mb(blob.size)})`, 3000);
    } catch (e) {
      busy = false; go.disabled = false; go.textContent = "Download";
      $("#xinfo", d).textContent = "Export failed: " + e.message;
    }
  };
  update();
  $("#xgo", d).focus();
}

/* ---------- graphs: layered left-to-right layout + SVG drawing (main map and prerequisite graph) ---------- */
const GW = 190, GH = 34, GX = 70, GY = 14, GPAD = 20;
/* nodes: concepts; edges: [from, to] = "to builds on from". Column = longest path from a node without prerequisites;
   the columns are top-aligned, in node order. */
function layoutGraph(nodes, edges) {
  const ids = new Set(nodes.map(c => c.id)), preds = {};
  edges.forEach(([a, b]) => { if (ids.has(a) && ids.has(b)) (preds[b] || (preds[b] = [])).push(a); });
  const level = {};
  const lv = (id, stack = new Set()) => {
    if (level[id] != null) return level[id];
    if (stack.has(id)) return 0; stack.add(id);
    const ps = preds[id] || [];
    level[id] = ps.length ? 1 + Math.max(...ps.map(p => lv(p, stack))) : 0;
    return level[id];
  };
  nodes.forEach(c => lv(c.id));
  const nCols = nodes.length ? Math.max(...nodes.map(c => level[c.id])) + 1 : 0;
  const cols = Array.from({ length: nCols }, () => []);
  nodes.forEach(c => cols[level[c.id]].push(c));
  const maxRows = Math.max(0, ...cols.map(c => c.length));
  const pos = {};
  cols.forEach((col, l) => col.forEach((c, r) => pos[c.id] = { x: GPAD + l * (GW + GX), y: GPAD + r * (GH + GY) }));
  return {
    nodes, pos, edges: edges.filter(([a, b]) => pos[a] && pos[b]),
    width: Math.max(0, GPAD * 2 + nCols * (GW + GX) - GX), height: Math.max(0, GPAD * 2 + maxRows * (GH + GY) - GY),
  };
}
/* A cut-out of the "All chapters" map: every node keeps its column and row from that map; columns and rows with
   none of these nodes are squeezed out, so the relative positions stay the same. */
function cutoutLayout(nodes, edges) {
  if (S.fullMap?.setId !== S.setId) {
    const all = [];
    S.set.concepts.forEach(c => (c.depends_on || []).forEach(d => { if (S.byId[d]) all.push([d, c.id]); }));
    S.fullMap = { setId: S.setId, L: layoutGraph(S.set.concepts, all) };
  }
  const fp = S.fullMap.L.pos;
  const xs = [...new Set(nodes.map(c => fp[c.id].x))].sort((a, b) => a - b), ys = [...new Set(nodes.map(c => fp[c.id].y))].sort((a, b) => a - b);
  const pos = Object.fromEntries(nodes.map(c => [c.id, { x: GPAD + xs.indexOf(fp[c.id].x) * (GW + GX), y: GPAD + ys.indexOf(fp[c.id].y) * (GH + GY) }]));
  return {
    nodes, pos, edges: edges.filter(([a, b]) => pos[a] && pos[b]),
    width: Math.max(0, GPAD * 2 + xs.length * (GW + GX) - GX), height: Math.max(0, GPAD * 2 + ys.length * (GH + GY) - GY),
  };
}
/* opts: mid (arrow-marker id, unique per SVG on the page), cls(c) (extra node classes), badge(c) → {text, title} or null,
   dashed (Set of "from>to"), onClick(id). Hover highlights a node's edges. */
function renderGraph(host, L, { mid, cls = () => "", badge = () => null, dashed = new Set(), onClick } = {}) {
  const trunc = (s, n) => s.length > n ? s.slice(0, n - 1) + "…" : s;
  host.innerHTML = `<svg width="${L.width}" height="${L.height}" viewBox="0 0 ${L.width} ${L.height}">
    <defs><marker id="${mid}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="currentColor" opacity=".5"/></marker></defs>
    ${L.edges.map(([a, b]) => { const p = L.pos[a], q = L.pos[b]; const x1 = p.x + GW, y1 = p.y + GH / 2, x2 = q.x, y2 = q.y + GH / 2, mx = (x1 + x2) / 2;
      return `<path class="edge${dashed.has(a + ">" + b) ? " bridge" : ""}" data-a="${esc(a)}" data-b="${esc(b)}" d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2 - 2},${y2}" marker-end="url(#${mid})"/>`; }).join("")}
    ${L.nodes.map(c => { const p = L.pos[c.id], bd = badge(c), ch = S.chapters[c.chapter];
      return `<g class="node${isRead(c.id) ? " read" : ""}${cls(c)}" data-id="${esc(c.id)}" transform="translate(${p.x},${p.y})"><title>${esc(plain(T(c)))}${showTr() && c.term_tr ? " — " + esc(plain(c.term_tr)) : ""}${ch ? "\n" + esc(chT(ch)) : ""}\n${esc(plain(trf(c, "definition")))}</title><rect width="${GW}" height="${GH}" rx="8"/><text x="10" y="${GH / 2 + 4}">${esc(trunc(plain(T(c)), bd ? 23 : 26))}</text>${bd ? `<g class="badge"><title>${esc(bd.title)}</title><rect x="${GW - 27}" y="${GH / 2 - 9}" width="20" height="18" rx="5"/><text x="${GW - 17}" y="${GH / 2 + 4}" text-anchor="middle">${esc(bd.text)}</text></g>` : ""}</g>`; }).join("")}
  </svg>`;
  $$(".node", host).forEach(g => {
    if (onClick) g.onclick = () => onClick(g.dataset.id);
    g.onmouseenter = () => $$(".edge", host).forEach(e => e.classList.toggle("hl", e.dataset.a === g.dataset.id || e.dataset.b === g.dataset.id));
    g.onmouseleave = () => $$(".edge", host).forEach(e => e.classList.remove("hl"));
  });
}
// all transitive prerequisites (depends_on, any chapter) of a concept
function prereqsOf(id) {
  const out = new Set(), st = [id];
  while (st.length) (S.byId[st.pop()]?.depends_on || []).forEach(d => { if (S.byId[d] && !out.has(d) && d !== id) { out.add(d); st.push(d); } });
  return out;
}
// learning order of a set of concepts: topological (prerequisites first), ties broken by set order
function learningOrder(ids) {
  const left = new Set(ids), out = [];
  while (left.size) {
    const ready = [...left].filter(id => !(S.byId[id].depends_on || []).some(d => left.has(d) && d !== id));
    const pick = (ready.length ? ready : [...left]).reduce((a, b) => S.byId[a]._i <= S.byId[b]._i ? a : b);   // a cycle: take the earliest
    out.push(pick); left.delete(pick);
  }
  return out;
}

/* ---------- concept map (layered by dependencies) ----------
   URL: #/<set>/map/<chapterId|all>/<conceptId?>. Picking a chapter or a concept only replaces the URL (no new history
   entry); without a chapter in the URL (the Map tab) the last chapter and concept shown are used
   (settings.mapChapter / mapConcept), else the first chapter. A selected concept opens the prerequisite graph below the map. */
function viewMap(arg, rest, snap) {
  const set = S.set;
  const toCh = v => v === "all" ? "" : S.chapters[v] ? v : null;
  let chId = toCh(arg), sel = S.byId[rest[0]] ? rest[0] : null;
  const url = () => `#/${S.setId}/map/${chId || "all"}${sel ? "/" + encodeURIComponent(sel) : ""}`;
  if (chId == null) {
    chId = toCh(settings().mapChapter) ?? (set.chapters[0]?.id || "");
    if (S.byId[settings().mapConcept]) sel = settings().mapConcept;
  }
  if (location.hash !== url()) replaceHash(url());
  // what the map shows now is what the Map tab reopens next time
  const remember = () => {
    const st = P().settings || (P().settings = {}), ch = chId || "all";
    if (st.mapChapter === ch && st.mapConcept === (sel || undefined)) return;
    st.mapChapter = ch;
    if (sel) st.mapConcept = sel; else delete st.mapConcept;
    saveProgress();
  };
  remember();
  const chNo = Object.fromEntries(set.chapters.map((c, i) => [c.id, i + 1]));
  main.innerHTML = `<div class="row viewhead" style="margin-bottom:4px"><h2 style="margin:0">Concept map</h2><span class="spacer"></span>
    <select id="mch" class="chip" style="padding:6px 10px"><option value="">All chapters</option>${(() => {
      const opt = c => `<option value="${c.id}">${esc(chT(c))}</option>`;
      const secs = sectionsOf(set);
      return secs.length ? secs.map(s => `<optgroup label="${esc(s.title)}">${s.chapters.map(opt).join("")}</optgroup>`).join("") : set.chapters.map(opt).join("");
    })()}</select></div>
    <div class="legend"><span>Arrows point from a concept to what builds on it.</span><span>🟩 understood</span><span>dashed = from another chapter</span><span>Hover to highlight, click to see its prerequisites.</span></div>
    <div class="mapwrap" id="mw"></div>
    <div id="pre"></div>`;
  const draw = () => {
    let nodes = set.concepts.filter(c => !chId || c.chapter === chId);
    const inSet = new Set(nodes.map(c => c.id)), ghosts = new Set();
    if (chId) nodes.forEach(c => (c.depends_on || []).forEach(d => { if (!inSet.has(d) && S.byId[d]) ghosts.add(d); }));
    nodes = [...[...ghosts].map(id => S.byId[id]), ...nodes];
    const edges = [];
    nodes.forEach(c => { if (!ghosts.has(c.id)) (c.depends_on || []).forEach(d => edges.push([d, c.id])); });
    renderGraph($("#mw"), layoutGraph(nodes, edges), { mid: "ah-map", cls: c => ghosts.has(c.id) ? " ghost" : "", onClick: id => select(id) });
    markMain();
  };
  // the selected node, and its prerequisites from the current chapter
  const markMain = () => {
    const pre = sel ? prereqsOf(sel) : new Set();
    $$("#mw .node").forEach(g => {
      const id = g.dataset.id;
      g.classList.toggle("sel", id === sel);
      g.classList.toggle("chain", pre.has(id) && (!chId || S.byId[id].chapter === chId));
    });
    pinEdges($("#mw"));
  };
  // the selected node's own connections (its prerequisites and what builds on it) stay highlighted, as on hover
  const pinEdges = host => host && $$(".edge", host).forEach(e => e.classList.toggle("pin", !!sel && (e.dataset.a === sel || e.dataset.b === sel)));
  const select = (id, scroll = true) => {
    sel = id; replaceHash(url()); remember(); markMain(); drawPre();
    if (scroll && id) $("#pre").scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  const drawPre = () => {
    const host = $("#pre");
    if (!sel) { host.innerHTML = `<p class="small muted maphint">Click a concept to see everything it builds on.</p>`; return; }
    const x = S.byId[sel], pre = prereqsOf(sel);
    const all = [...pre].map(id => S.byId[id]), notRead = all.filter(c => !isRead(c.id)).length;
    const hide = !!settings().mapHideRead;
    const shown = [...all.filter(c => !hide || !isRead(c.id)), x].sort((a, b) => a._i - b._i);
    const vis = new Set(shown.map(c => c.id));
    // edges between shown nodes; a path through hidden (understood) nodes becomes one dashed bridge edge
    const edges = [], dashed = new Set(), seen = new Set();
    const add = (a, b, bridge) => { const k = a + ">" + b; if (seen.has(k)) return; seen.add(k); edges.push([a, b]); if (bridge) dashed.add(k); };
    shown.forEach(c => {
      const direct = (c.depends_on || []).filter(d => S.byId[d] && d !== c.id);
      direct.filter(d => vis.has(d)).forEach(d => add(d, c.id, false));
      const st = direct.filter(d => !vis.has(d)), done = new Set(st);
      while (st.length) (S.byId[st.pop()].depends_on || []).forEach(e => {
        if (!S.byId[e] || done.has(e) || e === c.id) return;
        done.add(e);
        if (vis.has(e)) add(e, c.id, true); else st.push(e);
      });
    });
    const n = all.length, pl = n === 1 ? "prerequisite" : "prerequisites";
    host.innerHTML = `<div class="panel prepanel">
      <div class="row prehead"><div class="pretitle"><h3>To understand ${mdi(T(x))} you need</h3>
        <div class="small muted">${n ? `${mdi(T(x))} · ${n} ${pl} · ${notRead ? `${notRead} not understood yet` : "all understood"}` : ""}</div></div>
        <span class="spacer"></span>
        ${n ? `<label class="chip" title="Hide concepts you marked as understood; dashed arrows bridge the gaps"><input type="checkbox" id="phide"${hide ? " checked" : ""}> hide understood</label>` : ""}
        <button class="btn" id="popen">Open concept</button>
        ${n ? `<button class="btn primary" id="ppath" title="Step through the prerequisites you haven't understood yet, in learning order, ending with this concept">Learning path</button>` : ""}
        <button class="btn icon" id="pclose" title="Clear the selection" aria-label="Clear the selection">✕</button></div>
      ${n ? `<div class="mapwrap prewrap" id="pw"></div>` : `<p class="muted" style="margin:10px 0 0">No prerequisites — a good place to start.</p>`}
    </div>`;
    // "Show its prerequisites" in the drawer is a new history entry, so Back returns to the previous graph
    const ctx = { reroot: id => {
      if (id === sel) return;
      S.mapCarry = { x: $("#mw").scrollLeft, y: $("#mw").scrollTop };
      sel = id; location.hash = url();
    } };
    if (n) {
      renderGraph($("#pw"), cutoutLayout(shown, edges), {
        mid: "ah-pre", dashed,
        cls: c => c.id === sel ? " root" : "",
        badge: c => S.chapters[c.chapter] ? { text: String(chNo[c.chapter]), title: `Chapter ${chNo[c.chapter]}: ${chT(S.chapters[c.chapter])}` } : null,
        onClick: id => openPeek(id, false, { ctx }),
      });
      pinEdges($("#pw"));
      // show the concept itself: right-most column, at its row
      const pw = $("#pw"), r = $(`#pw .node[data-id="${CSS.escape(sel)}"]`)?.transform.baseVal.consolidate()?.matrix;
      pw.scrollLeft = pw.scrollWidth;
      if (r) pw.scrollTop = r.f + GH / 2 - pw.clientHeight / 2;
      $("#phide").onchange = e => { (P().settings || (P().settings = {})).mapHideRead = e.target.checked; saveProgress(); drawPre(); };
      $("#ppath").onclick = () => { const path = [...learningOrder([...pre].filter(id => !isRead(id))), sel]; openPeek(path[0], false, { ctx, path }); };
    }
    $("#popen").onclick = () => openPeek(sel, false, { ctx });
    $("#pclose").onclick = () => select(null, false);
  };
  // "Mark as understood" in the drawer: recolour the main map and redraw the prerequisite graph where it was
  S.onRead = () => {
    const pw = $("#pw"), x = pw?.scrollLeft, y = pw?.scrollTop;
    drawPre();
    if (pw && $("#pw")) { $("#pw").scrollLeft = x; $("#pw").scrollTop = y; }
  };
  $("#mch").onchange = e => {
    chId = e.target.value;
    replaceHash(url()); remember();
    draw();
  };
  draw();
  drawPre();
  $("#mch").value = chId;
  const mw = $("#mw");
  if (snap?.view) {
    mw.scrollLeft = snap.view.x || 0; mw.scrollTop = snap.view.y || 0;
    if ($("#pw")) { $("#pw").scrollLeft = snap.view.px || 0; $("#pw").scrollTop = snap.view.py || 0; }
  } else {
    const carry = S.mapCarry; S.mapCarry = null;
    const g = sel && $(`#mw .node[data-id="${CSS.escape(sel)}"]`);
    if (carry) { mw.scrollLeft = carry.x; mw.scrollTop = carry.y; $("#pre").scrollIntoView({ block: "nearest" }); }
    else if (g) { const r = g.getBBox(), m = g.transform.baseVal.consolidate()?.matrix; if (m) { mw.scrollLeft = m.e + r.width / 2 - mw.clientWidth / 2; mw.scrollTop = m.f + r.height / 2 - mw.clientHeight / 2; } }
  }
  S.viewState = () => ({ x: mw.scrollLeft, y: mw.scrollTop, px: $("#pw")?.scrollLeft || 0, py: $("#pw")?.scrollTop || 0 });
}

const syncHdr = () => document.documentElement.style.setProperty("--hdr", $("header.top").offsetHeight + "px");
new ResizeObserver(syncHdr).observe($("header.top")); syncHdr();
loadOverall().finally(route);
