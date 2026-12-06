/* =====================================================================
   [CRM NAME] — app.js : screens, forms, sending, sync, team link.
   Business rules live in engine.js; words live in i18n.js / templates.js.
   ===================================================================== */
(function () {
"use strict";
const E = window.ENGINE, KEY = "pcrm_v1", TOKKEY = KEY + "_tok";
let L = "en";

/* ---------------------------------------------------------------- utils */
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function t(k, v) {
  const D = window.I18N;
  let s = D[L] && D[L][k] != null ? D[L][k] : D.en[k] != null ? D.en[k] : k;
  if (typeof s === "string" && v) for (const x in v) s = s.split("{" + x + "}").join(v[x] == null ? "" : v[x]);
  return s;
}
const td = () => E.today();
const fd = E.fmtDate, rm = E.fmtRM;
const $ = id => document.getElementById(id);
const val = id => { const x = $(id); return x ? String(x.value || "").trim() : ""; };
const getP = (o, p) => p.split(".").reduce((a, k) => (a == null ? undefined : a[k]), o);
function setP(o, p, v) { const ks = p.split("."); let a = o; ks.slice(0, -1).forEach(k => { if (!a[k] || typeof a[k] !== "object") a[k] = {}; a = a[k]; }); a[ks[ks.length - 1]] = v; }
function rel(s) {
  const n = E.daysBetween(td(), String(s).slice(0, 10));
  if (n === 0) return t("today"); if (n === 1) return t("tomorrow"); if (n === -1) return t("yesterday");
  if (Math.abs(n) > 14) return fd(s);
  return n < 0 ? t("days_ago", { n: -n }) : t("in_days", { n: n });
}
const fmtTime = s => { const m = String(s || "").match(/T(\d{2}):(\d{2})/); if (!m) return ""; const h = +m[1]; return ((h % 12) || 12) + ":" + m[2] + (h >= 12 ? "pm" : "am"); };
const whenTxt = (at, lang) => fd(at) + (fmtTime(at) ? " " + fmtTime(at) : "");

/* ---------------------------------------------------------------- storage (WST pattern) */
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return E.blank();
    const d = JSON.parse(raw), out = Object.assign(E.blank(), d);
    E.COLLS.forEach(c => { if (!Array.isArray(out[c])) out[c] = []; });
    ["done", "snooze", "del", "rm", "settings"].forEach(k => { if (!out[k] || typeof out[k] !== "object") out[k] = {}; });
    if (!Array.isArray(out.log)) out.log = [];
    out.profile = Object.assign(E.blank().profile, d.profile || {});
    out.team = Object.assign(E.blank().team, d.team || {});
    out.sync = Object.assign(E.blank().sync, d.sync || {});
    return out;
  } catch (e) { storageOK = false; return E.blank(); }
}
let storageOK = true, DB = load(), SNAP = null, SNAPM = "";
L = E.LANGS.indexOf(DB.ui) >= 0 ? DB.ui : "en";
const sig = r => JSON.stringify(r, (k, v) => (k === "updatedAt" ? undefined : v));
const metaSig = () => JSON.stringify([DB.profile, DB.settings]);
function resnap() { SNAP = {}; E.COLLS.forEach(c => DB[c].forEach(r => { SNAP[r.id] = sig(r); })); SNAPM = metaSig(); }
function touch() {
  const now = E.stamp(), snap = {};
  let ch = false;
  E.COLLS.forEach(c => DB[c].forEach(r => { const g = sig(r); if (SNAP[r.id] !== g) { r.updatedAt = now; ch = true; } snap[r.id] = g; }));
  Object.keys(SNAP).forEach(id => { if (!(id in snap)) { DB.del[id] = now; ch = true; } });
  const m = metaSig(); if (m !== SNAPM) { DB.metaAt = now; ch = true; }
  SNAP = snap; SNAPM = m;
  return ch;
}
function saveLocal() { try { localStorage.setItem(KEY, JSON.stringify(DB)); storageOK = true; } catch (e) { if (storageOK) toast(t("err_save")); storageOK = false; } }
function save(quiet) {
  const ch = touch();
  if (!quiet) DB.chg = (+DB.chg || 0) + 1;
  saveLocal();
  if (ch && DB.sync.on) syncSoon();
  if (ch && DB.team.url) teamSoon();
}
resnap();

/* settings = defaults ← team (leader-pushed) ← this user */
function SET() {
  const out = JSON.parse(JSON.stringify(DEFAULTS)), add = o => { if (!o) return; Object.keys(o).forEach(k => { if (o[k] && typeof o[k] === "object" && !Array.isArray(o[k]) && out[k] && typeof out[k] === "object" && !Array.isArray(out[k])) Object.assign(out[k], o[k]); else if (o[k] !== undefined && o[k] !== "") out[k] = o[k]; }); };
  add(DB.team.settings); add(DB.settings);
  return out;
}
const find = (col, id) => DB[col].find(r => r.id === id) || null;
const C = id => find("contacts", id), P = id => find("projects", id), Lst = id => find("listings", id), Dl = id => find("deals", id);
const isLeader = () => DB.profile.role === "leader";
function logIt(c, type, k, x) { DB.log.push({ c: c, t: type, k: k || "", x: x ? String(x).slice(0, 300) : "", at: E.stamp() }); }

/* ---------------------------------------------------------------- UI state */
const S = { tab: "today", dk: "new", cq: "", cf: "all", pq: "", ptab: "projects", more: null, period: "month", showSoon: false, showRest: false, ack: {} };
let STACK = [], QUEUE = null, TOAST_T = null, EVENT = null;
const app = document.getElementById("app");

/* ---------------------------------------------------------------- icons */
const I = p => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + "</svg>";
const ICON = {
  today: I('<path d="M3 10h18M7 3v4M17 3v4"/><rect x="3" y="5" width="18" height="16" rx="2"/>'),
  deals: I('<path d="M3 7h18M3 12h18M3 17h12"/>'),
  contacts: I('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.8c1.6.8 2.6 2.5 3 5.2"/>'),
  projects: I('<path d="M3 21V9l7-5 7 5v12"/><path d="M17 21V12h4v9M8 21v-5h4v5M2 21h20"/>'),
  more: I('<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'), wa: I('<path d="M4 20l1.3-4A8 8 0 1 1 8 19z"/>'), copy: I('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'),
  call: I('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>'),
  back: I('<path d="M15 18l-6-6 6-6"/>'), close: I('<path d="M6 6l12 12M18 6L6 18"/>'), gear: I('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  event: I('<path d="M4 4h16v6H4zM6 10v10M18 10v10M9 20h6"/>')
};

/* ---------------------------------------------------------------- small renderers */
const btn = (a, label, cls, data) => '<button type="button" class="btn ' + (cls || "") + '" data-a="' + a + '"' + (data || "") + ">" + label + "</button>";
const dat = o => Object.keys(o || {}).map(k => " data-" + k + '="' + esc(o[k]) + '"').join("");
const chip = (txt, cls) => '<span class="chip ' + (cls || "") + '">' + esc(txt) + "</span>";
const sec = (title, inner, extra) => '<section class="sec"><div class="sec-h"><h2>' + esc(title) + "</h2>" + (extra || "") + "</div>" + inner + "</section>";
const card = (inner, cls) => '<div class="card ' + (cls || "") + '">' + inner + "</div>";
const empty = txt => '<p class="empty">' + esc(txt) + "</p>";
const kv = (k, v) => (v === "" || v == null ? "" : '<div class="kv"><span>' + esc(k) + "</span><b>" + v + "</b></div>");
const langBadge = l => '<span class="badge">' + ({ en: "EN", zh: "中", ms: "BM" }[l] || "EN") + "</span>";
const tempChip = tp => chip(t("temp_" + (tp || "warm")), "t-" + (tp || "warm"));
const flagChips = fl => fl.map(f => chip(t("flag_" + f), "red")).join("");
function stageLabel(kind, st) { return t("st_" + kind + "_" + st); }
const priceCaveat = p => (p && p.priceList ? '<p class="caveat">⚠ ' + esc(t("price_caveat", { v: p.priceList.version || "?", d: fd(p.priceList.date) || "?" })) + "</p>" : '<p class="caveat">⚠ ' + esc(t("price_caveat_none")) + "</p>");

/* ---------------------------------------------------------------- form builder */
/* field: { k, ty: text|tel|date|datetime|num|money|pct|sel|multi|area|check|md, lab, opts:[[v,label]], ph, hint, req } */
function fieldHtml(f, o) {
  let v = getP(o, f.k);
  const id = "f_" + f.k.replace(/\./g, "_"), req = f.req ? " *" : "";
  let input;
  if (f.ty === "sel") input = '<select id="' + id + '">' + (f.blank !== false ? '<option value="">' + esc(t("pick")) + "</option>" : "") + f.opts.map(x => '<option value="' + esc(x[0]) + '"' + (String(v == null ? "" : v) === String(x[0]) ? " selected" : "") + ">" + esc(x[1]) + "</option>").join("") + "</select>";
  else if (f.ty === "multi") input = '<div class="chips" id="' + id + '">' + f.opts.map(x => '<label class="tick"><input type="checkbox" value="' + esc(x[0]) + '"' + ((v || []).indexOf(x[0]) >= 0 ? " checked" : "") + "><span>" + esc(x[1]) + "</span></label>").join("") + "</div>";
  else if (f.ty === "area") input = '<textarea id="' + id + '" placeholder="' + esc(f.ph || "") + '">' + esc(v || "") + "</textarea>";
  else if (f.ty === "check") return '<label class="tick row"><input type="checkbox" id="' + id + '"' + (v ? " checked" : "") + "><span>" + esc(f.lab) + "</span></label>" + (f.hint ? '<p class="hint">' + esc(f.hint) + "</p>" : "");
  else if (f.ty === "md") {
    const p = /^\d{2}-\d{2}$/.test(v || "") ? v.split("-") : ["", ""];
    input = '<div class="row2"><select id="' + id + '_d"><option value="">' + esc(t("day")) + "</option>" + Array.from({ length: 31 }, (_, i) => '<option value="' + E.pad(i + 1) + '"' + (p[1] === E.pad(i + 1) ? " selected" : "") + ">" + (i + 1) + "</option>").join("") +
      '</select><select id="' + id + '_m"><option value="">' + esc(t("month")) + "</option>" + t("months").map((m, i) => '<option value="' + E.pad(i + 1) + '"' + (p[0] === E.pad(i + 1) ? " selected" : "") + ">" + esc(m) + "</option>").join("") + "</select></div>";
  } else {
    const ty = { date: "date", datetime: "datetime-local", num: "number", pct: "number", tel: "tel" }[f.ty] || "text";
    if (f.ty === "money") v = v ? (v / 100).toFixed(2).replace(/\.00$/, "") : "";
    if (f.ty === "datetime" && v) v = String(v).slice(0, 16);
    input = '<input id="' + id + '" type="' + ty + '"' + (f.ty === "money" ? ' inputmode="decimal"' : "") + (f.ty === "pct" ? ' step="0.01" inputmode="decimal"' : "") + ' value="' + esc(v == null ? "" : v) + '" placeholder="' + esc(f.ph || (f.ty === "money" ? "RM" : "")) + '">';
  }
  /* native date pickers follow the phone's locale (may be MM/DD): always echo the date as DD/MM/YYYY */
  if (f.ty === "date" || f.ty === "datetime") input = input.replace("<input ", '<input data-in="dmy" ') + '<span class="hint dmy">' + (v ? esc(fd(v) + (f.ty === "datetime" ? " " + fmtTime(v) : "")) : "") + "</span>";
  return '<label class="field"><span class="lab">' + esc(f.lab) + req + "</span>" + input + (f.hint ? '<span class="hint">' + esc(f.hint) + "</span>" : "") + "</label>";
}
function readField(f) {
  const id = "f_" + f.k.replace(/\./g, "_"), el = $(id);
  if (f.ty === "multi") return el ? Array.from(el.querySelectorAll("input:checked")).map(x => x.value) : [];
  if (f.ty === "check") return !!(el && el.checked);
  if (f.ty === "md") { const d = val(id + "_d"), m = val(id + "_m"); return d && m ? m + "-" + d : ""; }
  const v = val(id);
  if (f.ty === "money") return v ? E.toSen(v) : 0;
  if (f.ty === "num" || f.ty === "pct") return v === "" ? "" : +v;
  if (f.ty === "datetime") return v ? v.slice(0, 16) + ":00" : "";
  return v;
}
const formHtml = (fields, o) => fields.map(f => (f.sec ? "<h4>" + esc(f.sec) + "</h4>" : f.html ? f.html : fieldHtml(f, o))).join("");
function readForm(fields, o) {
  const bad = [];
  fields.forEach(f => { if (!f.k) return; const v = readField(f); if (f.req && (v === "" || v == null || (Array.isArray(v) && !v.length))) bad.push(f.lab); setP(o, f.k, v); });
  return bad;
}
const opts = (arr, pre) => arr.map(v => [v, t((pre || "") + v)]);

/* ---------------------------------------------------------------- sheet stack, toast, confirm */
function openSheet(title, bodyFn, key) {
  STACK.push({ title: title, fn: bodyFn, key: key || "" });
  drawSheet();
}
function drawSheet() {
  let el = $("sheet");
  if (!STACK.length) { if (el) el.remove(); document.body.classList.remove("noscroll"); return; }
  const top = STACK[STACK.length - 1];
  if (!el) { el = document.createElement("div"); el.id = "sheet"; el.className = "overlay anim"; document.body.appendChild(el); setTimeout(() => { el.className = "overlay"; }, 260); }
  document.body.classList.add("noscroll");
  const title = typeof top.title === "function" ? top.title() : top.title;
  el.innerHTML = '<div class="sheet" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><div class="sh-h">' +
    (STACK.length > 1 ? '<button type="button" class="iconbtn" data-a="back" aria-label="' + esc(t("back")) + '">' + ICON.back + "</button>" : "<span></span>") +
    "<h3>" + esc(title) + '</h3><button type="button" class="iconbtn" data-a="close" aria-label="' + esc(t("close")) + '">' + ICON.close + '</button></div><div class="sh-b">' + top.fn() + "</div></div>";
}
function closeSheet() { STACK = []; drawSheet(); render(); }
function back() { STACK.pop(); drawSheet(); if (!STACK.length) render(); }
/* redraw the current sheet (and the screen behind it) after a change */
function refresh() { if (STACK.length) drawSheet(); render(true); }
function toast(msg) {
  let el = $("toast");
  if (!el) { el = document.createElement("div"); el.id = "toast"; el.setAttribute("role", "status"); document.body.appendChild(el); }
  el.textContent = msg; el.className = "show";
  clearTimeout(TOAST_T); TOAST_T = setTimeout(() => { el.className = ""; }, 2600);
}
let CONFIRM = null;
function confirmBox(msg, okLabel, onYes, danger) {
  CONFIRM = onYes;
  openSheet(t("confirm"), () => '<p>' + esc(msg) + '</p><div class="btnrow">' + btn("confirmNo", esc(t("cancel"))) + btn("confirmYes", esc(okLabel || t("ok")), danger ? "danger" : "primary") + "</div>");
}
async function copyText(s) {
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(s); return true; } } catch (e) { /* fall back */ }
  try { const ta = document.createElement("textarea"); ta.value = s; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select(); const ok = document.execCommand("copy"); ta.remove(); return ok; } catch (e) { return false; }
}

/* ---------------------------------------------------------------- messages */
function tplKeyFor(task) {
  if (task.tpl) return task.tpl;
  const k = E.K[task.kind]; if (!k || !k.tpl) return null;
  if (k.tpl === "ntf") return "ntf_" + task.x.stage;
  if (k.tpl === "chk") return "chk_" + task.x.when;
  if (task.kind === "ten_exp" && task.c && task.x && task.x.did) { return "ten_renew"; }
  return k.tpl;
}
function fill(s, c, x) {
  const set = SET(), p = DB.profile, lang = c.lang || "en";
  const d = x && x.did ? Dl(x.did) : null, pr = x && x.pid ? P(x.pid) : d ? P(d.projectId) : null, li = d ? Lst(d.listingId) : x && x.lid ? Lst(x.lid) : null;
  const camp = pr && x && x.camp ? (pr.campaigns || []).find(k => k.id === x.camp) : null;
  const ap = d && x && x.ap ? (d.appts || []).find(a => a.id === x.ap) : null;
  const vars = { name: c.name, me: p.name || "", project: pr ? pr.name : li ? (li.building || li.area) : "", unit: d && d.unit ? d.unit : "", area: pr ? pr.area : li ? li.area : "",
    when: ap ? whenTxt(ap.at, lang) : "", place: ap ? ap.place || (pr && pr.showflat ? pr.showflat.addr : "") : "", campaign: camp ? camp.name : "",
    date: fd((x && (x.to || x.vp || x.end || x.exp)) || (camp && camp.to) || ""), years: x && x.years ? x.years : "",
    plv: pr && pr.priceList ? pr.priceList.version : "?", pld: pr && pr.priceList ? fd(pr.priceList.date) : "?" };
  Object.keys(vars).forEach(k => { s = s.split("{" + k + "}").join(vars[k]); });
  return s.replace(/\s+([,.!?])/g, "$1").replace(/ {2,}/g, " ");
}
function buildMsg(key, c, x) {
  const T = window.TPL[key];
  if (!T) return "";
  const lang = E.LANGS.indexOf(c.lang) >= 0 ? c.lang : "en", set = SET(), p = DB.profile;
  let s = fill(T[lang] || T.en, c, x);
  if (T.promo) s += window.TPL_OPTOUT[lang];
  s += window.TPL_SIGN[lang].replace("{me}", p.name || "[REN]").replace("{renNo}", String(p.renNo || "[REN NO.]").replace(/^\s*REN\s*/i, "")).replace("{agency}", set.agency.name).replace("{regNo}", set.agency.regNo);
  return s;
}
function checksBox(msg, ctx) {
  const iss = E.checkMsg(msg, ctx);
  return iss.length ? '<div class="warnbox" role="alert"><b>⚠ ' + esc(t("ck_title")) + "</b><ul>" + iss.map(k => "<li>" + esc(t("ck_" + k)) + "</li>").join("") + "</ul></div>" : "";
}
function sendWarn(c) {
  const ix = E.logIndex(DB.log), sl = E.silence(ix[c.id], td());
  let h = "";
  const hr = +E.stamp().slice(11, 13);
  if (hr < 9 || hr >= 21) h += '<p class="note amber">' + esc(t("sil_quiet")) + "</p>";
  if (sl.s === "stop") h += '<p class="note red">' + esc(t("sil_stop", { d: fd(sl.d) })) + "</p>";
  else if (sl.s === "perm") h += '<p class="note amber">' + esc(t("sil_perm")) + "</p>";
  else if (sl.s === "wait" || sl.s === "cool") h += '<p class="note red">' + esc(t("sil_cool")) + "</p>";
  else if (sl.n === E.SIL_MAX - 1) h += '<p class="note amber">' + esc(t("sil_2")) + "</p>";
  if (c.optout) h += '<p class="note red">' + esc(t("optout_warn")) + "</p>";
  return h;
}

/* ---------------------------------------------------------------- task sheet & send queue */
let CUR = null;
function taskLabel(k) {
  let s = t("k_" + k.kind);
  if (k.kind === "ntf" || k.kind === "chk") s += " · " + stageLabel(Dl(k.x.did) ? Dl(k.x.did).kind : "new", k.x.stage) + (k.x.when ? " +" + k.x.when : "");
  if (k.kind === "next" && k.x) s = (k.x.txt || t(k.x.k));
  if (k.kind === "comm_chase") s += " (" + k.x.age + "d)";
  if ((k.kind === "anniv" || k.kind === "rpgt" || k.kind === "value_upd") && k.x.years) s += " (" + k.x.years + ")";
  return s;
}
function taskSub(k) {
  const d = k.x && k.x.did ? Dl(k.x.did) : null, p = d ? P(d.projectId) : k.x && k.x.pid ? P(k.x.pid) : null, l = d ? Lst(d.listingId) : k.x && k.x.lid ? Lst(k.x.lid) : null;
  return [p ? p.name : l ? l.building || l.area : "", d && d.unit ? d.unit : "", d && k.kind !== "ntf" && k.kind !== "chk" ? stageLabel(d.kind, d.stage) : ""].filter(Boolean).join(" · ");
}
function taskRow(k) {
  const KK = E.K[k.kind] || { six: 6 }, six = KK.six, late = k.eff < td();
  return '<button type="button" class="row task' + (KK.crit ? " crit" : "") + '" data-a="task" data-id="' + esc(k.id) + '"><span class="six s' + six + '">' + t("six_icon")[six] + "</span><span class=\"rb\"><b>" + esc(k.c.name) + "</b> " + langBadge(k.c.lang) +
    '<span class="sub">' + esc(taskLabel(k)) + (taskSub(k) ? " · " + esc(taskSub(k)) : "") + '</span></span><span class="when' + (late ? " late" : "") + '">' + esc(k.kind === "tag_exp" && k.x && k.x.exp ? "⏰ " + rel(k.x.exp) : rel(k.eff)) + "</span></button>";
}
const allTasks = () => E.openTasks(DB, td(), SET());
function openTask(id) {
  const k = allTasks().find(x => x.id === id);
  if (!k) { toast(t("gone")); return; }
  CUR = k;
  openSheet(() => taskLabel(k), () => taskBody(k), "task");
}
function taskBody(k) {
  const c = k.c, key = tplKeyFor(k), d = k.x && k.x.did ? Dl(k.x.did) : null;
  let h = '<p class="qwho"><b>' + esc(c.name) + "</b> " + langBadge(c.lang) + " · " + esc(E.showPhone(c.phone)) + "</p>";
  h += '<p class="small muted">' + esc(t("due", { d: fd(k.due) })) + (taskSub(k) ? " · " + esc(taskSub(k)) : "") + "</p>";
  const tip = t("tip_" + k.kind); if (tip !== "tip_" + k.kind) h += '<p class="tip">💡 ' + esc(tip) + "</p>";
  if (k.kind === "tag_exp" && d) h += '<div class="warnbox"><b>⏰ ' + esc(t("tag_exp_line", { d: fd(d.tag.exp) })) + "</b></div>";
  if (k.kind === "rpgt") h += '<p class="caveat">⚠ ' + esc(t("rpgt_note")) + "</p>";
  if (key) {
    const msg = buildMsg(key, c, k.x);
    h += sendWarn(c) + '<label class="field"><span class="lab">' + esc(t("msg_edit")) + '</span><textarea id="msg" rows="8" data-in="msg">' + esc(msg) + '</textarea></label><div id="ck">' + checksBox(msg, { project: d ? P(d.projectId) : k.x && k.x.pid ? P(k.x.pid) : null, td: td(), S: SET() }) + "</div>";
    h += c.demo ? '<p class="note">' + esc(t("demo_nosend")) + "</p>" : "";
    h += '<div class="btnrow">' + btn("send", ICON.wa + esc(t("send_wa")), "wa") + btn("copyMsg", ICON.copy + esc(t("copy"))) + "</div>";
  }
  h += '<div class="btnrow">' + btn("markDone", esc(t("mark_done")), key ? "" : "primary") + btn("snooze", esc(t("snooze_1")), "", dat({ n: 1 })) + btn("snooze", esc(t("snooze_7")), "", dat({ n: 7 })) + "</div>";
  h += outcomeChips(c.id);
  h += '<div class="btnrow">' + btn("openContact", esc(t("open_contact")), "ghost", dat({ id: c.id })) + (d ? btn("openDeal", esc(t("open_deal")), "ghost", dat({ id: d.id })) : "") + "</div>";
  return h;
}
const OUTS = ["replied", "interested", "booked", "thinking", "noreply", "no"];
const outcomeChips = cid => '<div class="outs"><span class="small muted">' + esc(t("out_q")) + "</span>" + OUTS.map(o => '<button type="button" class="chip" data-a="out" data-id="' + esc(cid) + '" data-v="' + o + '">' + esc(t("out_" + o)) + "</button>").join("") + "</div>";
function markTask(k, how) { DB.done[k.id] = { s: how, at: E.stamp() }; delete DB.snooze[k.id]; logIt(k.cid, how, k.kind); }
function doSend() {
  const k = CUR; if (!k) return;
  const msg = val("msg"), c = k.c;
  if (!c.demo && !E.validPhone(c.phone)) { toast(t("bad_phone")); return; }
  markTask(k, "sent"); save();
  if (c.demo) { copyText(msg); toast(t("demo_copied")); }
  else window.open(E.waLink(c.phone, msg), "_blank", "noopener");
  if (QUEUE) queueNext(); else { back(); render(); }
}
function setOutcome(cid, o) {
  const c = C(cid); if (!c) return;
  logIt(cid, "out", o);
  if (o === "thinking" || o === "noreply") c.status = { k: o, at: E.stamp() }; else delete c.status;
  if (o === "no") { c.temp = "cold"; }
  if (o === "interested" || o === "booked") c.temp = "hot";
  save(); toast(t("out_saved")); refresh();
}
/* one by one, WST-style */
function startQueue(tasks, title) {
  QUEUE = { list: tasks.filter(k => tplKeyFor(k)), i: 0, sent: 0, title: title || t("q_title") };
  if (!QUEUE.list.length) { QUEUE = null; toast(t("q_empty")); return; }
  queueShow();
}
function queueShow() {
  if (!QUEUE) return;
  if (QUEUE.i >= QUEUE.list.length) { const n = QUEUE.list.length; QUEUE = null; STACK = []; drawSheet(); render(); toast(t("q_fin", { n: n })); return; }
  CUR = QUEUE.list[QUEUE.i];
  STACK = [{ title: () => QUEUE ? QUEUE.title + " · " + (QUEUE.i + 1) + "/" + QUEUE.list.length : "", fn: () => taskBody(CUR) + '<div class="btnrow">' + btn("qskip", esc(t("q_skip")), "ghost") + "</div>", key: "queue" }];
  drawSheet();
}
function queueNext() { QUEUE.i++; queueShow(); }

/* ---------------------------------------------------------------- header & nav */
function header(title, extra) {
  return '<header class="top"><div><p class="brand">' + esc(CONFIG.APP_NAME) + "</p><h1>" + esc(title) + '</h1></div><div class="tr">' + (extra || "") +
    '<div class="lsw">' + E.LANGS.map(l => '<button type="button" data-a="lang" data-v="' + l + '"' + (l === L ? ' class="on" aria-pressed="true"' : "") + ">" + { en: "EN", zh: "中", ms: "BM" }[l] + "</button>").join("") + "</div></div></header>" + agencyBanner() + syncBanner();
}
function agencyBanner() {
  const a = SET().agency;
  return /\[/.test(a.name + a.regNo) || !DB.profile.renNo ? '<button type="button" class="banner" data-a="more" data-v="settings">⚠ ' + esc(t("agency_missing")) + "</button>" : "";
}
function nav() {
  const tabs = [["today", ICON.today], ["deals", ICON.deals], ["contacts", ICON.contacts], ["projects", ICON.projects], ["more", ICON.more]];
  return '<nav class="nav">' + tabs.map(x => '<button type="button" data-a="tab" data-v="' + x[0] + '"' + (S.tab === x[0] ? ' class="on" aria-current="page"' : "") + ">" + x[1] + "<span>" + esc(t("tab_" + x[0])) + "</span></button>").join("") + "</nav>";
}

/* ---------------------------------------------------------------- TODAY */
function viewToday() {
  const now = E.stamp(), set = SET(), T = allTasks(), dt = E.dueToday(T, td(), +set.cap || 0);
  const hr = +now.slice(11, 13), greet = t(hr < 12 ? "greet_m" : hr < 18 ? "greet_a" : "greet_e", { name: DB.profile.name || "" });
  let h = header(greet);
  const n = dt.crit.length + dt.shown.length;
  h += '<div class="hero"><p>' + esc(n ? t("hero_n", { n: n }) : t("hero_zero")) + '</p><div class="btnrow">' +
    (dt.shown.some(k => tplKeyFor(k)) ? btn("startToday", esc(t("start_q", { n: dt.shown.filter(k => tplKeyFor(k)).length })), "primary") : "") +
    btn("newLead", ICON.plus + esc(t("new_lead"))) + btn("eventMode", ICON.event + esc(t("event_mode"))) + (isLeader() ? btn("more", "📊 " + esc(t("m_team")), "", dat({ v: "team" })) : "") + "</div></div>";
  /* speed-to-lead */
  const sp = E.speedAlerts(DB, now, +set.speedMins || 15);
  if (sp.length) h += sec("⚡ " + t("speed_t"), sp.map(x => '<button type="button" class="row' + (x.late ? " crit" : "") + '" data-a="openContact" data-id="' + esc(x.c.id) + '"><span class="rb"><b>' + esc(x.c.name) + "</b> " + langBadge(x.c.lang) + '<span class="sub">' + esc(t("src_" + (x.c.src || "other"))) + '</span></span><span class="when' + (x.late ? " late" : "") + '">' + esc(t("waiting_min", { n: x.mins })) + "</span></button>").join(""));
  if (dt.crit.length) h += sec("🔴 " + t("crit_t"), dt.crit.map(taskRow).join(""));
  /* today's appointments */
  const aps = [];
  DB.deals.forEach(d => (d.appts || []).forEach(a => { if (!a.done && String(a.at).slice(0, 10) === td()) aps.push({ d: d, a: a }); }));
  if (aps.length) h += sec("📅 " + t("appts_today"), aps.sort((x, y) => (x.a.at < y.a.at ? -1 : 1)).map(x => { const c = C(x.d.contactId), p = P(x.d.projectId); return '<button type="button" class="row" data-a="openDeal" data-id="' + esc(x.d.id) + '"><span class="rb"><b>' + esc(fmtTime(x.a.at)) + " · " + esc(c ? c.name : "?") + '</b><span class="sub">' + esc(t("ap_" + (x.a.kind || "showflat")) + " · " + (p ? p.name : x.a.place || "")) + "</span></span></button>"; }).join(""));
  /* festivals: only contacts the agent ticked */
  E.festActive(td()).forEach(f => {
    const list = DB.contacts.filter(c => (c.fest || []).indexOf(f.k) >= 0 && !c.optout && !DB.done[E.festId(c.id, f.k, f.d)]);
    if (list.length) h += sec(E.FESTS.find(x => x.k === f.k).e + " " + t("fest_" + f.k), '<p class="small muted">' + esc(t("fest_line", { n: list.length, d: fd(f.d) })) + "</p>" + btn("festSend", esc(t("fest_send", { n: list.length })), "primary block", dat({ k: f.k, d: f.d })));
  });
  h += sec(t("sec_due"), dt.shown.length ? dt.shown.map(taskRow).join("") : empty(t("nothing_due")), '<span class="num">' + dt.shown.length + "</span>");
  if (dt.rest.length) h += '<button type="button" class="link" data-a="toggle" data-v="showRest">' + esc(t("show_more", { n: dt.rest.length })) + "</button>" + (S.showRest ? dt.rest.map(taskRow).join("") : "");
  h += sec(t("sec_soon"), dt.soon.length ? (S.showSoon ? dt.soon : dt.soon.slice(0, 5)).map(taskRow).join("") + (dt.soon.length > 5 && !S.showSoon ? '<button type="button" class="link" data-a="toggle" data-v="showSoon">' + esc(t("show_more", { n: dt.soon.length - 5 })) + "</button>" : "") : empty(t("nothing_soon")));
  if (!DB.contacts.length && !DB.projects.length) h += card("<h3>" + esc(t("empty_t")) + '</h3><p class="small">' + esc(t("empty_txt")) + '</p><div class="btnrow">' + btn("newLead", esc(t("new_lead")), "primary") + btn("demo", esc(t("load_demo")), "", dat({ v: isLeader() ? "leader" : "ren" })) + "</div>");
  h += backupLine();
  return h;
}
function backupLine() {
  if (DB.sync.on) return "";
  const n = DB.lastBackup ? E.daysBetween(String(DB.lastBackup).slice(0, 10), td()) : -1;
  if (!DB.contacts.filter(c => !c.demo).length || (n >= 0 && n < 7)) return "";
  return '<button type="button" class="banner amber" data-a="exportJson">💾 ' + esc(n < 0 ? t("backup_never") : t("backup_nag", { n: n })) + "</button>";
}

/* ---------------------------------------------------------------- DEALS */
function dealCard(d) {
  const c = C(d.contactId), p = P(d.projectId), l = Lst(d.listingId), fl = E.dealFlags(d, { contact: c, listing: l, td: td() });
  const nx = d.next && E.isDate(d.next.due) ? '<span class="when' + (d.next.due < td() ? " late" : "") + '">' + esc(rel(d.next.due)) + "</span>" : "";
  return '<button type="button" class="row deal" data-a="openDeal" data-id="' + esc(d.id) + '"><span class="rb"><b>' + esc(c ? c.name : "?") + "</b>" + (d.demo ? chip(t("demo"), "demo") : "") +
    '<span class="sub">' + esc([p ? p.name : l ? l.building || l.area : "", d.unit].filter(Boolean).join(" · ")) + "</span>" +
    '<span class="chips">' + (d.cancel ? chip(t("cancelled"), "red") : chip(stageLabel(d.kind, d.stage), "st")) + (E.tagLive(d) ? chip("⏰ " + fd(d.tag.exp), d.tag.exp <= E.addDays(td(), 7) ? "red" : "") : "") + flagChips(fl) + "</span></span>" + nx + "</button>";
}
function viewDeals() {
  let h = header(t("tab_deals"), btn("newDeal", ICON.plus + esc(t("new_deal")), "small", dat({ k: S.dk })));
  h += '<div class="seg">' + ["new", "sub", "rent"].map(k => '<button type="button" data-a="dk" data-v="' + k + '"' + (S.dk === k ? ' class="on"' : "") + ">" + esc(t("kind_" + k)) + " <span>" + DB.deals.filter(d => d.kind === k && E.isOpen(d)).length + "</span></button>").join("") + "</div>";
  const ds = DB.deals.filter(d => d.kind === S.dk);
  if (!ds.length) return h + empty(t("no_deals"));
  E.PIPES[S.dk].forEach(st => {
    const g = ds.filter(d => !d.cancel && d.stage === st);
    if (g.length) h += sec(stageLabel(S.dk, st), g.map(dealCard).join(""), '<span class="num">' + g.length + "</span>");
  });
  const cx = ds.filter(d => d.cancel);
  if (cx.length) h += sec(t("cancelled"), cx.map(dealCard).join(""), '<span class="num">' + cx.length + "</span>");
  if (S.dk !== "new") h += sec(t("listings"), DB.listings.filter(l => (S.dk === "rent") === (l.type === "rent")).map(listingRow).join("") || empty(t("no_listings")), btn("newListing", ICON.plus, "small", dat({ v: S.dk === "rent" ? "rent" : "sale" })));
  return h;
}

/* ---------------------------------------------------------------- deal detail */
function openDeal(id) { openSheet(() => { const d = Dl(id), c = d && C(d.contactId); return c ? c.name + " · " + t("kind_" + d.kind) : t("deal"); }, () => dealBody(id), "deal"); }
function dealFields(d) {
  const F = [], pr = P(d.projectId), set = SET();
  const paid = opts(E.PAID_TO, "paidto_");
  if (d.kind === "new") F.push({ k: "projectId", ty: "sel", lab: t("project"), opts: DB.projects.filter(p => p.status !== "archived").map(p => [p.id, p.name]) });
  if (d.kind !== "new") F.push({ k: "listingId", ty: "sel", lab: t("listing"), opts: DB.listings.filter(l => (d.kind === "rent") === (l.type === "rent")).map(l => [l.id, (l.building || l.area) + " " + (l.unit || "")]) });
  if (d.kind === "sub") F.push({ k: "side", ty: "sel", lab: t("side"), opts: opts(["buyer", "seller", "both"], "side_") });
  if (d.kind === "rent") F.push({ k: "side", ty: "sel", lab: t("side"), opts: opts(["tenant", "landlord", "both"], "side_") }, { k: "contact2", ty: "sel", lab: t("other_party"), opts: DB.contacts.filter(c => c.id !== d.contactId).map(c => [c.id, c.name]) });
  F.push({ k: "unit", ty: "text", lab: t("unit") });
  if (d.kind === "rent") F.push({ k: "rent", ty: "money", lab: t("rent_month") });
  else F.push({ k: "price", ty: "money", lab: d.kind === "new" ? t("spa_price") : t("price") });
  if (d.kind === "new") F.push({ k: "netPrice", ty: "money", lab: t("net_price"), hint: t("net_price_h") }, { k: "purpose", ty: "sel", lab: t("purpose"), opts: opts(["own", "investment"], "purpose_") },
    { sec: t("sec_booking") }, { k: "booking.fee", ty: "money", lab: t("booking_fee") }, { k: "booking.paidTo", ty: "sel", lab: t("paid_to"), opts: paid, hint: t("paid_to_h") }, { k: "booking.at", ty: "date", lab: t("booking_date") },
    { k: "tag.at", ty: "date", lab: t("tag_date"), hint: pr && pr.tagDays ? t("tag_auto", { n: pr.tagDays }) : t("tag_none") }, { k: "tag.exp", ty: "date", lab: t("tag_exp"), hint: t("tag_exp_h") },
    { sec: t("sec_spa_vp") }, { k: "spa.lawyer", ty: "text", lab: t("lawyer") }, { k: "vpExp", ty: "date", lab: t("vp_exp"), hint: pr && pr.vpDate ? t("vp_proj", { d: fd(pr.vpDate) }) : "" });
  if (d.kind === "sub") F.push({ sec: t("sec_sub") }, { k: "consent.need", ty: "check", lab: t("consent_need") }, { k: "consent.applied", ty: "date", lab: t("consent_applied") }, { k: "consent.approved", ty: "date", lab: t("consent_approved") },
    { k: "completionDue", ty: "date", lab: t("completion_due"), hint: t("completion_h", { m: set.subsale.completionMonths, e: set.subsale.extensionMonths }) }, { k: "spa.lawyer", ty: "text", lab: t("lawyer") }, { k: "spa.lawyer2", ty: "text", lab: t("lawyer_other") });
  if (d.kind === "rent") F.push({ sec: t("sec_tenancy") }, { k: "tenancy.from", ty: "date", lab: t("ten_from") }, { k: "tenancy.to", ty: "date", lab: t("ten_to") }, { k: "taStamped", ty: "date", lab: t("ta_stamped") },
    { k: "checklist", ty: "multi", lab: t("inventory"), opts: opts(["keys", "access", "meter", "aircon", "furniture", "photos", "defects"], "inv_") }, { k: "photos", ty: "text", lab: t("photo_link"), ph: "https://" },
    { k: "refund", ty: "sel", lab: t("deposit_refund"), opts: opts(["na", "pending", "refunded", "partial"], "refund_") });
  if (d.kind !== "rent") F.push({ k: "lockin.years", ty: "num", lab: t("lockin_years"), hint: t("lockin_h") });
  F.push({ sec: t("sec_cobroke") }, { k: "cobroke.agentId", ty: "sel", lab: t("cobroke_agent"), opts: DB.partners.filter(x => x.kind === "cobroke").map(x => [x.id, x.name + " (" + (x.firm || "") + ")"]) }, { k: "cobroke.pct", ty: "pct", lab: t("cobroke_pct") });
  return F;
}
function stepper(d) {
  const order = E.PIPES[d.kind], i = E.stageIdx(d);
  return '<ol class="stepper">' + order.map((st, j) => '<li class="' + (j < i ? "done" : j === i ? "cur" : "") + '"><span>' + esc(stageLabel(d.kind, st)) + "</span>" + (E.stageAt(d, st) ? "<em>" + fd(E.stageAt(d, st)) + "</em>" : "") + "</li>").join("") + "</ol>";
}
function dealBody(id) {
  const d = Dl(id); if (!d) return empty(t("gone"));
  const c = C(d.contactId), p = P(d.projectId), l = Lst(d.listingId), set = SET(), fl = E.dealFlags(d, { contact: c, listing: l, td: td() });
  const order = E.PIPES[d.kind], nxt = order[E.stageIdx(d) + 1];
  let h = "";
  if (d.cancel) h += '<div class="warnbox"><b>' + esc(t("cancelled")) + " · " + fd(d.cancel.at) + "</b><p>" + esc(t("cx_" + d.cancel.reason)) + " · " + esc(t("refund") + ": " + t("refund_" + d.cancel.refund)) + (d.cancel.note ? " · " + esc(d.cancel.note) : "") + "</p>" +
    (d.comm && d.comm.clawback ? "<p><b>" + esc(t("clawback")) + ": " + rm(d.comm.clawback.amount) + "</b> · " + esc(t("cb_" + d.comm.clawback.status)) + "</p>" + btn("cbStatus", esc(t("cb_mark_settled")), "small", dat({ id: d.id })) : "") + "</div>";
  if (fl.length) h += '<div class="warnbox">' + fl.map(f => "<p>⚠ " + esc(t("flagx_" + f)) + "</p>").join("") + "</div>";
  h += '<div class="qhead"><p><b>' + esc(c ? c.name : "?") + "</b> " + (c ? langBadge(c.lang) : "") + "</p><p class=\"small muted\">" + esc([p ? p.name : l ? (l.building || l.area) : "", d.unit, d.price ? rm(d.price) : d.rent ? rm(d.rent) + "/" + t("mo") : ""].filter(Boolean).join(" · ")) + "</p>" +
    (c ? '<div class="btnrow">' + (E.validPhone(c.phone) ? '<a class="btn wa" href="' + esc(E.waLink(c.phone)) + '" target="_blank" rel="noopener">' + ICON.wa + "WhatsApp</a>" + '<a class="btn" href="tel:+' + esc(c.phone) + '" data-a="callLog" data-id="' + esc(c.id) + '">' + ICON.call + esc(t("call")) + "</a>" : "") + btn("openContact", esc(t("open_contact")), "ghost", dat({ id: c.id })) + "</div>" : "") + "</div>";
  if (p && d.kind === "new") h += priceCaveat(p);
  h += stepper(d);
  if (!d.cancel) {
    h += '<div class="btnrow">' + (nxt ? btn("advance", "→ " + esc(stageLabel(d.kind, nxt)), "primary", dat({ id: d.id, v: nxt })) : "") + btn("stagePick", esc(t("other_stage")), "", dat({ id: d.id })) + btn("cancelDeal", esc(t("cancel_deal")), "danger ghost", dat({ id: d.id })) + "</div>";
    h += card("<h4>" + esc(t("next_action")) + "</h4>" + fieldHtml({ k: "next.txt", ty: "text", lab: t("next_what"), ph: d.next ? t(d.next.k) : "" }, d) + fieldHtml({ k: "next.due", ty: "date", lab: t("next_due") }, d) + btn("saveNext", esc(t("save")), "small", dat({ id: d.id })));
  }
  /* I-Notify quick send for the current stage */
  const ntfKey = "ntf_" + d.stage;
  if (c && window.TPL[ntfKey]) h += btn("tplSend", "🔔 " + esc(t("send_ntf", { s: stageLabel(d.kind, d.stage) })), "block", dat({ id: c.id, k: ntfKey, did: d.id }));
  /* appointments */
  h += sec(t("appts"), (d.appts || []).slice().sort((a, b) => (a.at < b.at ? 1 : -1)).map(a => '<div class="row static"><span class="rb"><b>' + esc(whenTxt(a.at)) + "</b> " + esc(t("ap_" + (a.kind || "showflat"))) + '<span class="sub">' + esc(a.place || "") + (a.done ? " · " + esc(t("res_" + (a.result || "done"))) : "") + "</span></span>" +
    (a.done ? "" : btn("apDone", esc(t("ap_result")), "small", dat({ id: d.id, v: a.id }))) + "</div>").join("") || empty(t("no_appts")), btn("apAdd", ICON.plus, "small", dat({ id: d.id })));
  /* loans (new + subsale) */
  if (d.kind !== "rent") h += sec(t("loans"), (d.loans || []).map((x, i) => '<div class="row static"><span class="rb"><b>' + esc(x.bank) + "</b> " + chip(t("loan_" + x.st), x.st === "approved" ? "green" : x.st === "rejected" ? "red" : "") + '<span class="sub">' + esc(t("submitted") + " " + fd(x.at)) + (x.lo ? " · LO " + fd(x.lo) : "") + (x.banker ? " · " + esc(x.banker) : "") + "</span></span>" +
    '<select data-ch="loanSt" data-id="' + esc(d.id) + '" data-v="' + i + '" aria-label="' + esc(t("status")) + '">' + ["submitted", "approved", "rejected", "withdrawn"].map(s => '<option value="' + s + '"' + (x.st === s ? " selected" : "") + ">" + esc(t("loan_" + s)) + "</option>").join("") + "</select></div>").join("") || empty(t("no_loans")), btn("loanAdd", ICON.plus, "small", dat({ id: d.id })));
  /* deposits */
  h += sec(t("deposits"), (d.deposits || []).map(x => '<div class="row static"><span class="rb"><b>' + esc(t("dep_" + x.type)) + " · " + rm(x.amount) + '</b><span class="sub">' + esc(t("paid_to") + ": " + t("paidto_" + x.paidTo)) + " · " + fd(x.at) + "</span></span>" + (x.paidTo === "other" ? chip(t("flag_deposit"), "red") : "") + "</div>").join("") || empty(t("no_deposits")), btn("depAdd", ICON.plus, "small", dat({ id: d.id })));
  /* commission */
  h += commSection(d, p, set);
  /* details form */
  const F = dealFields(d);
  h += '<details class="card"><summary>' + esc(t("details")) + "</summary>" + formHtml(F, d) + btn("saveDeal", esc(t("save")), "primary block", dat({ id: d.id })) + "</details>";
  h += '<p class="small muted">' + esc(t("created", { d: fd(d.createdAt) })) + '</p><div class="btnrow">' + btn("delDeal", esc(t("delete")), "danger ghost small", dat({ id: d.id })) + "</div>";
  return h;
}
function commSection(d, p, set) {
  const k = E.commCalc(d, p, set), cs = E.commSummary(d, p, set, td()), c = d.comm || {};
  let h = '<div class="commgrid">' + kv(t("c_gross"), rm(k.gross)) + (k.cobroke ? kv(t("c_cobroke"), "−" + rm(k.cobroke)) : "") + kv(t("c_ourside"), rm(k.ourSide)) + kv(t("c_renshare"), rm(k.renShare)) +
    (k.override ? kv(t("c_override"), rm(k.override) + " (" + t("ov_" + (c.ovBy || set.comm.overrideFundedBy)) + ")") : "") + kv(t("c_rennet"), "<span class=\"big\">" + rm(k.renNet) + "</span>") + "</div>";
  h += (cs.rows || []).map(r => {
    const st = r.t.status || "none", age = st === "claimed" && E.isDate(r.t.claimAt) ? E.daysBetween(r.t.claimAt, td()) : 0, tier = E.AGE(age);
    const nextSt = { none: "claimed", claimed: "received", received: "paid" }[st];
    return '<div class="row static tr age' + tier + '"><span class="rb"><b>' + esc(r.t.label || "") + (r.t.pct ? " · " + r.t.pct + "%" : "") + "</b> " + chip(t("trs_" + st), st === "paid" ? "green" : st === "void" ? "" : st === "claimed" ? "amber" : "") +
      '<span class="sub">' + esc(t("c_gross")) + " " + rm(r.gross) + " · " + esc(t("c_rennet")) + " " + rm(r.renNet) + (st === "claimed" ? " · " + esc(t("aging_days", { n: age })) + (r.t.with ? " · " + esc(t("pend_" + r.t.with)) : "") : "") + "</span></span>" +
      (nextSt && !d.cancel ? btn("trNext", esc(t("tr_to_" + nextSt)), "small", dat({ id: d.id, v: r.t.id })) : "") + "</div>";
  }).join("");
  const F = [{ k: "comm.rate", ty: "pct", lab: t("c_rate"), hint: p ? t("c_rate_proj", { r: p.commRate || "?", b: t("basis_" + (p.commBasis || "spa")) }) : "" }, { k: "comm.months", ty: "num", lab: t("c_months") }, { k: "comm.fixed", ty: "money", lab: t("c_fixed") },
    { k: "comm.renPct", ty: "pct", lab: t("c_renpct"), hint: t("c_default", { v: set.comm.renPct }) }, { k: "comm.ovOn", ty: "check", lab: t("c_ov_on") }, { k: "comm.ovPct", ty: "pct", lab: t("c_ovpct") },
    { k: "comm.ovBy", ty: "sel", lab: t("c_ovby"), opts: opts(["agency", "ren"], "ov_") }, { k: "comm.tax", ty: "text", lab: t("c_tax"), hint: t("c_tax_h") }];
  const Fx = F.filter(f => (d.kind === "rent" ? f.k !== "comm.rate" : f.k !== "comm.months") && (f.k.indexOf("comm.ov") < 0 || isLeader() || set.comm.overrideOn));
  h += '<details><summary class="small">' + esc(t("c_edit")) + "</summary>" + formHtml(Fx, d) +
    field(t("c_tranches"), '<textarea id="f_tr" rows="3" placeholder="' + esc(t("c_tranches_ph")) + '">' + esc(((c.tranches) || []).map(x => x.label + " | " + (x.pct || "")).join("\n")) + "</textarea>", t("c_tranches_h")) +
    btn("saveComm", esc(t("save")), "small", dat({ id: d.id })) + "</details>";
  return sec("💰 " + t("commission"), h);
}
const field = (lab, input, hint) => '<label class="field"><span class="lab">' + esc(lab) + "</span>" + input + (hint ? '<span class="hint">' + esc(hint) + "</span>" : "") + "</label>";

/* ---------------------------------------------------------------- contacts */
function contactRow(c) {
  const ds = E.dealsOf(DB, c.id).filter(E.isOpen), d = ds[0];
  return '<button type="button" class="row" data-a="openContact" data-id="' + esc(c.id) + '"><span class="rb"><b>' + esc(c.name) + "</b> " + langBadge(c.lang) + (c.demo ? chip(t("demo"), "demo") : "") +
    '<span class="sub">' + esc((c.roles || []).map(r => t("role_" + r)).join(", ") + (d ? " · " + stageLabel(d.kind, d.stage) : "")) + '</span><span class="chips">' + tempChip(c.temp) + (c.optout ? chip(t("optout_flag"), "red") : "") + (c.conflict ? chip(t("dup_flag"), "red") : "") + "</span></span></button>";
}
function viewContacts() {
  let h = header(t("tab_contacts"), btn("newLead", ICON.plus + esc(t("new")), "small"));
  h += '<input class="search" type="search" id="cq" data-in="cq" placeholder="' + esc(t("search_ph")) + '" value="' + esc(S.cq) + '">';
  const F = ["all", "hot", "warm", "cold", "dormant", "investor", "landlord", "tenant", "seller", "opps"];
  h += '<div class="chips scroll">' + F.map(f => '<button type="button" class="chip' + (S.cf === f ? " on" : "") + '" data-a="cf" data-v="' + f + '">' + esc(t("cf_" + f)) + "</button>").join("") + "</div>";
  if (S.cf === "opps") {
    const xs = E.crossSell(DB, td(), SET());
    return h + sec(t("opps"), xs.length ? xs.map(x => '<button type="button" class="row" data-a="openContact" data-id="' + esc(x.c.id) + '"><span class="rb"><b>' + esc(x.c.name) + '</b><span class="sub">💡 ' + esc(t("xs_" + x.k, { p: x.p ? x.p.name : "" })) + "</span></span></button>").join("") : empty(t("no_opps")));
  }
  const q = S.cq.toLowerCase(), qd = q.replace(/\D/g, "");
  const list = DB.contacts.filter(c => {
    if (S.cf !== "all" && E.TEMPS.indexOf(S.cf) >= 0 && c.temp !== S.cf) return false;
    if (E.ROLES.indexOf(S.cf) >= 0 && (c.roles || []).indexOf(S.cf) < 0) return false;
    return !q || String(c.name).toLowerCase().indexOf(q) >= 0 || (qd.length >= 3 && String(c.phone).indexOf(qd) >= 0);
  }).sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
  return h + (list.length ? '<div class="list">' + list.map(contactRow).join("") + "</div>" : empty(t("no_match")));
}
function contactFields(isNew) {
  return [{ k: "name", ty: "text", lab: t("name"), req: true, ph: t("name_ph") }, { k: "phone", ty: "tel", lab: t("phone"), req: true, ph: "012-345 6789" },
    { k: "lang", ty: "sel", lab: t("msg_lang"), blank: false, opts: [["en", "English"], ["zh", "中文"], ["ms", "Bahasa Melayu"]], hint: t("msg_lang_h") },
    { k: "roles", ty: "multi", lab: t("roles"), opts: opts(E.ROLES, "role_") }, { k: "temp", ty: "sel", lab: t("temperature"), blank: false, opts: opts(E.TEMPS, "temp_") },
    { k: "src", ty: "sel", lab: t("source"), opts: opts(E.SOURCES, "src_") }, { k: "eventId", ty: "sel", lab: t("event"), opts: DB.events.map(e => [e.id, e.name + " (" + fd(e.date) + ")"]) },
    { k: "refBy", ty: "sel", lab: t("referred_by"), opts: DB.contacts.filter(x => !x.demo).map(x => [x.id, x.name]) },
    { k: "interest", ty: "multi", lab: t("interest"), opts: DB.projects.filter(p => p.status !== "archived").map(p => [p.id, p.name]) },
    { k: "bumi", ty: "sel", lab: t("bumi_status"), opts: opts(["yes", "no"], "bumi_"), hint: t("bumi_h") },
    { k: "bday", ty: "md", lab: t("bday") }, { k: "consent.yes", ty: "check", lab: t("consent"), hint: t("consent_h") }, { k: "consent.how", ty: "sel", lab: t("consent_how"), opts: opts(["verbal", "whatsapp", "form"], "how_") },
    { k: "notes", ty: "area", lab: t("notes"), ph: t("notes_ph") }];
}
function newContact(pre) {
  const o = Object.assign({ id: "", lang: L, roles: ["buyer"], temp: "warm", consent: {} }, pre || {});
  openSheet(t("new_contact"), () => formHtml(contactFields(true), o) + '<div id="dupbox"></div>' + btn("saveContact", esc(t("save")), "primary block", dat({ id: "" })), "cform");
}
function editContact(id) { const c = C(id); openSheet(t("edit_contact"), () => formHtml(contactFields(false), c) + btn("saveContact", esc(t("save")), "primary block", dat({ id: id })), "cform"); }
async function saveContact(id) {
  const isNew = !id, c = isNew ? { id: E.uid("c"), createdAt: E.stamp(), leadAt: E.stamp() } : C(id), wasC = c.consent && c.consent.yes;
  const tmp = JSON.parse(JSON.stringify(c));
  const bad = readForm(contactFields(isNew), tmp);
  if (bad.length) { toast(t("required", { x: bad.join(", ") })); return; }
  const ph = E.normPhone(tmp.phone);
  if (!E.validPhone(ph)) { toast(t("bad_phone")); return; }
  const sens = E.sensitiveIn(tmp.notes);
  if (sens.length && !S.ack.sens) { S.ack.sens = true; const b = $("dupbox") || $("sh-b"); toast(t("sens_warn")); if ($("dupbox")) $("dupbox").innerHTML = '<div class="warnbox">' + esc(t("sens_warn")) + "</div>"; return; }
  S.ack.sens = false;
  /* duplicate check: my own contacts first, then the team's phone hashes. Never merge. */
  if (isNew && !S.ack.dup) {
    const mine = DB.contacts.find(x => x.phone === ph);
    if (mine) { $("dupbox").innerHTML = '<div class="warnbox">' + esc(t("dup_mine", { n: mine.name })) + btn("openContact", esc(t("open_contact")), "small", dat({ id: mine.id })) + "</div>"; return; }
    const hit = await dupCheck(ph);
    if (hit) { S.ack.dup = hit; $("dupbox").innerHTML = '<div class="warnbox"><b>' + esc(t("dup_team", { n: hit.name, d: fd(hit.at) })) + "</b><p class=\"small\">" + esc(t("dup_team_h")) + '</p><div class="btnrow">' + btn("saveContact", esc(t("dup_keep")), "danger", dat({ id: "" })) + btn("back", esc(t("dup_dont"))) + "</div></div>"; return; }
  }
  Object.assign(c, tmp, { phone: ph });
  if (isNew && S.ack.dup) c.conflict = { owner: S.ack.dup.name, at: S.ack.dup.at, member: S.ack.dup.member };
  S.ack.dup = false;
  if (c.consent && c.consent.yes && !wasC) c.consent.at = td();
  E.cleanContact(c);
  if (EVENT && isNew) { c.eventId = EVENT.id; c.src = EVENT.type; }
  if (isNew) { DB.contacts.push(c); logIt(c.id, "new", c.src || ""); }
  save(); toast(t("saved"));
  STACK.pop();
  if (EVENT && isNew) { EVENT.n++; eventForm(); return; }
  if (isNew) openContact(c.id); else refresh();
}
function openContact(id) { openSheet(() => (C(id) || {}).name || "", () => contactBody(id), "contact"); }
function contactBody(id) {
  const c = C(id); if (!c) return empty(t("gone"));
  const set = SET(), ds = E.dealsOf(DB, id), reqs = DB.reqs.filter(r => r.contactId === id), ix = E.logIndex(DB.log), sl = E.silence(ix[id], td());
  let h = '<div class="qhead"><p>' + langBadge(c.lang) + " " + esc(E.showPhone(c.phone)) + " " + tempChip(c.temp) + (c.optout ? chip(t("optout_flag"), "red") : "") + "</p>";
  if (c.conflict) h += '<div class="warnbox">' + esc(t("dup_line", { n: c.conflict.owner, d: fd(c.conflict.at) })) + "</div>";
  h += '<div class="btnrow">' + (E.validPhone(c.phone) ? '<a class="btn wa" href="' + esc(E.waLink(c.phone)) + '" target="_blank" rel="noopener" data-a="waLog" data-id="' + esc(id) + '">' + ICON.wa + "WhatsApp</a><a class=\"btn\" href=\"tel:+" + esc(c.phone) + '" data-a="callLog" data-id="' + esc(id) + '">' + ICON.call + esc(t("call")) + "</a>" : "") + btn("editContact", esc(t("edit")), "ghost", dat({ id: id })) + "</div></div>";
  if (sl.s !== "ok") h += '<p class="note amber">🔕 ' + esc(t("sil_state_" + sl.s, { d: fd(sl.d) })) + "</p>";
  h += outcomeChips(id);
  /* deals */
  h += sec(t("deals"), ds.map(dealCard).join("") || empty(t("no_deals")), btn("newDeal", ICON.plus, "small", dat({ c: id, k: "new" })));
  const pf = E.portfolio(DB, id);
  if (pf.length > 1 || (c.roles || []).indexOf("investor") >= 0) h += sec("🏢 " + t("portfolio"), pf.map(d => { const p = P(d.projectId); return kv((p ? p.name : t("kind_" + d.kind)) + " " + (d.unit || ""), esc(d.vpExp || (p && p.vpDate) ? "VP " + fd(d.vpExp || p.vpDate) : stageLabel(d.kind, d.stage))); }).join("") || empty(t("no_units")));
  /* requirements + matching */
  h += sec(t("requirements"), reqs.map(r => {
    const m = E.matchesFor(r, DB.projects, DB.listings, td(), set);
    return card('<p><b>' + esc(t("mode_" + (r.mode || "buy"))) + "</b> · " + esc([(r.areas || []).join(", "), r.max ? rm(r.min || 0) + "–" + rm(r.max) : "", (r.types || []).map(x => t("pt_" + x)).join("/"), r.rooms ? r.rooms + "+ " + t("rooms") : ""].filter(Boolean).join(" · ")) + "</p>" +
      (m.length ? m.slice(0, 5).map(x => { const it = x.kind === "project" ? P(x.id) : Lst(x.id); return '<div class="row static"><span class="rb"><b>' + esc(it.name || it.building || it.area) + "</b> " + chip(x.score + "%", x.score >= 85 ? "green" : "") + "</span>" + btn("tplSend", ICON.wa, "small wa", dat({ id: id, k: x.kind === "project" ? "match_project" : "match_listing", pid: x.kind === "project" ? x.id : "", lid: x.kind === "listing" ? x.id : "" })) + "</div>"; }).join("") : '<p class="small muted">' + esc(t("no_matches")) + "</p>") +
      btn("editReq", esc(t("edit")), "small ghost", dat({ id: r.id })));
  }).join("") || empty(t("no_reqs")), btn("newReq", ICON.plus, "small", dat({ c: id })));
  /* I-Care festivals: ticked, never guessed */
  h += sec("❤️ " + t("fest_tick"), '<p class="small muted">' + esc(t("fest_tick_h")) + '</p><div class="chips">' + E.FESTS.map(f => '<label class="tick"><input type="checkbox" data-ch="fest" data-id="' + esc(id) + '" data-v="' + f.k + '"' + ((c.fest || []).indexOf(f.k) >= 0 ? " checked" : "") + "><span>" + f.e + " " + esc(t("fest_" + f.k)) + "</span></label>").join("") + "</div>");
  /* compliance */
  const k = c.kyc || {};
  h += sec("🛡 " + t("compliance"), kv(t("kyc"), k.done ? "✅ " + fd(k.at) + " · " + esc(k.by) : "❌ " + esc(t("kyc_no"))) + (k.done ? kv(t("funds_noted"), k.funds ? "✅" : "❌") + kv(t("pep"), esc(t("pep_" + (k.pep || "unknown")))) : "") +
    kv(t("consent"), c.consent && c.consent.yes ? "✅ " + fd(c.consent.at) + " · " + esc(t("how_" + (c.consent.how || "verbal"))) : "❌") + kv(t("optout"), c.optout ? "🚫 " + fd(c.optout.at) : "—") +
    ((c.roles || []).indexOf("tenant") >= 0 ? kv(t("workpass"), c.workPass ? (c.workPass.valid ? "✅ " : "❌ ") + fd(c.workPass.to) : "—") : "") +
    '<div class="btnrow">' + btn("kycEdit", esc(t("kyc_edit")), "small", dat({ id: id })) + btn("optToggle", esc(c.optout ? t("optin") : t("optout_mark")), "small ghost", dat({ id: id })) + "</div>");
  /* future follow-up */
  h += sec(t("fu"), (c.fu || []).filter(x => !DB.done[id + "|fu_" + x.id]).map(x => kv(fd(x.at), esc(x.note || ""))).join("") || empty(t("no_fu")), btn("fuAdd", ICON.plus, "small", dat({ id: id })));
  /* history */
  const hist = DB.log.filter(e => e.c === id).slice(-25).reverse();
  h += '<details class="card"><summary>' + esc(t("history")) + " (" + hist.length + ")</summary>" + (hist.map(e => '<p class="small"><b>' + fd(e.at) + "</b> " + esc(histTxt(e)) + "</p>").join("") || empty(t("no_history"))) +
    field(t("add_note"), '<input id="hnote" type="text">') + btn("addNote", esc(t("save")), "small", dat({ id: id })) + "</details>";
  h += '<div class="btnrow">' + btn("delContact", esc(t("delete")), "danger ghost small", dat({ id: id })) + "</div>";
  return h;
}
function histTxt(e) {
  if (e.t === "sent") return t("h_sent", { x: t("k_" + e.k) !== "k_" + e.k ? t("k_" + e.k) : e.k });
  if (e.t === "out") return t("h_out", { x: t("out_" + e.k) });
  if (e.t === "stage") return t("h_stage", { x: e.x });
  if (e.t === "note") return "📝 " + e.x;
  return t("h_" + e.t) !== "h_" + e.t ? t("h_" + e.t, { x: e.x }) : e.t + " " + (e.x || "");
}

/* ---------------------------------------------------------------- new deal / requirement / KYC */
function newDeal(kind, cid) {
  const o = { kind: kind || "new", contactId: cid || "", purpose: "own" };
  const F = [{ k: "kind", ty: "sel", lab: t("deal_kind"), blank: false, opts: opts(["new", "sub", "rent"], "kind_") }, { k: "contactId", ty: "sel", lab: t("client"), req: true, opts: DB.contacts.map(c => [c.id, c.name]) },
    { k: "projectId", ty: "sel", lab: t("project_new_only"), opts: DB.projects.filter(p => p.status !== "archived").map(p => [p.id, p.name]) },
    { k: "listingId", ty: "sel", lab: t("listing_opt"), opts: DB.listings.map(l => [l.id, (l.type === "rent" ? "🔑 " : "🏷 ") + (l.building || l.area) + " " + (l.unit || "")]) },
    { k: "purpose", ty: "sel", lab: t("purpose"), opts: opts(["own", "investment"], "purpose_") }];
  openSheet(t("new_deal"), () => formHtml(F, o) + '<p class="hint">' + esc(t("new_deal_h")) + "</p>" + btn("createDeal", esc(t("create")), "primary block"), "dform");
  S._dealF = F;
}
function createDeal() {
  const o = {}, bad = readForm(S._dealF, o);
  if (bad.length) { toast(t("required", { x: bad.join(", ") })); return; }
  const d = { id: E.uid("d"), kind: o.kind, contactId: o.contactId, projectId: o.kind === "new" ? o.projectId : "", listingId: o.kind !== "new" ? o.listingId : "", purpose: o.purpose || "own",
    stage: "lead", stages: {}, appts: [], loans: [], deposits: [], comm: { tranches: [] }, createdAt: E.stamp() };
  if (d.kind === "rent") d.comm.months = 1;
  const p = P(d.projectId);
  if (p && (p.tranches || []).length) d.comm.tranches = p.tranches.map((x, i) => ({ id: "t" + (i + 1), label: x.label, pct: x.pct, status: "none" }));
  if (d.kind !== "new") d.comm.tranches = [{ id: "t1", label: t("tr_default_" + d.kind), pct: 100, status: "none" }];
  E.setStage(d, "lead", td(), DB.profile.id);
  if (d.kind === "rent") { const l = Lst(d.listingId); if (l && l.ownerId === d.contactId) d.side = "landlord"; else d.side = "tenant"; }
  if (d.kind === "sub") { const l = Lst(d.listingId); d.side = l && l.ownerId === d.contactId ? "seller" : "buyer"; }
  DB.deals.push(d); logIt(d.contactId, "stage", "lead", t("kind_" + d.kind));
  const c = C(d.contactId);
  if (c && d.purpose === "investment" && (c.roles || []).indexOf("investor") < 0) c.roles.push("investor");
  save(); STACK.pop(); openDeal(d.id);
}
function reqFields() {
  return [{ k: "mode", ty: "sel", lab: t("mode"), blank: false, opts: opts(["buy", "rent"], "mode_") }, { k: "purpose", ty: "sel", lab: t("purpose"), opts: opts(["own", "investment"], "purpose_") },
    { k: "areasTxt", ty: "text", lab: t("areas"), ph: "Cheras, Kajang" }, { k: "min", ty: "money", lab: t("budget_min") }, { k: "max", ty: "money", lab: t("budget_max") },
    { k: "types", ty: "multi", lab: t("ptype"), opts: opts(PTYPES, "pt_") }, { k: "rooms", ty: "num", lab: t("rooms_min") }, { k: "tenure", ty: "sel", lab: t("tenure"), opts: opts(["freehold", "leasehold"], "ten_") },
    { k: "bumi", ty: "sel", lab: t("bumi_status"), opts: opts(["yes", "no"], "bumi_"), hint: t("bumi_h") }, { k: "when", ty: "sel", lab: t("when"), blank: false, opts: opts(["any", "ready", "1y"], "when_") },
    { k: "finance", ty: "sel", lab: t("finance"), opts: opts(["cash", "precheck", "notyet"], "fin_") }, { k: "moveIn", ty: "date", lab: t("move_in") }, { k: "occupants", ty: "num", lab: t("occupants") }, { k: "pets", ty: "check", lab: t("pets") }, { k: "employer", ty: "text", lab: t("employer") }];
}
const PTYPES = ["condo", "serviced", "terrace", "semid", "bungalow", "soho", "shop"];
function editReq(id, cid) {
  const r = id ? find("reqs", id) : { id: "", contactId: cid, mode: "buy", when: "any" };
  r.areasTxt = (r.areas || []).join(", ");
  openSheet(t("requirement"), () => formHtml(reqFields(), r) + btn("saveReq", esc(t("save")), "primary block", dat({ id: id || "", c: cid || r.contactId })), "req");
}
function saveReq(id, cid) {
  const r = id ? find("reqs", id) : { id: E.uid("r"), contactId: cid, createdAt: E.stamp() };
  readForm(reqFields(), r);
  r.areas = String(r.areasTxt || "").split(",").map(s => s.trim()).filter(Boolean); delete r.areasTxt;
  if (!id) DB.reqs.push(r);
  const c = C(r.contactId); if (c && r.bumi) c.bumi = r.bumi;
  if (c) { const st = E.dealsOf(DB, c.id).filter(d => d.stage === "lead" && !d.cancel); st.forEach(d => { E.setStage(d, "qualified", td(), DB.profile.id); logIt(c.id, "stage", "qualified"); }); }
  save(); back(); refresh();
}
function kycEdit(id) {
  const c = C(id), F = [{ k: "kyc.done", ty: "check", lab: t("kyc_id_ok") }, { k: "kyc.at", ty: "date", lab: t("date") }, { k: "kyc.by", ty: "text", lab: t("kyc_by") },
    { k: "kyc.funds", ty: "check", lab: t("funds_noted") }, { k: "kyc.pep", ty: "sel", lab: t("pep"), blank: false, opts: opts(["unknown", "no", "yes"], "pep_") },
    { k: "workPass.valid", ty: "check", lab: t("workpass_valid") }, { k: "workPass.to", ty: "date", lab: t("workpass_to") }];
  const o = JSON.parse(JSON.stringify(c));
  o.kyc = o.kyc || { at: td(), by: DB.profile.name };
  openSheet(t("kyc_edit"), () => '<p class="tip">' + esc(t("kyc_h")) + "</p>" + formHtml(F, o) + btn("saveKyc", esc(t("save")), "primary block", dat({ id: id })), "kyc");
  S._kycF = F;
}

/* ---------------------------------------------------------------- PROJECTS & LISTINGS */
function projRow(p) {
  const lv = E.campaignsLive(p, td()), r = E.projectRange(p);
  return '<button type="button" class="row" data-a="openProject" data-id="' + esc(p.id) + '"><span class="rb"><b>' + esc(p.name) + "</b>" + (p.team ? "" : chip(t("private"), "")) + (p.demo ? chip(t("demo"), "demo") : "") +
    '<span class="sub">' + esc([p.developer, p.area, r.lo ? rm(r.lo) + "–" + rm(r.hi) : ""].filter(Boolean).join(" · ")) + '</span><span class="chips">' + (lv.length ? chip("🏷 " + lv[0].name + " → " + fd(lv[0].to), "green") : "") +
    (E.priceStale(p, td(), SET().priceStaleDays) ? chip(t("price_stale"), "amber") : "") + (p.status !== "open" ? chip(t("ps_" + p.status), "") : "") + "</span></span></button>";
}
function listingRow(l) {
  const o = C(l.ownerId), auth = l.auth && E.isDate(l.auth.to);
  return '<button type="button" class="row" data-a="openListing" data-id="' + esc(l.id) + '"><span class="rb"><b>' + esc((l.building || l.area) + " " + (l.unit || "")) + '</b><span class="sub">' + esc([o ? o.name : "", l.type === "rent" ? rm(l.rent) + "/" + t("mo") : rm(l.price), t("ls_" + l.status)].filter(Boolean).join(" · ")) +
    '</span><span class="chips">' + (auth ? chip(t("auth_to", { d: fd(l.auth.to) }), l.auth.to <= E.addDays(td(), 14) ? "amber" : "") : chip(t("flag_noauth"), "red")) + "</span></span></button>";
}
function viewProjects() {
  let h = header(t("tab_projects"), btn(S.ptab === "projects" ? "newProject" : "newListing", ICON.plus, "small", dat({ v: "sale" })));
  h += '<div class="seg">' + ["projects", "listings", "events"].map(k => '<button type="button" data-a="ptab" data-v="' + k + '"' + (S.ptab === k ? ' class="on"' : "") + ">" + esc(t("pt_tab_" + k)) + "</button>").join("") + "</div>";
  if (S.ptab === "projects") {
    if (!isLeader()) h += '<p class="tip">' + esc(t("lib_ren_h")) + "</p>";
    const ps = DB.projects.filter(p => p.status !== "archived");
    h += ps.length ? '<div class="list">' + ps.map(projRow).join("") + "</div>" : empty(t("no_projects"));
  } else if (S.ptab === "listings") h += DB.listings.length ? '<div class="list">' + DB.listings.map(listingRow).join("") + "</div>" : empty(t("no_listings"));
  else h += btn("eventNew", ICON.plus + esc(t("event_new")), "block") + DB.events.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).map(e => { const n = DB.contacts.filter(c => c.eventId === e.id).length; return '<div class="row static"><span class="rb"><b>' + esc(e.name) + '</b><span class="sub">' + esc(fd(e.date) + " · " + t("src_" + e.type) + " · " + t("leads_n", { n: n })) + "</span></span>" + btn("eventGo", esc(t("event_go")), "small", dat({ id: e.id })) + "</div>"; }).join("");
  return h;
}
function canEditProject(p) { return !p || !p.team || isLeader(); }
function openProject(id) {
  openSheet(() => (P(id) || {}).name || "", () => {
    const p = P(id); if (!p) return empty(t("gone"));
    const set = SET(), r = E.projectRange(p);
    let h = priceCaveat(p) + (E.priceStale(p, td(), set.priceStaleDays) ? '<p class="note amber">' + esc(t("price_stale_h", { n: set.priceStaleDays })) + "</p>" : "");
    h += card(kv(t("developer"), esc(p.developer)) + kv(t("location"), esc([p.area, p.state].filter(Boolean).join(", "))) + kv(t("tenure"), esc(p.tenure)) + kv(t("title_type"), esc(p.title)) + kv(t("ptype"), esc(t("pt_" + p.ptype))) +
      kv(t("price_range"), r.lo ? rm(r.lo) + " – " + rm(r.hi) : "") + kv(t("booking_fee"), esc(p.booking)) + kv(t("bumi_q"), esc(p.bumi)) + kv(t("vp_date"), fd(p.vpDate)) + kv(t("price_list"), esc((p.priceList && p.priceList.version) || "") + " · " + fd(p.priceList && p.priceList.date) + (p.priceList && p.priceList.link ? ' · <a href="' + esc(p.priceList.link) + '" target="_blank" rel="noopener">' + esc(t("open")) + "</a>" : "")));
    h += sec(t("units"), (p.units || []).map(u => kv(u.name + " · " + (u.sqft || "?") + " sq ft · " + (u.rooms || "?") + "R" + (u.baths || "?") + "B", u.min ? rm(u.min) + "–" + rm(u.max || u.min) : "")).join("") || empty("—"));
    h += sec(t("campaigns"), (p.campaigns || []).map(c => '<div class="row static"><span class="rb"><b>' + esc(c.name) + '</b><span class="sub">' + esc(fd(c.from) + " → " + fd(c.to) + (c.desc ? " · " + c.desc : "")) + "</span></span>" + (c.to < td() ? chip(t("expired"), "") : chip(t("days_left", { n: E.daysBetween(td(), c.to) }), "amber")) + "</div>").join("") || empty("—"));
    h += sec(t("showflat"), kv(t("address"), esc(p.showflat && p.showflat.addr)) + kv(t("hours"), esc(p.showflat && p.showflat.hours)) + (p.showflat && p.showflat.map ? '<a class="btn small" href="' + esc(p.showflat.map) + '" target="_blank" rel="noopener">📍 Maps</a>' : ""));
    h += sec(t("tagging"), kv(t("tag_rules"), esc(p.tagRules)) + kv(t("tag_validity"), p.tagDays ? t("n_days", { n: p.tagDays }) : "—"));
    h += sec(t("commission"), kv(t("c_rate"), p.commRate ? p.commRate + "% · " + t("basis_" + (p.commBasis || "spa")) : "—") + kv(t("c_terms"), esc(p.commTerms)) + (p.tranches || []).map(x => kv(x.label, x.pct + "%")).join("") + '<p class="caveat">⚠ ' + esc(t("verify_agency")) + "</p>");
    const pic = find("partners", p.picId); if (pic) h += sec(t("dev_pic"), kv(pic.name, esc(E.showPhone(pic.phone))));
    h += '<div class="btnrow">' + btn("newDeal", esc(t("new_deal_here")), "primary", dat({ k: "new", p: p.id })) + (canEditProject(p) ? btn("editProject", esc(t("edit")), "", dat({ id: p.id })) : "") + "</div>";
    return h;
  }, "project");
}
function projectFields() {
  return [{ k: "name", ty: "text", lab: t("project_name"), req: true }, { k: "developer", ty: "text", lab: t("developer") }, { k: "area", ty: "text", lab: t("area") }, { k: "state", ty: "text", lab: t("state") },
    { k: "tenure", ty: "text", lab: t("tenure"), ph: "freehold / leasehold 99" }, { k: "title", ty: "text", lab: t("title_type"), ph: "strata / individual / master" }, { k: "ptype", ty: "sel", lab: t("ptype"), opts: opts(PTYPES, "pt_") },
    { k: "unitsTxt", ty: "area", lab: t("units"), ph: "Type A | 850 | 3 | 2 | 480000 | 520000", hint: t("units_h") },
    { sec: t("price_list") }, { k: "priceList.version", ty: "text", lab: t("pl_version"), req: true }, { k: "priceList.date", ty: "date", lab: t("pl_date"), req: true }, { k: "priceList.link", ty: "text", lab: t("pl_link"), ph: "https://" },
    { k: "bumi", ty: "area", lab: t("bumi_q"), hint: t("verify_dev") }, { k: "campTxt", ty: "area", lab: t("campaigns"), ph: "Early-bird | 01/12/2026 | 31/12/2026 | details", hint: t("camp_h") },
    { k: "booking", ty: "text", lab: t("booking_fee") }, { k: "showflat.addr", ty: "text", lab: t("showflat_addr") }, { k: "showflat.map", ty: "text", lab: t("maps_link") }, { k: "showflat.hours", ty: "text", lab: t("hours") },
    { k: "picId", ty: "sel", lab: t("dev_pic"), opts: DB.partners.filter(x => x.kind === "devpic").map(x => [x.id, x.name]) },
    { k: "tagRules", ty: "area", lab: t("tag_rules") }, { k: "tagDays", ty: "num", lab: t("tag_validity_days") },
    { k: "commRate", ty: "pct", lab: t("c_rate") }, { k: "commBasis", ty: "sel", lab: t("c_basis"), blank: false, opts: opts(["spa", "net"], "basis_") }, { k: "commTerms", ty: "text", lab: t("c_terms") },
    { k: "trTxt", ty: "area", lab: t("c_tranches"), ph: t("c_tranches_ph"), hint: t("c_tranches_h") }, { k: "vpDate", ty: "date", lab: t("vp_date") },
    { k: "status", ty: "sel", lab: t("status"), blank: false, opts: opts(["open", "soldout", "archived"], "ps_") }];
}
function editProject(id) {
  const p = id ? JSON.parse(JSON.stringify(P(id))) : { status: "open", commBasis: "spa", team: isLeader() };
  p.unitsTxt = (p.units || []).map(u => [u.name, u.sqft, u.rooms, u.baths, u.min ? u.min / 100 : "", u.max ? u.max / 100 : ""].join(" | ")).join("\n");
  p.campTxt = (p.campaigns || []).map(c => [c.name, fd(c.from), fd(c.to), c.desc || ""].join(" | ")).join("\n");
  p.trTxt = (p.tranches || []).map(x => x.label + " | " + x.pct).join("\n");
  openSheet(id ? t("edit_project") : t("new_project"), () => (isLeader() ? '<p class="tip">' + esc(t("lib_leader_h")) + "</p>" : '<p class="tip">' + esc(t("lib_private_h")) + "</p>") + formHtml(projectFields(), p) + btn("saveProject", esc(t("save")), "primary block", dat({ id: id || "" })), "pform");
}
const lines = s => String(s || "").split(/\n/).map(x => x.split("|").map(y => y.trim())).filter(a => a[0]);
function saveProject(id) {
  const p = id ? P(id) : { id: E.uid("p"), createdAt: E.stamp(), team: isLeader() }, o = JSON.parse(JSON.stringify(p));
  const bad = readForm(projectFields(), o);
  if (bad.length) { toast(t("required", { x: bad.join(", ") })); return; }
  o.units = lines(o.unitsTxt).map(a => ({ name: a[0], sqft: +a[1] || "", rooms: +a[2] || "", baths: +a[3] || "", min: E.toSen(a[4] || 0), max: E.toSen(a[5] || a[4] || 0) }));
  o.campaigns = lines(o.campTxt).map((a, i) => ({ id: "k" + (i + 1), name: a[0], from: E.toISO(a[1]), to: E.toISO(a[2]), desc: a[3] || "" })).filter(c => c.to);
  o.tranches = lines(o.trTxt).map(a => ({ label: a[0], pct: +a[1] || 0 }));
  ["unitsTxt", "campTxt", "trTxt"].forEach(k => { delete o[k]; });
  Object.assign(p, o);
  if (!id) DB.projects.push(p);
  save(); back(); refresh(); toast(t("saved"));
  if (isLeader() && DB.team.url) teamPushLibrary();
}
function listingFields(type) {
  return [{ k: "type", ty: "sel", lab: t("listing_type"), blank: false, opts: opts(["sale", "rent"], "lt_") }, { k: "ownerId", ty: "sel", lab: type === "rent" ? t("landlord") : t("seller"), req: true, opts: DB.contacts.map(c => [c.id, c.name]) },
    { k: "area", ty: "text", lab: t("area"), req: true }, { k: "building", ty: "text", lab: t("building") }, { k: "unit", ty: "text", lab: t("unit") }, { k: "ptype", ty: "sel", lab: t("ptype"), opts: opts(PTYPES, "pt_") },
    { k: "rooms", ty: "num", lab: t("rooms") }, { k: "tenure", ty: "text", lab: t("tenure") }, { k: "price", ty: "money", lab: t("asking_price") }, { k: "rent", ty: "money", lab: t("rent_month") }, { k: "bumiLot", ty: "check", lab: t("bumi_lot") },
    { sec: t("auth_letter") }, { k: "auth.kind", ty: "sel", lab: t("auth_kind"), opts: opts(["exclusive", "open"], "auth_") }, { k: "auth.from", ty: "date", lab: t("from") }, { k: "auth.to", ty: "date", lab: t("auth_expiry") }, { k: "auth.link", ty: "text", lab: t("file_link"), ph: "https://" },
    { k: "portals", ty: "multi", lab: t("portals"), opts: opts(["propertyguru", "iproperty", "mudah", "edgeprop", "fb", "xhs", "tiktok"], "src_") }, { k: "status", ty: "sel", lab: t("status"), blank: false, opts: opts(E.LISTING_ST, "ls_") }];
}
function editListing(id, type) {
  const l = id ? JSON.parse(JSON.stringify(Lst(id))) : { type: type || "sale", status: "appt", auth: {} };
  openSheet(id ? t("edit_listing") : t("new_listing"), () => formHtml(listingFields(l.type), l) + '<p class="caveat">⚠ ' + esc(t("auth_h")) + "</p>" + btn("saveListing", esc(t("save")), "primary block", dat({ id: id || "" })), "lform");
}
function saveListing(id) {
  const l = id ? Lst(id) : { id: E.uid("l"), createdAt: E.stamp(), viewings: [], offers: [] }, o = JSON.parse(JSON.stringify(l));
  const bad = readForm(listingFields(o.type), o);
  if (bad.length) { toast(t("required", { x: bad.join(", ") })); return; }
  if (o.auth && !E.isDate(o.auth.to)) o.auth = null;
  Object.assign(l, o);
  if (!id) DB.listings.push(l);
  const c = C(l.ownerId); if (c) { const r = l.type === "rent" ? "landlord" : "seller"; if ((c.roles || []).indexOf(r) < 0) c.roles.push(r); }
  save(); back(); refresh(); toast(t("saved"));
}
function openListing(id) {
  openSheet(() => { const l = Lst(id); return l ? (l.building || l.area) + " " + (l.unit || "") : ""; }, () => {
    const l = Lst(id); if (!l) return empty(t("gone"));
    const o = C(l.ownerId);
    let h = (!l.auth ? '<div class="warnbox">⚠ ' + esc(t("flagx_noauth")) + "</div>" : "") + card(kv(l.type === "rent" ? t("landlord") : t("seller"), esc(o ? o.name : "?")) + kv(t("status"), esc(t("ls_" + l.status))) + kv(l.type === "rent" ? t("rent_month") : t("asking_price"), l.type === "rent" ? rm(l.rent) : rm(l.price)) +
      kv(t("auth_letter"), l.auth ? esc(t("auth_" + l.auth.kind)) + " · " + fd(l.auth.from) + " → " + fd(l.auth.to) : "❌") + kv(t("portals"), esc((l.portals || []).map(x => t("src_" + x)).join(", "))));
    h += sec(t("viewings"), (l.viewings || []).map(v => kv(fd(v.at) + " · " + v.who, esc(v.fb || ""))).join("") || empty("—"), btn("viewAdd", ICON.plus, "small", dat({ id: id })));
    h += sec(t("offers"), (l.offers || []).map(v => kv(fd(v.at) + " · " + v.from, rm(v.amt) + " · " + esc(t("of_" + (v.st || "open"))))).join("") || empty("—"), btn("offerAdd", ICON.plus, "small", dat({ id: id })));
    h += sec(t("deals"), DB.deals.filter(d => d.listingId === id).map(dealCard).join("") || empty(t("no_deals")));
    h += '<div class="btnrow">' + btn("editListing", esc(t("edit")), "", dat({ id: id })) + btn("newDeal", esc(t("new_deal_here")), "primary", dat({ k: l.type === "rent" ? "rent" : "sub", l: id })) + "</div>";
    return h;
  }, "listing");
}

/* ---------------------------------------------------------------- event mode */
function eventPick() {
  openSheet(t("event_mode"), () => '<p class="tip">' + esc(t("event_h")) + "</p>" + DB.events.filter(e => e.date >= E.addDays(td(), -7)).map(e => btn("eventGo", esc(e.name + " · " + fd(e.date)), "block", dat({ id: e.id }))).join("") + btn("eventNew", ICON.plus + esc(t("event_new")), "primary block"), "evpick");
}
const eventFields = () => [{ k: "name", ty: "text", lab: t("event_name"), req: true }, { k: "type", ty: "sel", lab: t("event_type"), blank: false, opts: opts(["roadshow", "expo", "walkin", "other"], "src_") },
  { k: "date", ty: "date", lab: t("date"), req: true }, { k: "venue", ty: "text", lab: t("venue") }, { k: "projectId", ty: "sel", lab: t("project"), opts: DB.projects.map(p => [p.id, p.name]) }];
function eventNew() { openSheet(t("event_new"), () => formHtml(eventFields(), { date: td(), type: "roadshow" }) + btn("eventSave", esc(t("save")), "primary block"), "evnew"); }
function eventForm() {
  const e = EVENT;
  STACK = [{ title: "🎪 " + e.name, key: "event", fn: () => '<p class="small muted">' + esc(t("event_count", { n: e.n })) + "</p>" + formHtml([{ k: "name", ty: "text", lab: t("name"), req: true }, { k: "phone", ty: "tel", lab: t("phone"), req: true },
    { k: "lang", ty: "sel", lab: t("msg_lang"), blank: false, opts: [["en", "English"], ["zh", "中文"], ["ms", "Bahasa Melayu"]] }, { k: "temp", ty: "sel", lab: t("temperature"), blank: false, opts: opts(E.TEMPS, "temp_") }, { k: "consent.yes", ty: "check", lab: t("consent") }],
    { lang: L, temp: "warm", consent: {} }) + '<div id="dupbox"></div><div class="btnrow">' + btn("eventLead", esc(t("save_next")), "primary") + btn("eventEnd", esc(t("event_end"))) + "</div>" }];
  drawSheet();
}
async function eventLead() {
  const o = { consent: {} }, F = [{ k: "name", ty: "text", lab: t("name"), req: true }, { k: "phone", ty: "tel", lab: t("phone"), req: true }, { k: "lang", ty: "sel" }, { k: "temp", ty: "sel" }, { k: "consent.yes", ty: "check" }];
  const bad = readForm(F, o);
  if (bad.length) { toast(t("required", { x: bad.join(", ") })); return; }
  const ph = E.normPhone(o.phone);
  if (!E.validPhone(ph)) { toast(t("bad_phone")); return; }
  if (!S.ack.dup) {
    const mine = DB.contacts.find(x => x.phone === ph);
    if (mine) { $("dupbox").innerHTML = '<div class="warnbox">' + esc(t("dup_mine", { n: mine.name })) + "</div>"; return; }
    const hit = await dupCheck(ph);
    if (hit) { S.ack.dup = hit; $("dupbox").innerHTML = '<div class="warnbox"><b>' + esc(t("dup_team", { n: hit.name, d: fd(hit.at) })) + '</b><div class="btnrow">' + btn("eventLead", esc(t("dup_keep")), "danger") + "</div></div>"; return; }
  }
  const e = EVENT, c = E.cleanContact({ id: E.uid("c"), name: o.name, phone: ph, lang: o.lang, temp: o.temp, roles: ["buyer"], src: e.type, eventId: e.id, interest: e.projectId ? [e.projectId] : [], consent: o.consent.yes ? { yes: true, at: td(), how: "form" } : {}, createdAt: E.stamp(), leadAt: E.stamp() });
  if (S.ack.dup) c.conflict = { owner: S.ack.dup.name, at: S.ack.dup.at, member: S.ack.dup.member };
  S.ack.dup = false;
  DB.contacts.push(c); logIt(c.id, "new", e.type);
  if (e.projectId) { const d = { id: E.uid("d"), kind: "new", contactId: c.id, projectId: e.projectId, purpose: "own", stage: "lead", stages: {}, appts: [], loans: [], deposits: [], comm: { tranches: ((P(e.projectId) || {}).tranches || []).map((x, i) => ({ id: "t" + (i + 1), label: x.label, pct: x.pct, status: "none" })) }, createdAt: E.stamp() }; E.setStage(d, "lead", td(), DB.profile.id); DB.deals.push(d); }
  save(); e.n++; toast(t("saved")); eventForm();
}

/* ---------------------------------------------------------------- MORE: money, radar, schedule, broadcast, library, team, settings */
function viewMore() {
  if (S.more) return ({ money: viewMoney, radar: viewRadar, schedule: viewSchedule, blast: viewBlast, library: viewLibrary, team: viewTeam, settings: viewSettings })[S.more]();
  let h = header(t("tab_more"));
  const items = [["money", "💰"], ["radar", "📈"], ["schedule", "📅"], ["team", "📊"], ["blast", "📣"], ["library", "📚"], ["settings", "⚙️"]];
  h += '<div class="grid">' + items.map(x => '<button type="button" class="tile" data-a="more" data-v="' + x[0] + '"><span>' + x[1] + "</span><b>" + esc(t("m_" + x[0])) + "</b><em>" + esc(t("m_" + x[0] + "_d")) + "</em></button>").join("") + "</div>";
  h += '<p class="foot">' + esc(CONFIG.APP_NAME + " " + CONFIG.VERSION) + " · " + esc(t("internal")) + "</p>";
  return h;
}
const subHeader = (title) => header(title, btn("more", ICON.back, "small ghost", dat({ v: "" })));
function viewMoney() {
  const set = SET(), rows = DB.deals.filter(d => d.comm && ((d.comm.tranches || []).some(x => x.status && x.status !== "none") || E.reached(d, E.closeStage(d)) || d.comm.clawback));
  let tot = { pend: 0, recv: 0, paid: 0, cb: 0, a: [0, 0, 0, 0] };
  rows.forEach(d => { const s = E.commSummary(d, P(d.projectId), set, td()); tot.pend += s.pendingNet; tot.recv += s.receivedNet - s.paidNet; tot.paid += s.paidNet; if (s.pendingNet) tot.a[s.aging] += s.pendingNet; if (d.comm.clawback && d.comm.clawback.status === "pending") tot.cb += d.comm.clawback.amount; });
  let h = subHeader(t("m_money"));
  h += '<div class="stats">' + [["pending", tot.pend, "amber"], ["recv_agency", tot.recv, ""], ["paid_ren", tot.paid, "green"], ["clawback", tot.cb, "red"]].map(x => '<div class="stat ' + x[2] + '"><b>' + rm(x[1]) + "</b><span>" + esc(t("mt_" + x[0])) + "</span></div>").join("") + "</div>";
  h += '<p class="small muted">' + esc(t("money_h")) + "</p>";
  h += '<div class="aging">' + [0, 1, 2, 3].map(i => '<span class="age' + i + '">' + esc(t("age_" + i)) + ": " + rm(tot.a[i]) + "</span>").join("") + "</div>";
  h += sec(t("deals"), rows.map(d => { const s = E.commSummary(d, P(d.projectId), set, td()), c = C(d.contactId), p = P(d.projectId); return '<button type="button" class="row age' + (s.pendingNet ? s.aging : 0) + '" data-a="openDeal" data-id="' + esc(d.id) + '"><span class="rb"><b>' + esc(c ? c.name : "?") + '</b><span class="sub">' + esc([p ? p.name : t("kind_" + d.kind), d.unit].filter(Boolean).join(" · ")) + '</span><span class="chips">' + (s.pendingNet ? chip(t("mt_pending") + " " + rm(s.pendingNet) + " · " + s.maxAge + "d", "amber") : "") + (s.paidNet ? chip(t("mt_paid_ren") + " " + rm(s.paidNet), "green") : "") + (d.comm.clawback ? chip(t("clawback") + " " + rm(d.comm.clawback.amount), "red") : "") + "</span></span></button>"; }).join("") || empty(t("no_comm")));
  return h;
}
function viewRadar() {
  const T = allTasks().filter(k => E.K[k.kind].six === 5 && k.eff <= E.addDays(td(), 120));
  let h = subHeader(t("m_radar")) + '<p class="tip">' + esc(t("radar_h")) + "</p>";
  const groups = ["tag_exp", "camp_end", "vp_soon", "ten_exp", "auth_exp", "lock_end", "rpgt", "value_upd", "claim_due", "comm_chase"];
  groups.forEach(g => { const l = T.filter(k => k.kind === g); if (l.length) h += sec(t("k_" + g), l.map(taskRow).join(""), '<span class="num">' + l.length + "</span>"); });
  if (!T.length) h += empty(t("radar_empty"));
  const xs = E.crossSell(DB, td(), SET());
  if (xs.length) h += sec("💡 " + t("opps"), xs.map(x => '<button type="button" class="row" data-a="openContact" data-id="' + esc(x.c.id) + '"><span class="rb"><b>' + esc(x.c.name) + '</b><span class="sub">' + esc(t("xs_" + x.k, { p: x.p ? x.p.name : "" })) + "</span></span></button>").join(""));
  return h;
}
function viewSchedule() {
  const from = td(), to = E.addDays(from, 7);
  let h = subHeader(t("m_schedule"));
  const mine = [];
  DB.deals.forEach(d => (d.appts || []).forEach(a => { const day = String(a.at).slice(0, 10); if (day >= from && day <= to) mine.push({ d: d, a: a }); }));
  mine.sort((x, y) => (x.a.at < y.a.at ? -1 : 1));
  h += sec(t("my_week"), mine.map(x => { const c = C(x.d.contactId), p = P(x.d.projectId); return '<button type="button" class="row" data-a="openDeal" data-id="' + esc(x.d.id) + '"><span class="rb"><b>' + esc(whenTxt(x.a.at)) + " · " + esc(c ? c.name : "?") + '</b><span class="sub">' + esc(t("ap_" + (x.a.kind || "showflat")) + " · " + (p ? p.name : x.a.place || "")) + (x.a.done ? " · ✅" : "") + "</span></span></button>"; }).join("") || empty(t("no_appts")));
  if (isLeader() && DB.board && DB.board.payloads) {
    const team = [];
    DB.board.payloads.forEach(p => (p.appts || []).forEach(a => { const day = String(a.at).slice(0, 10); if (day >= from && day <= to) team.push({ m: p.member.name, a: a }); }));
    team.sort((x, y) => (x.a.at < y.a.at ? -1 : 1));
    h += sec(t("team_week"), team.map(x => '<div class="row static"><span class="rb"><b>' + esc(whenTxt(x.a.at)) + " · " + esc(x.m) + '</b><span class="sub">' + esc(x.a.client + " · " + x.a.project) + "</span></span></div>").join("") || empty(t("no_appts")));
  }
  return h;
}
const BLASTS = ["fest_cny", "fest_raya", "fest_deepa", "fest_xmas", "ref_ask", "nurture", "lead_m", "xs_tenant_buy", "xs_upgrade"];
function blastRecipients() {
  const b = S.blast || (S.blast = { tpl: "ref_ask", temp: "", role: "", lang: "", pid: "" }), T = window.TPL[b.tpl] || {}, fest = /^fest_/.test(b.tpl) ? b.tpl.slice(5) : "";
  const ix = E.logIndex(DB.log), wk = E.addDays(td(), -7);
  let ex = 0;
  const list = DB.contacts.filter(c => {
    if ((b.temp && c.temp !== b.temp) || (b.role && (c.roles || []).indexOf(b.role) < 0) || (b.lang && c.lang !== b.lang) || (b.pid && (c.interest || []).indexOf(b.pid) < 0)) return false;
    if (fest && (c.fest || []).indexOf(fest) < 0) return false;
    if (c.optout || (T.promo && !(c.consent && c.consent.yes)) || E.silence(ix[c.id], td()).s !== "ok" || (!c.demo && !E.validPhone(c.phone)) || (ix[c.id] && String(ix[c.id].touch).slice(0, 10) > wk)) { ex++; return false; }
    return true;
  });
  return { list: list, ex: ex };
}
function viewBlast() {
  const b = S.blast || (S.blast = { tpl: "ref_ask", temp: "", role: "", lang: "", pid: "" }), r = blastRecipients();
  let h = subHeader(t("m_blast")) + '<p class="tip">' + esc(t("blast_h")) + "</p>";
  h += field(t("template"), '<select data-ch="blast" data-v="tpl">' + BLASTS.map(k => '<option value="' + k + '"' + (b.tpl === k ? " selected" : "") + ">" + esc(t("tpl_" + k)) + (window.TPL[k].promo ? " · " + esc(t("promo")) : "") + "</option>").join("") + "</select>");
  const sel = (k, o) => '<select data-ch="blast" data-v="' + k + '"><option value="">' + esc(t("any")) + "</option>" + o.map(x => '<option value="' + esc(x[0]) + '"' + (b[k] === x[0] ? " selected" : "") + ">" + esc(x[1]) + "</option>").join("") + "</select>";
  h += '<div class="row2">' + field(t("temperature"), sel("temp", opts(E.TEMPS, "temp_"))) + field(t("roles"), sel("role", opts(E.ROLES, "role_"))) + "</div>";
  h += '<div class="row2">' + field(t("msg_lang"), sel("lang", [["en", "English"], ["zh", "中文"], ["ms", "BM"]])) + field(t("interest"), sel("pid", DB.projects.map(p => [p.id, p.name]))) + "</div>";
  h += '<p><b>' + esc(t("b_count", { n: r.list.length })) + '</b></p><p class="small muted">' + esc(t("b_ex", { n: r.ex })) + "</p>";
  if (r.list.length) h += '<div class="script">' + esc(buildMsg(b.tpl, r.list[0], {})) + "</div>" + btn("blastGo", esc(t("start_q", { n: r.list.length })), "primary block");
  return h;
}
function viewLibrary() {
  let h = subHeader(t("m_library"));
  h += sec(t("lib_rhythm"), '<ol class="steps">' + t("rhythm").map(x => "<li>" + esc(x) + "</li>").join("") + "</ol>");
  h += sec("🌱 " + t("six_t"), t("six_rows").map((x, i) => card("<b>" + t("six_icon")[i + 1] + " " + esc(x[0]) + '</b><p class="small">' + esc(x[1]) + "</p>")).join(""));
  h += sec(t("lib_pipeline"), ["new", "sub", "rent"].map(k => "<p><b>" + esc(t("kind_" + k)) + "</b><br><span class=\"small\">" + E.PIPES[k].map(s => esc(stageLabel(k, s))).join(" → ") + "</span></p>").join(""));
  h += sec("✅❌ " + t("say_t"), '<p class="small muted">' + esc(t("say_h")) + '</p><table class="say"><thead><tr><th>✅ ' + esc(t("say_yes")) + "</th><th>❌ " + esc(t("say_no")) + "</th></tr></thead><tbody>" + t("say_rows").map(r => "<tr><td>" + esc(r[0]) + "</td><td>" + esc(r[1]) + "</td></tr>").join("") + "</tbody></table>");
  h += sec("💬 " + t("obj_t"), t("obj_rows").map(r => card("<b>“" + esc(r[0]) + "”</b><p>" + esc(r[1]) + "</p>")).join(""));
  h += sec("🛡 " + t("comp_t"), '<ul class="small">' + t("comp_rows").map(x => "<li>" + esc(x) + "</li>").join("") + "</ul>");
  return h;
}

/* ---------------------------------------------------------------- team link (leader's Google Sheet + Apps Script) */
let TEAM_T = null, TEAM_BUSY = false;
async function sha256(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, "0")).join("");
}
async function myHashes() {
  const out = [];
  for (const c of DB.contacts) if (!c.demo && E.validPhone(c.phone)) out.push({ h: await sha256(E.hashInput(DB.team.secret, c.phone)), at: String(c.createdAt || "").slice(0, 10) });
  return out;
}
async function teamCall(body) {
  const r = await fetch(DB.team.url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(Object.assign({ secret: DB.team.secret }, body)) });
  if (!r.ok) throw new Error("http " + r.status);
  const j = await r.json();
  if (!j.ok) throw new Error(j.err || "error");
  return j;
}
function teamSoon() { clearTimeout(TEAM_T); TEAM_T = setTimeout(() => teamSync(false), 15000); }
async function teamSync(loud) {
  if (!DB.team.url || TEAM_BUSY) return;
  if (navigator.onLine === false) { DB.team.status = "offline"; saveLocal(); return; }
  TEAM_BUSY = true;
  try {
    const payload = E.memberPayload(DB, td(), SET(), { team: DB.profile.teamName, hashes: await myHashes() });
    const j = await teamCall({ op: "push", payload: payload, pin: isLeader() ? DB.team.pin : "" });
    if (j.library) { const keep = DB.projects.filter(p => !p.team); DB.projects = keep.concat(j.library.map(p => Object.assign(p, { team: true }))); }
    if (j.settings) DB.team.settings = j.settings;
    if (j.index) DB.team.index = j.index;
    DB.team.approved = j.approved !== false;
    if (isLeader()) { const b = await teamCall({ op: "board", pin: DB.team.pin }); DB.board = { at: E.stamp(), payloads: b.payloads || [], src: "sheet" }; }
    DB.team.last = E.stamp(); DB.team.status = DB.team.approved ? "ok" : "pending";
    resnap(); saveLocal();
    if (loud) toast(DB.team.approved ? t("team_synced") : t("team_pending"));
    render(true);
  } catch (e) { DB.team.status = "err"; saveLocal(); if (loud) toast(t("team_err", { x: e.message })); }
  TEAM_BUSY = false;
}
async function teamPushLibrary() {
  try { await teamCall({ op: "library", pin: DB.team.pin, library: DB.projects.filter(p => p.team && !p.demo), settings: DB.settings.teamShare || null }); toast(t("lib_pushed")); }
  catch (e) { toast(t("team_err", { x: e.message })); }
}
/* duplicate-lead check by phone hash. Online: ask the Sheet; offline: last known index. */
async function dupCheck(ph) {
  if (!DB.team.url || !DB.team.secret) return null;
  try {
    const h = await sha256(E.hashInput(DB.team.secret, ph));
    let hit = E.dupOwner(h, DB.team.index || [], DB.profile.id);
    if (navigator.onLine !== false) { try { const j = await teamCall({ op: "dup", h: h, member: DB.profile.id }); hit = j.hit || null; } catch (e) { /* use cached index */ } }
    return hit;
  } catch (e) { return null; }
}
function viewTeam() {
  let h = subHeader(t("m_team"));
  const tm = DB.team;
  h += card("<h3>" + esc(t("team_link")) + '</h3><p class="small muted">' + esc(t("team_link_h")) + "</p>" +
    field(t("team_url"), '<input id="tm_url" type="url" value="' + esc(tm.url) + '" placeholder="https://script.google.com/macros/s/…/exec">') + field(t("team_secret"), '<input id="tm_secret" type="text" value="' + esc(tm.secret) + '">') +
    (isLeader() ? field(t("leader_pin"), '<input id="tm_pin" type="password" value="' + esc(tm.pin || "") + '">', t("leader_pin_h")) : "") +
    '<div class="btnrow">' + btn("teamSave", esc(t("save")), "primary") + (tm.url ? btn("teamSync", esc(t("sync_now"))) : "") + "</div>" +
    (tm.last ? '<p class="small">' + esc(t("team_last", { d: fd(tm.last) + " " + fmtTime(tm.last) })) + " · " + esc(t("tstat_" + (tm.status || "ok"))) + "</p>" : "") +
    (isLeader() && tm.url ? '<p class="small">' + esc(t("join_link_h")) + '</p><div class="script">' + esc(joinLink()) + "</div>" + btn("copyJoin", ICON.copy + esc(t("copy")), "small") : ""));
  if (!isLeader()) {
    h += card("<h3>" + esc(t("rpt_t")) + '</h3><p class="small muted">' + esc(t("rpt_h")) + "</p>" + btn("rptSend", ICON.wa + esc(t("rpt_send")), "wa block"));
    return h;
  }
  h += boardView();
  h += card("<h3>" + esc(t("paste_t")) + '</h3><p class="small muted">' + esc(t("paste_h")) + '</p><textarea id="bd_txt" rows="4"></textarea>' + btn("boardPaste", esc(t("paste_go")), "block"));
  return h;
}
function joinLink() { const u = CONFIG.SHARE_URL || (location.origin + location.pathname); return u + "#join=" + encodeURIComponent(btoa(JSON.stringify({ u: DB.team.url, s: DB.team.secret, t: DB.profile.teamName }))); }
function boardView() {
  const B = DB.board;
  if (!B || !B.payloads || !B.payloads.length) return card("<p>" + esc(t("board_empty")) + "</p>" + btn("demo", esc(t("load_demo_leader")), "small", dat({ v: "leader" })));
  const viewer = { role: "leader", team: DB.profile.teamName, id: DB.profile.id };
  const rows = E.visibleRows(B.payloads.map(p => Object.assign({ team: p.team }, p)), viewer);
  const to = td(), from = S.period === "week" ? E.addDays(to, -6) : to.slice(0, 8) + "01";
  const set = SET(), b = E.board(rows, from, to, set, to);
  let h = '<div class="seg">' + ["week", "month"].map(k => '<button type="button" data-a="period" data-v="' + k + '"' + (S.period === k ? ' class="on"' : "") + ">" + esc(t("per_" + k)) + "</button>").join("") + "</div>";
  h += '<p class="small muted">' + esc(t("board_src", { d: fd(B.at) + " " + fmtTime(B.at), n: rows.length })) + (B.payloads.length > rows.length ? " · " + esc(t("board_hidden", { n: B.payloads.length - rows.length })) : "") + "</p>";
  h += '<div class="stats">' + [["bookings", b.team.bookings], ["spa", b.team.spa], ["visits", b.team.visits], ["cancels", b.team.cancels]].map(x => '<div class="stat"><b>' + x[1] + "</b><span>" + esc(t("bd_" + x[0])) + "</span></div>").join("") + "</div>";
  h += '<div class="stats">' + [["pending", rm(b.team.pending), "amber"], ["received", rm(b.team.received), "green"], ["clawback", rm(b.team.clawback), "red"]].map(x => '<div class="stat ' + x[2] + '"><b>' + x[1] + "</b><span>" + esc(t("bd_" + x[0])) + "</span></div>").join("") + "</div>";
  /* per agent */
  const red = +set.overdueRed || 5, tg = set.targets || {};
  h += '<div class="board"><table><thead><tr><th>' + esc(t("bd_agent")) + "</th>" + ["bookings", "spa", "visits", "cancels", "overdue", "pending", "target"].map(k => "<th>" + esc(t("bd_" + k)) + "</th>").join("") + "</tr></thead><tbody>" +
    b.agents.map(a => { const g = tg[a.id] || {}; return "<tr><td>" + esc(a.name) + "</td><td>" + a.bookings + "</td><td>" + a.spa + "</td><td>" + a.visits + "</td><td" + (a.cancels ? ' class="am"' : "") + ">" + a.cancels + "</td><td" + (a.overdue >= red ? ' class="lo"' : "") + ">" + a.overdue + "</td><td class=\"age" + (a.aged ? 1 : 0) + "\">" + rm(a.pending) + "</td><td>" + (g.bookings ? a.monthBookings + "/" + g.bookings : "—") + (g.comm ? "<br><span class=\"small\">" + rm(a.monthComm) + "/" + rm(E.toSen(g.comm)) + "</span>" : "") + "</td></tr>"; }).join("") + "</tbody></table></div>";
  /* alerts */
  const al = [];
  b.agents.forEach(a => { if (a.tagSoon) al.push("⏰ " + t("al_tag", { n: a.name, x: a.tagSoon })); Object.keys(a.flags).forEach(f => { if (f !== "tagsoon") al.push("⚠ " + t("al_flag", { n: a.name, f: t("flag_" + f), x: a.flags[f] })); }); if (a.clawback) al.push("↩ " + t("al_cb", { n: a.name, x: rm(a.clawback) })); });
  const conflicts = rows.flatMap(p => (p.conflicts || []));
  if (al.length) h += sec(t("bd_alerts"), '<ul class="small">' + al.map(x => "<li>" + esc(x) + "</li>").join("") + "</ul>");
  /* lead source conversion */
  h += sec(t("bd_src"), '<div class="board"><table><thead><tr><th>' + esc(t("source")) + "</th><th>" + esc(t("bd_leads")) + "</th><th>" + esc(t("bd_visits")) + "</th><th>" + esc(t("bd_bookings")) + "</th><th>SPA/TA</th><th>" + esc(t("bd_comm")) + "</th></tr></thead><tbody>" +
    Object.keys(b.src).sort((x, y) => b.src[y].leads - b.src[x].leads).map(s => { const o = b.src[s]; return "<tr><td>" + esc(t("src_" + s)) + "</td><td>" + o.leads + "</td><td>" + o.visits + "</td><td>" + o.bookings + "</td><td>" + o.spa + "</td><td>" + rm(o.comm) + "</td></tr>"; }).join("") + "</tbody></table></div>");
  /* new agents */
  h += sec(t("bd_new"), b.agents.filter(a => a.daysIn != null).sort((x, y) => x.daysIn - y.daysIn).map(a => kv(a.name, esc(t("bd_days_in", { n: a.daysIn })) + " · " + (a.firstBooking ? esc(t("bd_first", { d: fd(a.firstBooking) })) : '<span class="lo">' + esc(t("bd_nofirst")) + "</span>"))).join(""));
  h += '<details class="card"><summary>' + esc(t("bd_targets")) + "</summary>" + b.agents.map(a => { const g = tg[a.id] || {}; return '<div class="row2">' + field(a.name + " · " + t("bd_bookings"), '<input type="number" data-tg="' + esc(a.id) + '" data-k="bookings" value="' + esc(g.bookings || "") + '">') + field("RM", '<input type="text" inputmode="decimal" data-tg="' + esc(a.id) + '" data-k="comm" value="' + esc(g.comm || "") + '">') + "</div>"; }).join("") + btn("saveTargets", esc(t("save")), "small") + "</details>";
  return h;
}

/* ---------------------------------------------------------------- settings */
function settingsFields() {
  return [{ sec: t("s_profile") }, { k: "profile.name", ty: "text", lab: t("s_name"), req: true }, { k: "profile.renNo", ty: "text", lab: t("s_renno"), ph: "REN 12345" }, { k: "profile.phone", ty: "tel", lab: t("phone") },
    { k: "profile.role", ty: "sel", lab: t("s_role"), blank: false, opts: [["ren", t("role_ren")], ["leader", t("role_leader")]] }, { k: "profile.teamName", ty: "text", lab: t("s_team") }, { k: "profile.leaderName", ty: "text", lab: t("s_leader") }, { k: "profile.leaderPhone", ty: "tel", lab: t("s_leader_phone") }, { k: "profile.joinedAt", ty: "date", lab: t("s_joined") },
    { sec: t("s_agency") }, { k: "settings.agency.name", ty: "text", lab: t("s_agency_name") }, { k: "settings.agency.regNo", ty: "text", lab: t("s_agency_reg") }, { k: "settings.agency.address", ty: "text", lab: t("address") },
    { sec: t("s_daily") }, { k: "settings.cap", ty: "sel", lab: t("s_cap"), blank: false, opts: [[10, "10"], [15, "15"], [20, "20"], [30, "30"], [0, t("no_cap")]] }, { k: "settings.speedMins", ty: "num", lab: t("s_speed") }, { k: "settings.priceStaleDays", ty: "num", lab: t("s_stale") },
    { sec: t("s_comm") + " · " + t("verify_agency") }, { k: "settings.comm.renPct", ty: "pct", lab: t("c_renpct") }, { k: "settings.comm.overrideOn", ty: "check", lab: t("c_ov_on") }, { k: "settings.comm.overridePct", ty: "pct", lab: t("c_ovpct") }, { k: "settings.comm.overrideFundedBy", ty: "sel", lab: t("c_ovby"), blank: false, opts: opts(["agency", "ren"], "ov_") },
    { sec: t("s_sub") + " · " + t("verify_agency") }, { k: "settings.subsale.earnestPct", ty: "pct", lab: t("s_earnest") }, { k: "settings.subsale.balancePct", ty: "pct", lab: t("s_balance") }, { k: "settings.subsale.completionMonths", ty: "num", lab: t("s_completion") }, { k: "settings.subsale.extensionMonths", ty: "num", lab: t("s_extension") },
    { sec: t("s_rent") + " · " + t("verify_agency") }, { k: "settings.rental.securityMonths", ty: "num", lab: t("s_sec") }, { k: "settings.rental.utilityMonths", ty: "num", lab: t("s_util") }, { k: "settings.rental.bookingMonths", ty: "num", lab: t("s_book") },
    { sec: t("s_alerts") }, { k: "settings.tagAlertTxt", ty: "text", lab: t("s_tag_alert") }, { k: "settings.tenancyAlertTxt", ty: "text", lab: t("s_ten_alert") }, { k: "settings.authAlertTxt", ty: "text", lab: t("s_auth_alert") }, { k: "settings.vpAlertTxt", ty: "text", lab: t("s_vp_alert") }, { k: "settings.rpgtYearsTxt", ty: "text", lab: t("s_rpgt"), hint: t("rpgt_note") }];
}
const ARR = ["tagAlert", "tenancyAlert", "authAlert", "vpAlert", "rpgtYears"];
function viewSettings() {
  const set = SET(), o = { profile: JSON.parse(JSON.stringify(DB.profile)), settings: JSON.parse(JSON.stringify(set)) };
  ARR.forEach(k => { o.settings[k + "Txt"] = (set[k] || []).join(", "); });
  let h = subHeader(t("m_settings"));
  h += card(formHtml(settingsFields(), o) + btn("saveSettings", esc(t("save")), "primary block"));
  h += syncCard();
  h += card("<h3>" + esc(t("s_backup")) + '</h3><p class="small muted">' + esc(t("s_backup_h")) + '</p><div class="btnrow">' + btn("exportJson", esc(t("s_export"))) + btn("importOpen", esc(t("s_import"))) + "</div>" + (DB.lastBackup ? '<p class="small">' + esc(t("s_last_backup", { d: fd(DB.lastBackup) })) + "</p>" : "") +
    '<input type="file" id="ifile" accept=".json,application/json" hidden data-ch="ifile">');
  h += card("<h3>" + esc(t("s_demo")) + '</h3><p class="small muted">' + esc(t("s_demo_h")) + '</p><div class="btnrow">' + ["Aisyah", "Bala", "Chong", "Daniel"].map((n, i) => btn("demo", esc(t("demo_ren")) + " · " + n, "small", dat({ v: "ren", i: i }))).join("") + btn("demo", esc(t("demo_leader")), "", dat({ v: "leader" })) + btn("clearDemo", esc(t("clear_demo")), "ghost") + "</div>");
  h += card("<h3>" + esc(t("s_privacy")) + '</h3><p class="small">' + esc(t("s_privacy_txt")) + '</p><a class="small" href="privacy.html" target="_blank" rel="noopener">' + esc(t("privacy_link")) + "</a>");
  h += card("<h3>" + esc(t("s_erase")) + "</h3>" + btn("eraseAll", esc(t("s_erase_btn")), "danger"));
  h += '<p class="foot">' + esc(CONFIG.APP_NAME + " " + CONFIG.VERSION) + "</p>";
  return h;
}

/* ---------------------------------------------------------------- gate & onboarding */
function viewGate() {
  return '<div class="gate"><h1>' + esc(CONFIG.APP_NAME) + "</h1><p>" + esc(t("g_sub")) + "</p>" + field(t("g_code"), '<input id="gcode" type="text" autocomplete="off" autocapitalize="characters">', t("g_code_h")) + btn("gate", esc(t("enter")), "primary block") +
    '<div class="lsw center">' + E.LANGS.map(l => '<button type="button" data-a="lang" data-v="' + l + '"' + (l === L ? ' class="on"' : "") + ">" + { en: "English", zh: "中文", ms: "BM" }[l] + "</button>").join("") + "</div></div>";
}
function viewOnboard() {
  const F = [{ k: "name", ty: "text", lab: t("s_name"), req: true }, { k: "renNo", ty: "text", lab: t("s_renno"), ph: "REN 12345" }, { k: "phone", ty: "tel", lab: t("phone") }, { k: "role", ty: "sel", lab: t("s_role"), blank: false, opts: [["ren", t("role_ren")], ["leader", t("role_leader")]] }, { k: "teamName", ty: "text", lab: t("s_team") }];
  S._obF = F;
  return '<div class="gate"><h1>' + esc(t("o_title")) + "</h1><p>" + esc(t("o_sub")) + "</p>" + formHtml(F, DB.profile) + '<ol class="steps">' + t("o_steps").map(x => "<li>" + esc(x) + "</li>").join("") + "</ol>" + btn("onboard", esc(t("o_start")), "primary block") + "</div>";
}

/* ---------------------------------------------------------------- main render */
function render(keepScroll) {
  const y = window.scrollY;
  if (!DB.gate) { app.innerHTML = viewGate(); return; }
  if (!DB.profile.name) { app.innerHTML = viewOnboard(); return; }
  const v = { today: viewToday, deals: viewDeals, contacts: viewContacts, projects: viewProjects, more: viewMore }[S.tab]();
  app.innerHTML = '<main id="main">' + v + "</main>" + nav();
  document.documentElement.lang = L === "zh" ? "zh-Hans" : L;
  if (keepScroll) window.scrollTo(0, y);
}

/* ---------------------------------------------------------------- demo data */
function loadDemo(role, idx) {
  const team = window.SEED.seedTeam(td(), SET());
  const src = role === "leader" ? team.leader : team.rens[+idx || 0] || team.rens[0];
  clearDemo(true);
  E.COLLS.forEach(c => { DB[c] = DB[c].concat(src[c].map(r => Object.assign(r, { demo: true }))); });
  DB.log = DB.log.concat(src.log);
  /* only a profile that itself came from test data is replaced; a real agent's profile is never touched */
  if (!DB.profile.name || DB.profileFromDemo) { DB.profile = Object.assign({}, src.profile, { id: DB.profile.id || src.profile.id }); DB.profileFromDemo = true; }
  DB.profile.role = role === "leader" ? "leader" : DB.profile.role || "ren";
  if (!DB.profile.teamName) DB.profile.teamName = "TEST-A";
  if (role === "leader") {
    DB.profile.teamName = "TEST-A";
    DB.board = { at: E.stamp(), src: "demo", payloads: team.rens.concat([team.other]).map(db => Object.assign(E.memberPayload(db, td(), SET(), { team: db.profile.teamName, includeDemo: true }), { team: db.profile.teamName })) };
  }
  DB.demoRole = role;
  save(true); resnap();
  toast(t("demo_loaded"));
}
function clearDemo(silent) {
  E.COLLS.forEach(c => { DB[c] = DB[c].filter(r => !r.demo); });
  const alive = new Set(DB.contacts.map(c => c.id));
  DB.log = DB.log.filter(e => alive.has(e.c));
  if (DB.board && DB.board.src === "demo") DB.board = null;
  resnap(); saveLocal();
  if (!silent) toast(t("demo_cleared"));
}

/* ---------------------------------------------------------------- backup */
async function exportJson() {
  const name = "crm-backup-" + td() + ".json", txt = JSON.stringify(Object.assign({ app: CONFIG.APP_NAME, exported: E.stamp() }, DB, { team: Object.assign({}, DB.team, { pin: "" }) }));
  try {
    const blob = new Blob([txt], { type: "application/json" }), a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    DB.lastBackup = E.stamp(); DB.chg = 0; saveLocal(); toast(t("exported"));
  } catch (e) { copyText(txt); toast(t("copied")); }
}
function importJson(txt) {
  try {
    const d = JSON.parse(txt);
    if (!d || !Array.isArray(d.contacts)) throw new Error("x");
    const m = E.mergeData(DB, d, td());
    E.COLLS.forEach(c => { DB[c] = m[c]; });
    ["log", "done", "rm", "snooze", "del", "metaAt"].forEach(k => { DB[k] = m[k]; });
    if (!DB.profile.name) DB.profile = m.profile;
    resnap(); saveLocal(); toast(t("imported", { n: m.n })); render();
  } catch (e) { toast(t("import_fail")); }
}

/* ---------------------------------------------------------------- Google Drive sync (WST v2.0, generalised; hidden until a client ID is set) */
const SYNC_OK = !!CONFIG.GOOGLE_CLIENT_ID, SYNC_FILE = "property-crm-data.json", GAPI = "https://www.googleapis.com/drive/v3", GUP = "https://www.googleapis.com/upload/drive/v3";
let TOK = null, SYNCING = false, SYNC_T = null;
try { const x = JSON.parse(localStorage.getItem(TOKKEY) || "null"); if (x && x.exp > Date.now() + 60000) TOK = x; } catch (e) { /* none */ }
function syncBanner() { return SYNC_OK && DB.sync.on && DB.sync.state === "need" ? '<button type="button" class="banner amber" data-a="syncGo">' + esc(t("sy_need")) + "</button>" : ""; }
function syncSoon() { if (!SYNC_OK || !DB.sync.on) return; clearTimeout(SYNC_T); SYNC_T = setTimeout(() => syncNow(false), 8000); }
function gisLoad() { return new Promise((res, rej) => { if (window.google && google.accounts && google.accounts.oauth2) return res(); const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.onload = res; s.onerror = () => rej(new Error("net")); document.head.appendChild(s); }); }
function getToken(interactive) {
  if (TOK && TOK.exp > Date.now() + 60000) return Promise.resolve(TOK.t);
  if (!interactive) return Promise.reject(new Error("need"));
  return gisLoad().then(() => new Promise((res, rej) => {
    google.accounts.oauth2.initTokenClient({ client_id: CONFIG.GOOGLE_CLIENT_ID, scope: "https://www.googleapis.com/auth/drive.appdata", callback: r => { if (r && r.access_token) { TOK = { t: r.access_token, exp: Date.now() + (+r.expires_in || 3600) * 1000 }; try { localStorage.setItem(TOKKEY, JSON.stringify(TOK)); } catch (e) { /* memory only */ } res(TOK.t); } else rej(new Error("auth")); }, error_callback: () => rej(new Error("auth")) }).requestAccessToken({ prompt: DB.sync.email ? "" : "consent" });
  }));
}
async function syncNow(interactive) {
  if (!SYNC_OK || !DB.sync.on || SYNCING) return;
  SYNCING = true;
  try {
    const tok = await getToken(interactive), H = { Authorization: "Bearer " + tok };
    const j = await (await fetch(GAPI + "/files?spaces=appDataFolder&fields=files(id)&q=" + encodeURIComponent("name='" + SYNC_FILE + "'"), { headers: H })).json();
    const files = (j && j.files) || [];
    for (const f of files) { const rem = await (await fetch(GAPI + "/files/" + f.id + "?alt=media", { headers: H })).json().catch(() => null); if (rem && Array.isArray(rem.contacts)) { const m = E.mergeData(DB, rem, td()); E.COLLS.concat(["log", "done", "rm", "snooze", "del", "profile", "settings", "metaAt"]).forEach(k => { DB[k] = m[k]; }); } }
    const body = JSON.stringify(Object.assign({ app: "property-crm" }, (() => { const o = {}; E.COLLS.concat(["log", "done", "rm", "snooze", "del", "profile", "settings", "metaAt"]).forEach(k => { o[k] = DB[k]; }); return o; })()));
    if (files[0]) await fetch(GUP + "/files/" + files[0].id + "?uploadType=media", { method: "PATCH", headers: Object.assign({ "Content-Type": "application/json" }, H), body: body });
    else { const bd = "pcrm" + Date.now(); await fetch(GUP + "/files?uploadType=multipart", { method: "POST", headers: Object.assign({ "Content-Type": "multipart/related; boundary=" + bd }, H), body: "--" + bd + "\r\nContent-Type: application/json\r\n\r\n" + JSON.stringify({ name: SYNC_FILE, parents: ["appDataFolder"] }) + "\r\n--" + bd + "\r\nContent-Type: application/json\r\n\r\n" + body + "\r\n--" + bd + "--" }); }
    DB.sync.last = DB.lastBackup = E.stamp(); DB.sync.state = "ok"; resnap(); saveLocal(); if (interactive) toast(t("sy_done")); render(true);
  } catch (e) { DB.sync.state = e.message === "need" ? "need" : "err"; saveLocal(); if (interactive) toast(t("sy_err")); }
  SYNCING = false;
}

const INAPP = /FBAN|FBAV|Instagram|WhatsApp|Line\//i.test(navigator.userAgent || "");
function syncCard() {
  if (!SYNC_OK) return "";
  let h = "<h3>" + esc(t("sy_title")) + '</h3><p class="small muted">' + esc(t("sy_intro")) + "</p>";
  if (!DB.sync.on) h += btn("syncConnect", esc(t("sy_connect")), "primary block");
  else h += '<p class="sp"><b>' + esc(t("sy_on")) + "</b>" + (DB.sync.email ? " · " + esc(t("sy_acct", { e: DB.sync.email })) : "") + '</p><p class="small">' + esc(DB.sync.last ? t("sy_last", { d: fd(String(DB.sync.last).slice(0, 10)) }) : t("sy_never")) + "</p>" +
    '<div class="btnrow">' + btn("syncGo", esc(t("sy_now")), "primary") + btn("syncOffAsk", esc(t("sy_off"))) + "</div>";
  return card(h + '<p class="small" style="margin:10px 0 0">' + esc(t("sy_same")) + "</p>");
}
/* first sign-in on this device: find out which Google account, then sync */
function syncConnect() {
  if (INAPP) { toast(t("sy_inapp")); return; }
  getToken(true).then(tok => fetch(GAPI + "/about?fields=user(emailAddress)", { headers: { Authorization: "Bearer " + tok } }).then(r => r.json()).catch(() => ({}))).then(j => {
    const em = (j && j.user && j.user.emailAddress) || "", prev = DB.sync.email;
    const go = () => { DB.sync.on = true; DB.sync.email = em || prev || ""; saveLocal(); syncNow(true).then(() => render(true)); };
    if (prev && em && prev !== em) confirmBox(t("sy_wrong", { a: prev, b: em }), t("sy_switch"), go); else go();
  }).catch(() => toast(t("sy_err")));
}
function syncOff() { DB.sync.on = false; DB.sync.pend = 0; DB.sync.state = ""; TOK = null; try { localStorage.removeItem(TOKKEY); } catch (e) { /* ignore */ } clearTimeout(SYNC_T); saveLocal(); toast(t("sy_off_done")); render(true); }

/* ---------------------------------------------------------------- actions */
const ds = el => el.dataset;
const ACT = {
  tab: el => { S.tab = ds(el).v; S.more = null; window.scrollTo(0, 0); render(); },
  more: el => { S.tab = "more"; S.more = ds(el).v || null; STACK = []; drawSheet(); window.scrollTo(0, 0); render(); },
  lang: el => { L = ds(el).v; DB.ui = L; saveLocal(); render(true); if (STACK.length) drawSheet(); },
  back: () => back(), close: () => closeSheet(),
  confirmYes: () => { const f = CONFIRM; CONFIRM = null; STACK.pop(); drawSheet(); if (f) f(); },
  confirmNo: () => { CONFIRM = null; back(); },
  toggle: el => { S[ds(el).v] = !S[ds(el).v]; render(true); },
  gate: () => { if (val("gcode").toUpperCase() === String(CONFIG.TEAM_CODE).toUpperCase()) { DB.gate = true; saveLocal(); render(); } else toast(t("g_wrong")); },
  onboard: () => { const o = JSON.parse(JSON.stringify(DB.profile)), bad = readForm(S._obF, o); if (bad.length) { toast(t("required", { x: bad.join(", ") })); return; } o.id = o.id || E.uid("u"); o.joinedAt = o.joinedAt || td(); DB.profile = o; DB.profileFromDemo = false; save(); render(); },
  task: el => openTask(ds(el).id),
  send: () => doSend(),
  copyMsg: async () => { const ok = await copyText(val("msg")); toast(ok ? t("copied") : t("copy_fail")); },
  markDone: () => { markTask(CUR, "done"); save(); if (QUEUE) queueNext(); else { back(); render(); } toast(t("marked")); },
  snooze: el => { DB.snooze[CUR.id] = E.addDays(td(), +ds(el).n); save(); if (QUEUE) queueNext(); else { back(); render(); } toast(t("snoozed")); },
  qskip: () => queueNext(),
  out: el => setOutcome(ds(el).id, ds(el).v),
  startToday: () => { const dt = E.dueToday(allTasks(), td(), +SET().cap || 0); startQueue(dt.shown, t("q_title")); },
  newLead: () => newContact(), eventMode: () => eventPick(),
  festSend: el => { const k = ds(el).k, d = ds(el).d; QUEUE = null; const list = DB.contacts.filter(c => (c.fest || []).indexOf(k) >= 0 && !c.optout && !DB.done[E.festId(c.id, k, d)]); startQueue(list.map(c => ({ id: E.festId(c.id, k, d), cid: c.id, c: c, kind: "fest", key: "fest", due: d, eff: d, x: {}, tpl: "fest_" + k })), t("fest_" + k)); },
  openContact: el => openContact(ds(el).id), editContact: el => editContact(ds(el).id), saveContact: el => saveContact(ds(el).id),
  openDeal: el => openDeal(ds(el).id), openProject: el => openProject(ds(el).id), openListing: el => openListing(ds(el).id),
  dk: el => { S.dk = ds(el).v; render(); }, cf: el => { S.cf = ds(el).v; render(true); }, ptab: el => { S.ptab = ds(el).v; render(); }, period: el => { S.period = ds(el).v; render(true); },
  newDeal: el => { const x = ds(el); newDeal(x.k || "new", x.c || ""); if (x.p || x.l) { setTimeout(() => { if (x.p && $("f_projectId")) $("f_projectId").value = x.p; if (x.l && $("f_listingId")) $("f_listingId").value = x.l; }, 0); } },
  createDeal: () => createDeal(),
  advance: el => {
    const d = Dl(ds(el).id), st = ds(el).v;
    if (st === "appt" && !(d.appts || []).some(a => !a.done)) { apAdd(d.id, true); return; }
    if (st === "booking" && !(d.tag && d.tag.at)) { const p = P(d.projectId); d.tag = { at: td(), exp: E.tagExpiry(td(), p) }; d.booking = Object.assign({ at: td() }, d.booking || {}); }
    if (st === "visited") (d.appts || []).forEach(a => { if (!a.done && String(a.at).slice(0, 10) <= td()) { a.done = true; a.result = "follow"; } });
    E.setStage(d, st, td(), DB.profile.id); logIt(d.contactId, "stage", st, stageLabel(d.kind, st));
    if (d.kind === "rent" && st === "tenancy" && !(d.tenancy && d.tenancy.from)) d.tenancy = { from: td(), to: E.addDays(E.addYears(td(), 1), -1) };
    save(); refresh(); toast(t("stage_moved", { s: stageLabel(d.kind, st) }));
    if (st === "booking" && !(P(d.projectId) || {}).tagDays) toast(t("tag_set_manual"));
  },
  stagePick: el => { const d = Dl(ds(el).id); openSheet(t("other_stage"), () => E.PIPES[d.kind].map(s => btn("stageTo", esc(stageLabel(d.kind, s)) + (s === d.stage ? " ✓" : ""), "block", dat({ id: d.id, v: s }))).join("") + field(t("back_reason"), '<input id="bwhy" type="text">', t("back_reason_h")), "stpick"); },
  stageTo: el => { const d = Dl(ds(el).id), r = E.setStage(d, ds(el).v, td(), DB.profile.id, val("bwhy")); if (!r.ok) { toast(t("back_needs_reason")); return; } logIt(d.contactId, "stage", ds(el).v, stageLabel(d.kind, ds(el).v)); save(); back(); refresh(); },
  cancelDeal: el => { const id = ds(el).id; openSheet(t("cancel_deal"), () => formHtml([{ k: "reason", ty: "sel", lab: t("cx_reason"), blank: false, opts: opts(E.CANCEL_WHY, "cx_") }, { k: "refund", ty: "sel", lab: t("refund"), blank: false, opts: opts(E.REFUND, "refund_"), hint: t("refund_h") }, { k: "note", ty: "text", lab: t("notes") }], { reason: "loan", refund: "pending" }) + '<p class="caveat">' + esc(t("cx_h")) + "</p>" + btn("cancelSave", esc(t("cancel_deal")), "danger block", dat({ id: id })), "cx"); },
  cancelSave: el => { const d = Dl(ds(el).id), o = {}; readForm([{ k: "reason", ty: "sel" }, { k: "refund", ty: "sel" }, { k: "note", ty: "text" }], o); E.cancelDeal(d, td(), o.reason, o.refund, o.note, P(d.projectId), SET()); logIt(d.contactId, "cancel", o.reason); save(); back(); refresh(); toast(d.comm.clawback ? t("cx_done_cb", { x: rm(d.comm.clawback.amount) }) : t("cx_done")); },
  cbStatus: el => { const d = Dl(ds(el).id); d.comm.clawback.status = "settled"; save(); refresh(); },
  saveNext: el => { const d = Dl(ds(el).id), o = { next: Object.assign({}, d.next || {}) }; readForm([{ k: "next.txt", ty: "text" }, { k: "next.due", ty: "date" }], o); d.next = E.isDate(o.next.due) ? { k: (d.next && d.next.k) || "na_custom", txt: o.next.txt, due: o.next.due } : null; save(); refresh(); toast(t("saved")); },
  saveDeal: el => {
    const d = Dl(ds(el).id), o = JSON.parse(JSON.stringify(d)), F = dealFields(d);
    readForm(F, o);
    if (o.tag && E.isDate(o.tag.at) && !E.isDate(o.tag.exp)) o.tag.exp = E.tagExpiry(o.tag.at, P(o.projectId));
    if (o.tag && !E.isDate(o.tag.at)) delete o.tag;
    if (o.cobroke && !o.cobroke.agentId && !+o.cobroke.pct) delete o.cobroke;
    if (o.lockin && !+o.lockin.years) delete o.lockin;
    Object.assign(d, o); save(); refresh(); toast(t("saved"));
  },
  saveComm: el => {
    const d = Dl(ds(el).id), o = JSON.parse(JSON.stringify(d)), F = [{ k: "comm.rate", ty: "pct" }, { k: "comm.months", ty: "num" }, { k: "comm.fixed", ty: "money" }, { k: "comm.renPct", ty: "pct" }, { k: "comm.ovOn", ty: "check" }, { k: "comm.ovPct", ty: "pct" }, { k: "comm.ovBy", ty: "sel" }, { k: "comm.tax", ty: "text" }].filter(f => $("f_" + f.k.replace(/\./g, "_")));
    readForm(F, o);
    const old = d.comm.tranches || [], tl = lines(val("f_tr"));
    o.comm.tranches = tl.map((a, i) => Object.assign({ id: "t" + (i + 1), status: "none" }, old[i] || {}, { label: a[0], pct: +a[1] || 0 }));
    if (!o.comm.fixed) delete o.comm.fixed;
    d.comm = o.comm; save(); refresh(); toast(t("saved"));
  },
  trNext: el => {
    const d = Dl(ds(el).id), tr = d.comm.tranches.find(x => x.id === ds(el).v), nx = { none: "claimed", claimed: "received", received: "paid" }[tr.status || "none"];
    tr.status = nx; tr[{ claimed: "claimAt", received: "recvAt", paid: "paidAt" }[nx]] = td();
    if (nx === "claimed") { tr.with = d.kind === "new" ? "developer" : d.cobroke ? "cobroke" : "client"; if (!E.reached(d, "claim") && d.kind === "new" && E.reached(d, "spa")) E.setStage(d, "claim", td(), DB.profile.id); }
    if (nx === "received" && d.kind === "new" && d.comm.tranches.every(x => x.status === "received" || x.status === "paid") && E.stageIdx(d) < E.PIPES.new.indexOf("received")) E.setStage(d, "received", td(), DB.profile.id);
    logIt(d.contactId, "comm", nx, tr.label); save(); refresh(); toast(t("trs_" + nx));
  },
  tplSend: el => { const x = ds(el), c = C(x.id); CUR = { id: "adhoc|" + Date.now(), cid: c.id, c: c, kind: "fu", due: td(), eff: td(), x: { did: x.did || "", pid: x.pid || "", lid: x.lid || "" } }; const key = x.k; openSheet(t("tpl_" + key) !== "tpl_" + key ? t("tpl_" + key) : t("send_wa"), () => { const msg = buildMsg(key, c, CUR.x); return sendWarn(c) + '<textarea id="msg" rows="8" data-in="msg">' + esc(msg) + '</textarea><div id="ck">' + checksBox(msg, { project: P(CUR.x.pid || (Dl(CUR.x.did) || {}).projectId), td: td(), S: SET() }) + '</div><div class="btnrow">' + btn("sendAdhoc", ICON.wa + esc(t("send_wa")), "wa", dat({ k: key })) + btn("copyMsg", ICON.copy + esc(t("copy"))) + "</div>"; }, "adhoc"); },
  sendAdhoc: el => { const c = CUR.c, msg = val("msg"); logIt(c.id, "sent", ds(el).k); save(); if (c.demo) { copyText(msg); toast(t("demo_copied")); } else window.open(E.waLink(c.phone, msg), "_blank", "noopener"); back(); refresh(); },
  callLog: el => { logIt(ds(el).id, "call", ""); save(); },
  waLog: el => { logIt(ds(el).id, "wa", ""); save(); },
  apAdd: el => apAdd(ds(el).id),
  apSave: el => { const d = Dl(ds(el).id), o = {}; const bad = readForm(apFields(), o); if (bad.length || !o.at) { toast(t("required", { x: t("date") })); return; } const ap = { id: E.uid("a"), at: o.at, kind: o.kind || "showflat", place: o.place || "", done: false }; d.appts = (d.appts || []).concat([ap]); logIt(d.contactId, "appt", ap.kind, ap.at); if (ds(el).adv === "1" || (d.kind === "new" && E.stageIdx(d) < 2)) E.setStage(d, d.kind === "new" ? "appt" : d.stage === "lead" || d.stage === "qualified" ? "viewing" : d.stage, td(), DB.profile.id); save(); back(); refresh(); },
  apDone: el => { const d = Dl(ds(el).id), id = ds(el).v; openSheet(t("ap_result"), () => ["follow", "booked", "noshow", "notinterested"].map(r => btn("apRes", esc(t("res_" + r)), "block", dat({ id: d.id, v: id, r: r }))).join(""), "apres"); },
  apRes: el => {
    const d = Dl(ds(el).id), a = d.appts.find(x => x.id === ds(el).v), r = ds(el).r;
    a.done = true; a.result = r; logIt(d.contactId, "apptres", r);
    if (r !== "noshow" && d.kind === "new" && E.stageIdx(d) < E.PIPES.new.indexOf("visited")) E.setStage(d, "visited", String(a.at).slice(0, 10), DB.profile.id);
    if (r === "booked" && d.kind === "new") { const p = P(d.projectId); E.setStage(d, "booking", td(), DB.profile.id); d.tag = d.tag || { at: td(), exp: E.tagExpiry(td(), p) }; }
    if (r === "notinterested") { const c = C(d.contactId); if (c) c.temp = "cold"; }
    save(); back(); refresh();
  },
  loanAdd: el => { const id = ds(el).id; openSheet(t("loans"), () => formHtml([{ k: "bank", ty: "text", lab: t("bank"), req: true }, { k: "banker", ty: "sel", lab: t("banker"), opts: DB.partners.filter(x => x.kind === "banker").map(x => [x.name, x.name + " (" + (x.firm || "") + ")"]) }, { k: "at", ty: "date", lab: t("submitted") }], { at: td() }) + '<p class="caveat">' + esc(t("loan_h")) + "</p>" + btn("loanSave", esc(t("save")), "primary block", dat({ id: id })), "loan"); },
  loanSave: el => { const d = Dl(ds(el).id), o = {}; if (readForm([{ k: "bank", ty: "text", lab: t("bank"), req: true }, { k: "banker", ty: "sel" }, { k: "at", ty: "date" }], o).length) { toast(t("required", { x: t("bank") })); return; } d.loans = (d.loans || []).concat([{ bank: o.bank, banker: o.banker, at: o.at || td(), st: "submitted" }]); if (d.kind === "new" && E.stageIdx(d) < E.PIPES.new.indexOf("loan")) E.setStage(d, "loan", td(), DB.profile.id); save(); back(); refresh(); },
  depAdd: el => { const d = Dl(ds(el).id), set = SET(); openSheet(t("deposits"), () => formHtml([{ k: "type", ty: "sel", lab: t("dep_type"), blank: false, opts: opts(["booking", "earnest", "balance", "security", "utility", "other"], "dep_") }, { k: "amount", ty: "money", lab: t("amount"), req: true, hint: d.kind === "sub" ? t("dep_sub_h", { e: set.subsale.earnestPct, b: set.subsale.balancePct }) : d.kind === "rent" ? t("dep_rent_h", { s: set.rental.securityMonths, u: set.rental.utilityMonths, b: set.rental.bookingMonths }) : "" }, { k: "paidTo", ty: "sel", lab: t("paid_to"), req: true, opts: opts(E.PAID_TO, "paidto_"), hint: t("paid_to_h") }, { k: "at", ty: "date", lab: t("date") }], { at: td(), type: d.kind === "rent" ? "security" : d.kind === "sub" ? "earnest" : "booking" }) + btn("depSave", esc(t("save")), "primary block", dat({ id: d.id })), "dep"); },
  depSave: el => { const d = Dl(ds(el).id), o = {}; const bad = readForm([{ k: "type", ty: "sel" }, { k: "amount", ty: "money", lab: t("amount"), req: true }, { k: "paidTo", ty: "sel", lab: t("paid_to"), req: true }, { k: "at", ty: "date" }], o); if (bad.length || !o.amount) { toast(t("required", { x: bad.join(", ") || t("amount") })); return; } d.deposits = (d.deposits || []).concat([o]); save(); back(); refresh(); if (o.paidTo === "other") toast(t("flagx_deposit")); },
  delDeal: el => confirmBox(t("del_confirm"), t("delete"), () => { DB.deals = DB.deals.filter(d => d.id !== ds(el).id); save(); closeSheet(); toast(t("deleted")); }, true),
  delContact: el => confirmBox(t("del_c_confirm"), t("delete"), () => { const id = ds(el).id; DB.contacts = DB.contacts.filter(c => c.id !== id); DB.deals = DB.deals.filter(d => d.contactId !== id); DB.reqs = DB.reqs.filter(r => r.contactId !== id); save(); closeSheet(); toast(t("deleted")); }, true),
  newReq: el => editReq("", ds(el).c), editReq: el => editReq(ds(el).id), saveReq: el => saveReq(ds(el).id, ds(el).c),
  kycEdit: el => kycEdit(ds(el).id),
  saveKyc: el => { const c = C(ds(el).id), o = JSON.parse(JSON.stringify(c)); readForm(S._kycF, o); c.kyc = o.kyc; c.workPass = o.workPass && (o.workPass.valid || o.workPass.to) ? o.workPass : null; E.cleanContact(c); logIt(c.id, "kyc", c.kyc.done ? "done" : "open"); save(); back(); refresh(); },
  optToggle: el => { const c = C(ds(el).id); if (c.optout) delete c.optout; else { c.optout = { at: td() }; if (c.consent) c.consent.yes = false; } logIt(c.id, c.optout ? "optout" : "optin", ""); save(); refresh(); },
  fuAdd: el => { const id = ds(el).id; openSheet(t("fu"), () => formHtml([{ k: "at", ty: "date", lab: t("date"), req: true }, { k: "note", ty: "text", lab: t("notes") }], { at: E.addMonths(td(), 1) }) + btn("fuSave", esc(t("save")), "primary block", dat({ id: id })), "fu"); },
  fuSave: el => { const c = C(ds(el).id), o = {}; if (readForm([{ k: "at", ty: "date", lab: t("date"), req: true }, { k: "note", ty: "text" }], o).length) return; c.fu = (c.fu || []).concat([{ id: E.uid("f"), at: o.at, note: E.scrub(o.note) }]); save(); back(); refresh(); },
  addNote: el => { const v = E.scrub(val("hnote")); if (!v) return; logIt(ds(el).id, "note", "", v); save(); refresh(); toast(t("saved")); },
  newProject: () => editProject(""), editProject: el => editProject(ds(el).id), saveProject: el => saveProject(ds(el).id),
  newListing: el => editListing("", ds(el).v), editListing: el => editListing(ds(el).id), saveListing: el => saveListing(ds(el).id),
  viewAdd: el => { const id = ds(el).id; openSheet(t("viewings"), () => formHtml([{ k: "at", ty: "date", lab: t("date") }, { k: "who", ty: "text", lab: t("viewer") }, { k: "fb", ty: "text", lab: t("feedback") }], { at: td() }) + btn("viewSave", esc(t("save")), "primary block", dat({ id: id })), "view"); },
  viewSave: el => { const l = Lst(ds(el).id), o = {}; readForm([{ k: "at", ty: "date" }, { k: "who", ty: "text" }, { k: "fb", ty: "text" }], o); l.viewings = (l.viewings || []).concat([o]); save(); back(); refresh(); },
  offerAdd: el => { const id = ds(el).id; openSheet(t("offers"), () => formHtml([{ k: "at", ty: "date", lab: t("date") }, { k: "from", ty: "text", lab: t("offer_from") }, { k: "amt", ty: "money", lab: t("amount") }, { k: "st", ty: "sel", lab: t("status"), blank: false, opts: opts(["open", "accepted", "rejected"], "of_") }], { at: td(), st: "open" }) + btn("offerSave", esc(t("save")), "primary block", dat({ id: id })), "offer"); },
  offerSave: el => { const l = Lst(ds(el).id), o = {}; readForm([{ k: "at", ty: "date" }, { k: "from", ty: "text" }, { k: "amt", ty: "money" }, { k: "st", ty: "sel" }], o); l.offers = (l.offers || []).concat([o]); if (o.st === "accepted") l.status = "offer"; save(); back(); refresh(); },
  eventNew: () => eventNew(),
  eventSave: () => { const o = {}; const bad = readForm(eventFields(), o); if (bad.length) { toast(t("required", { x: bad.join(", ") })); return; } const e = Object.assign({ id: E.uid("e"), createdAt: E.stamp() }, o); DB.events.push(e); save(); EVENT = Object.assign({ n: 0 }, e); eventForm(); },
  eventGo: el => { const e = find("events", ds(el).id); EVENT = Object.assign({ n: DB.contacts.filter(c => c.eventId === e.id).length }, e); eventForm(); },
  eventLead: () => eventLead(),
  eventEnd: () => { const n = EVENT ? EVENT.n : 0; EVENT = null; closeSheet(); toast(t("event_done", { n: n })); },
  blastGo: () => { const b = S.blast, r = blastRecipients(); startQueue(r.list.map(c => ({ id: c.id + "|camp_" + b.tpl + "_" + td(), cid: c.id, c: c, kind: "camp", due: td(), eff: td(), x: {}, tpl: b.tpl })), t("tpl_" + b.tpl)); },
  teamSave: () => { DB.team.url = val("tm_url"); DB.team.secret = val("tm_secret"); if ($("tm_pin")) DB.team.pin = val("tm_pin"); saveLocal(); toast(t("saved")); if (DB.team.url) teamSync(true); render(true); },
  teamSync: () => teamSync(true),
  copyJoin: async () => { await copyText(joinLink()); toast(t("copied")); },
  rptSend: () => { const p = E.memberPayload(DB, td(), SET(), { team: DB.profile.teamName }), msg = t("rpt_msg", { n: DB.profile.name }) + "\n" + E.encodeReport(p); if (E.validPhone(E.normPhone(DB.profile.leaderPhone))) window.open(E.waLink(E.normPhone(DB.profile.leaderPhone), msg), "_blank", "noopener"); else { copyText(msg); toast(t("rpt_copied")); } },
  boardPaste: () => { const ps = E.decodeReports(val("bd_txt")); if (!ps.length) { toast(t("paste_none")); return; } const cur = (DB.board && DB.board.payloads) || [], by = {}; cur.concat(ps.map(p => Object.assign({ team: p.team || DB.profile.teamName }, p))).forEach(p => { by[p.member.id] = p; }); DB.board = { at: E.stamp(), src: "paste", payloads: Object.keys(by).map(k => by[k]) }; saveLocal(); render(true); toast(t("paste_ok", { n: ps.length })); },
  saveTargets: () => { const tg = Object.assign({}, DB.settings.targets || {}); document.querySelectorAll("[data-tg]").forEach(i => { const o = tg[i.dataset.tg] = tg[i.dataset.tg] || {}; o[i.dataset.k] = i.value.trim(); }); DB.settings.targets = tg; save(); render(true); toast(t("saved")); },
  saveSettings: () => {
    const o = { profile: JSON.parse(JSON.stringify(DB.profile)), settings: {} }, bad = readForm(settingsFields(), o);
    if (bad.length) { toast(t("required", { x: bad.join(", ") })); return; }
    ARR.forEach(k => { const v = String(o.settings[k + "Txt"] || ""); delete o.settings[k + "Txt"]; o.settings[k] = v.split(/[,\s]+/).map(Number).filter(n => !isNaN(n) && String(n) !== "" && n >= 0).filter((n, i, a) => a.indexOf(n) === i); if (k !== "rpgtYears" && !o.settings[k].length) delete o.settings[k]; });
    o.settings.cap = +o.settings.cap;
    o.profile.phone = E.normPhone(o.profile.phone); o.profile.leaderPhone = E.normPhone(o.profile.leaderPhone);
    DB.profile = o.profile; DB.profileFromDemo = false; DB.settings = Object.assign({}, DB.settings, o.settings); save(); render(true); toast(t("saved"));
  },
  exportJson: () => exportJson(), importOpen: () => $("ifile").click(),
  demo: el => { loadDemo(ds(el).v, ds(el).i); STACK = []; drawSheet(); S.tab = "today"; S.more = null; render(); },
  clearDemo: () => { clearDemo(); render(); },
  eraseAll: () => confirmBox(t("erase_confirm"), t("s_erase_btn"), () => { localStorage.removeItem(KEY); DB = E.blank(); resnap(); closeSheet(); }, true),
  syncGo: () => syncNow(true), syncConnect: () => syncConnect(), syncOffAsk: () => confirmBox(t("sy_off_q"), t("sy_off"), syncOff)
};
function apFields() { return [{ k: "at", ty: "datetime", lab: t("date_time"), req: true }, { k: "kind", ty: "sel", lab: t("ap_kind"), blank: false, opts: opts(["showflat", "viewing", "meeting", "call"], "ap_") }, { k: "place", ty: "text", lab: t("place") }]; }
function apAdd(id, adv) { const d = Dl(id), p = P(d.projectId); openSheet(t("appt_new"), () => formHtml(apFields(), { at: E.addDays(td(), 1) + "T11:00:00", kind: d.kind === "new" ? "showflat" : "viewing", place: p && p.showflat ? p.showflat.addr : "" }) + btn("apSave", esc(t("save")), "primary block", dat({ id: id, adv: adv ? "1" : "" })), "ap"); }

/* message edits re-run the red-line check live */
const INP = {
  dmy: el => { const h = el.parentNode && el.parentNode.querySelector(".dmy"); if (h) h.textContent = el.value ? fd(el.value) + (el.type === "datetime-local" ? " " + fmtTime(el.value + ":00") : "") : ""; },
  msg: el => { const box = $("ck"); if (box) { const k = CUR || {}, d = k.x && k.x.did ? Dl(k.x.did) : null; box.innerHTML = checksBox(el.value, { project: d ? P(d.projectId) : k.x && k.x.pid ? P(k.x.pid) : null, td: td(), S: SET() }); } },
  cq: el => { S.cq = el.value; const pos = el.selectionStart; render(true); const n = $("cq"); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { /* ignore */ } } }
};
const CHG = {
  fest: el => { const c = C(el.dataset.id), k = el.dataset.v, s = new Set(c.fest || []); if (el.checked) s.add(k); else s.delete(k); c.fest = E.FESTS.map(f => f.k).filter(x => s.has(x)); save(); toast(t("saved")); },
  loanSt: el => { const d = Dl(el.dataset.id), x = d.loans[+el.dataset.v]; x.st = el.value; if (el.value === "approved") { x.lo = x.lo || td(); if (d.kind === "new" && E.stageIdx(d) < E.PIPES.new.indexOf("lo")) E.setStage(d, "lo", td(), DB.profile.id); } save(); refresh(); },
  blast: el => { S.blast[el.dataset.v] = el.value; render(true); },
  ifile: el => { const f = el.files && el.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => importJson(String(r.result || "")); r.readAsText(f); }
};
document.addEventListener("click", e => {
  const el = e.target.closest("[data-a]");
  if (!el) { if (e.target.classList && e.target.classList.contains("overlay")) closeSheet(); return; }
  const f = ACT[el.dataset.a];
  if (!f) return;
  if (el.tagName === "A" && (el.dataset.a === "callLog" || el.dataset.a === "waLog")) { f(el); return; }
  e.preventDefault();
  f(el);
});
document.addEventListener("input", e => { const el = e.target.closest("[data-in]"); if (el && INP[el.dataset.in]) INP[el.dataset.in](el); });
document.addEventListener("change", e => { const el = e.target.closest("[data-ch]"); if (el && CHG[el.dataset.ch]) CHG[el.dataset.ch](el); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && STACK.length) back(); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") render(true); else if (DB.sync.on) syncNow(false); });

/* join link: #join=... fills the team link on a REN's phone */
(function () {
  const m = location.hash.match(/join=([^&]+)/);
  if (!m) return;
  try { const j = JSON.parse(atob(decodeURIComponent(m[1]))); DB.team.url = j.u; DB.team.secret = j.s; if (j.t && !DB.profile.teamName) DB.profile.teamName = j.t; saveLocal(); history.replaceState(null, "", location.pathname); setTimeout(() => toast(t("joined")), 600); } catch (e) { /* ignore a bad link */ }
})();
/* test hook (used by the in-browser checks; harmless in production) */
window.__CRM = { get DB() { return DB; }, render: render, loadDemo: loadDemo, setLang: l => { L = l; DB.ui = l; render(); }, t: t, S: S, ACT: ACT, CHG: CHG, open: { deal: openDeal, contact: openContact, project: openProject, listing: openListing, task: openTask }, tasks: allTasks, buildMsg: buildMsg, get STACK() { return STACK; }, closeSheet: closeSheet };
if ("serviceWorker" in navigator && /^https?:/.test(location.protocol) && !/localhost|127\.0\.0\.1/.test(location.hostname)) navigator.serviceWorker.register("sw.js").catch(() => {});
render();
})();
