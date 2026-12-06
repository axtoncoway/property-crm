/* =====================================================================
   [CRM NAME] — engine.js
   Pure business logic: no DOM, no storage, no network.
   Runs in the browser (window.ENGINE) and in Node for tests (require).
   Ported from WST CRM v2.0: dates, merge, follow-up engine, slow-down rule.
   ===================================================================== */
(function (root) {
"use strict";
const E = {};

/* ---------------------------------------------------------------- dates (stored ISO, shown DD/MM/YYYY, Malaysia time) */
const pad = n => String(n).padStart(2, "0");
const iso = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
function parse(s) { const p = String(s).slice(0, 10).split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]); }
const isDate = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(parse(s)) === s;
const TZ = "Asia/Kuala_Lumpur";
function partsMY(d) {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  const o = {};
  f.formatToParts(d || new Date()).forEach(p => { o[p.type] = p.value; });
  return o;
}
/* "today" and timestamps always in Malaysia time, whatever the phone is set to */
function today(d) { const o = partsMY(d); return o.year + "-" + o.month + "-" + o.day; }
function stamp(d) { const o = partsMY(d); return o.year + "-" + o.month + "-" + o.day + "T" + o.hour + ":" + o.minute + ":" + o.second; }
function addDays(s, n) { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
function addMonths(s, n) {
  const p = String(s).slice(0, 10).split("-").map(Number);
  const tm = p[1] - 1 + n, ty = p[0] + Math.floor(tm / 12), mm = ((tm % 12) + 12) % 12;
  const last = new Date(ty, mm + 1, 0).getDate();
  return ty + "-" + pad(mm + 1) + "-" + pad(Math.min(p[2], last));
}
const addYears = (s, n) => addMonths(s, 12 * n);
const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
function monthsElapsed(a, b) {
  const x = a.split("-").map(Number), y = b.split("-").map(Number);
  let m = (y[0] - x[0]) * 12 + (y[1] - x[1]);
  if (y[2] < x[2]) m--;
  return m;
}
/* DD/MM/YYYY, zero-padded */
const fmtDate = s => { if (!isDate(String(s || "").slice(0, 10))) return ""; const p = String(s).slice(0, 10).split("-"); return p[2] + "/" + p[1] + "/" + p[0]; };
/* accepts DD/MM/YYYY, D/M/YYYY or YYYY-MM-DD */
function toISO(s) {
  s = String(s || "").trim();
  if (isDate(s)) return s;
  const m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
  if (!m) return "";
  const r = m[3] + "-" + pad(+m[2]) + "-" + pad(+m[1]);
  return isDate(r) ? r : "";
}
Object.assign(E, { pad, iso, parse, isDate, today, stamp, addDays, addMonths, addYears, daysBetween, monthsElapsed, fmtDate, toISO, TZ });

/* ---------------------------------------------------------------- money: integer sen */
function toSen(v) {
  if (typeof v === "number") return Math.round(v * 100);
  const s = String(v == null ? "" : v).replace(/RM/i, "").replace(/[,\s]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return 0;
  return Math.round(parseFloat(s) * 100);
}
function fmtRM(sen, keepCents) {
  sen = Math.round(+sen || 0);
  const neg = sen < 0, a = Math.abs(sen), rm = Math.floor(a / 100), c = a % 100;
  const s = String(rm).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (neg ? "-" : "") + "RM " + s + (c || keepCents ? "." + pad(c) : "");
}
const pctOf = (sen, pct) => Math.round((+sen || 0) * (+pct || 0) / 100);
Object.assign(E, { toSen, fmtRM, pctOf });

/* ---------------------------------------------------------------- phone & ids */
function normPhone(raw) {
  let s = String(raw || "").trim().replace(/[\s\-().]/g, "");
  if (!s) return "";
  if (s.startsWith("+")) s = s.slice(1);
  else if (s.startsWith("00")) s = s.slice(2);
  else if (s.startsWith("0")) s = "60" + s.slice(1);
  else if (/^1\d{7,9}$/.test(s)) s = "60" + s;
  return s.replace(/\D/g, "");
}
const validPhone = n => /^\d{10,15}$/.test(n || "");
function showPhone(n) {
  if (!n) return "";
  if (n.startsWith("60")) { const r = "0" + n.slice(2); return r.slice(0, 3) + "-" + r.slice(3); }
  return "+" + n;
}
const waLink = (phone, msg) => "https://wa.me/" + phone + (msg ? "?text=" + encodeURIComponent(msg) : "");
let SEQ = 0;
const uid = p => (p || "x") + Date.now().toString(36) + (SEQ++).toString(36) + Math.random().toString(36).slice(2, 6);
/* what the duplicate check hashes: team secret + normalised phone. NOT anonymous to anyone holding the secret. */
const hashInput = (secret, phone) => "v1|" + String(secret || "") + "|" + normPhone(phone);
function initials(name) {
  const w = String(name || "").replace(/\b(mr|mrs|ms|miss|dr|encik|en|puan|pn|cik|datuk|dato'?|datin|tan sri)\b\.?/gi, " ").trim().split(/\s+/).filter(Boolean);
  if (!w.length) return "?";
  if (/[㐀-鿿]/.test(w[0]) && w.length === 1) return w[0].charAt(0);
  return w.slice(0, 2).map(x => x.charAt(0).toUpperCase()).join("");
}
Object.assign(E, { normPhone, validPhone, showPhone, waLink, uid, hashInput, initials });

/* ---------------------------------------------------------------- pipelines */
const PIPES = {
  new: ["lead", "qualified", "appt", "visited", "booking", "loan", "lo", "spa", "claim", "received", "vp", "after"],
  sub: ["lead", "qualified", "viewing", "otp", "accepted", "spa", "lo", "consent", "completion", "vp", "after"],
  rent: ["lead", "qualified", "viewing", "loo", "ta", "stamped", "deposits", "handover", "tenancy", "ended"]
};
const LISTING_ST = ["appt", "auth", "live", "offer", "closed", "withdrawn"];
/* default next action (days after entering the stage) — editable per deal */
const NEXT_DAYS = {
  new: { lead: 0, qualified: 2, appt: -1, visited: 1, booking: 7, loan: 14, lo: 14, spa: 3, claim: 30, received: null, vp: 3, after: null },
  sub: { lead: 0, qualified: 2, viewing: 1, otp: 7, accepted: 7, spa: 14, lo: 14, consent: 30, completion: 7, vp: 3, after: null },
  rent: { lead: 0, qualified: 2, viewing: 1, loo: 7, ta: 7, stamped: 3, deposits: 3, handover: 3, tenancy: null, ended: null }
};
const CANCEL_WHY = ["loan", "withdrew", "developer", "tagging", "other"];
const REFUND = ["na", "pending", "refunded", "forfeited"];
const PAID_TO = ["client_acc", "lawyer", "developer", "other"];   /* deliberately no "personal account" */
const SOURCES = ["roadshow", "expo", "propertyguru", "iproperty", "mudah", "edgeprop", "fb", "ig", "xhs", "tiktok", "walkin", "referral", "existing", "cold", "other"];
const TEMPS = ["hot", "warm", "cold", "dormant"];
const ROLES = ["buyer", "seller", "landlord", "tenant", "investor"];
const LANGS = ["en", "zh", "ms"];
const stageIdx = d => (PIPES[d.kind] || []).indexOf(d.stage);
const reached = (d, st) => { const i = (PIPES[d.kind] || []).indexOf(st); return i >= 0 && stageIdx(d) >= i; };
const stageAt = (d, st) => (d.stages && d.stages[st] && d.stages[st].at) || "";
const isOpen = d => !d.cancel && !(d.kind === "rent" && d.stage === "ended") && d.stage !== "after";
/* the date a deal "closed" for 6i purposes */
const closeStage = d => (d.kind === "rent" ? "ta" : "spa");
/* move a deal to a stage; records the date; never silently moves back */
function setStage(d, st, at, by, why) {
  const order = PIPES[d.kind] || [];
  const to = order.indexOf(st), from = stageIdx(d);
  if (to < 0) return { ok: false, err: "stage" };
  if (to < from && !why) return { ok: false, err: "back_reason" };
  d.stages = d.stages || {};
  d.stages[st] = { at: at, by: by || "" };
  if (to < from) d.stages[st].back = String(why).slice(0, 120);
  d.stage = st;
  const nd = NEXT_DAYS[d.kind] && NEXT_DAYS[d.kind][st];
  if (nd == null) d.next = null;
  else {
    let due = addDays(at, nd);
    if (st === "appt") { const ap = (d.appts || []).filter(a => !a.done).sort((a, b) => (a.at < b.at ? -1 : 1))[0]; if (ap) due = addDays(String(ap.at).slice(0, 10), -1); }
    if (due < at) due = at;
    d.next = { k: "na_" + d.kind + "_" + st, due: due };
  }
  return { ok: true };
}
function cancelDeal(d, at, reason, refund, note, project, S) {
  d.cancel = { at: at, reason: CANCEL_WHY.indexOf(reason) >= 0 ? reason : "other", refund: REFUND.indexOf(refund) >= 0 ? refund : "na", note: String(note || "").slice(0, 200) };
  d.next = null;
  const cb = clawbackAmount(d, project, S);
  if (cb > 0) d.comm.clawback = { amount: cb, status: "pending" };
  /* tranches not yet received are dropped from receivables */
  ((d.comm && d.comm.tranches) || []).forEach(t => { if (t.status === "claimed" || !t.status || t.status === "none") t.status = "void"; });
  return d;
}
Object.assign(E, { PIPES, LISTING_ST, NEXT_DAYS, CANCEL_WHY, REFUND, PAID_TO, SOURCES, TEMPS, ROLES, LANGS, stageIdx, reached, stageAt, isOpen, closeStage, setStage, cancelDeal });

/* ---------------------------------------------------------------- tagging */
function tagExpiry(tagAt, project) {
  const v = project && +project.tagDays > 0 ? +project.tagDays : 0;
  return isDate(tagAt) && v ? addDays(tagAt, v) : "";
}
/* tagging only matters until SPA is signed */
const tagLive = d => d.kind === "new" && !d.cancel && d.tag && isDate(d.tag.exp) && !reached(d, "spa");
Object.assign(E, { tagExpiry, tagLive });

/* ---------------------------------------------------------------- projects */
function campaignsLive(p, td) { return (p.campaigns || []).filter(c => isDate(c.to) && c.to >= td && (!isDate(c.from) || c.from <= td)); }
function priceStale(p, td, days) { return !!(p && p.priceList && isDate(p.priceList.date) && daysBetween(p.priceList.date, td) > (days || 30)) || !(p && p.priceList && isDate(p.priceList.date)); }
function projectRange(p) {
  const us = (p.units || []).filter(u => u.min || u.max);
  if (!us.length) return { lo: 0, hi: 0 };
  return { lo: Math.min.apply(null, us.map(u => +u.min || +u.max)), hi: Math.max.apply(null, us.map(u => +u.max || +u.min)) };
}
Object.assign(E, { campaignsLive, priceStale, projectRange });

/* ---------------------------------------------------------------- commission (all amounts in sen) */
function commCalc(d, project, S) {
  const c = d.comm || {}, sc = (S && S.comm) || {};
  let gross = 0;
  if (c.fixed) gross = +c.fixed;
  else if (d.kind === "rent") gross = Math.round((+d.rent || 0) * (+c.months || 0));
  else {
    const basis = c.basis || (project && project.commBasis) || "spa";
    const amt = basis === "net" && +d.netPrice ? +d.netPrice : +d.price || 0;
    const rate = c.rate != null && c.rate !== "" ? +c.rate : project ? +project.commRate || 0 : 0;
    gross = pctOf(amt, rate);
  }
  const cob = d.cobroke && +d.cobroke.pct > 0 ? +d.cobroke.pct : 0;
  const ourSide = gross - pctOf(gross, cob);
  const renPct = c.renPct != null && c.renPct !== "" ? +c.renPct : +sc.renPct || 0;
  const renShare = pctOf(ourSide, renPct);
  const ovOn = c.ovOn != null ? !!c.ovOn : !!sc.overrideOn;
  const ovPct = c.ovPct != null && c.ovPct !== "" ? +c.ovPct : +sc.overridePct || 0;
  const ovBy = c.ovBy || sc.overrideFundedBy || "agency";
  const override = ovOn ? pctOf(ourSide, ovPct) : 0;
  const renNet = renShare - (ovOn && ovBy === "ren" ? override : 0);
  return { gross: gross, cobroke: gross - ourSide, ourSide: ourSide, agency: ourSide - renShare - (ovOn && ovBy === "agency" ? override : 0), renShare: renShare, override: override, renNet: renNet };
}
/* tranche share of a figure */
const trShare = (t, total) => (t.amount ? +t.amount : pctOf(total, +t.pct || 0));
function trancheRows(d, project, S) {
  const k = commCalc(d, project, S), ts = (d.comm && d.comm.tranches) || [];
  return ts.map(t => ({ t: t, gross: trShare(t, k.gross), renNet: t.amount ? Math.round(k.gross ? (+t.amount * k.renNet) / k.gross : 0) : pctOf(k.renNet, +t.pct || 0) }));
}
const AGE = n => (n >= 90 ? 3 : n >= 60 ? 2 : n >= 30 ? 1 : 0);
function commSummary(d, project, S, td) {
  const rows = trancheRows(d, project, S);
  const out = { pending: 0, received: 0, paid: 0, pendingNet: 0, receivedNet: 0, paidNet: 0, aging: 0, maxAge: 0, rows: rows };
  rows.forEach(r => {
    const st = r.t.status || "none";
    if (st === "claimed") {
      out.pending += r.gross; out.pendingNet += r.renNet;
      if (isDate(r.t.claimAt)) { const a = daysBetween(r.t.claimAt, td); out.maxAge = Math.max(out.maxAge, a); }
    } else if (st === "received") { out.received += r.gross; out.receivedNet += r.renNet; }
    else if (st === "paid") { out.received += r.gross; out.receivedNet += r.renNet; out.paid += r.gross; out.paidNet += r.renNet; }
  });
  out.aging = AGE(out.maxAge);
  return out;
}
/* on cancellation: what the REN has already been paid must come back */
function clawbackAmount(d, project, S) {
  if (!d.comm || !(d.comm.tranches || []).length) return 0;
  return trancheRows(d, project, S || {}).filter(r => r.t.status === "paid").reduce((n, r) => n + r.renNet, 0);
}
Object.assign(E, { commCalc, trancheRows, commSummary, clawbackAmount, AGE });

/* ---------------------------------------------------------------- matching */
function itemOf(x, kind, td) {
  if (kind === "project") {
    const r = projectRange(x);
    return { kind: "project", id: x.id, mode: "buy", area: (x.area || "") + " " + (x.state || ""), lo: r.lo, hi: r.hi, types: [x.ptype].filter(Boolean),
      rooms: Math.max.apply(null, [0].concat((x.units || []).map(u => +u.rooms || 0))), tenure: x.tenure || "", bumiOnly: false,
      ready: isDate(x.vpDate) ? x.vpDate <= td : false, vp: x.vpDate || "" };
  }
  const price = x.type === "rent" ? +x.rent || 0 : +x.price || 0;
  return { kind: "listing", id: x.id, mode: x.type === "rent" ? "rent" : "buy", area: (x.area || "") + " " + (x.building || ""), lo: price, hi: price, types: [x.ptype].filter(Boolean),
    rooms: +x.rooms || 0, tenure: x.tenure || "", bumiOnly: !!x.bumiLot, ready: true, vp: "" };
}
function matchScore(req, it, td, S) {
  if ((req.mode || "buy") !== it.mode) return null;
  if (it.bumiOnly && req.bumi === "no") return null;
  const slack = 1 + ((S && +S.budgetSlack) || 0) / 100, max = +req.max || 0, min = +req.min || 0;
  let s = 0;
  if (max) {
    if (it.lo && it.lo > max * slack) return null;
    s += it.lo && it.lo > max ? 15 : 30;
    if (it.hi && min && it.hi < min) s -= 15;
  } else s += 30;
  const areas = (req.areas || []).map(a => String(a).toLowerCase().trim()).filter(Boolean);
  if (!areas.length || areas.some(a => it.area.toLowerCase().indexOf(a) >= 0)) s += 20;
  if (!(req.types || []).length || (req.types || []).some(x => it.types.indexOf(x) >= 0)) s += 15;
  if (!+req.rooms || it.rooms >= +req.rooms) s += 10;
  const when = req.when || "any";
  if (when === "any" || (when === "ready" && it.ready) || (when === "1y" && (it.ready || (it.vp && it.vp <= addDays(td, 365))))) s += 10;
  if (!req.purpose || it.mode === "rent" || req.purpose === "investment" || req.purpose === "own") s += 10;
  if (!req.tenure || req.tenure === "any" || String(it.tenure).indexOf(req.tenure) === 0) s += 5;
  return Math.max(0, Math.min(100, s));
}
function matchesFor(req, projects, listings, td, S) {
  const min = (S && +S.matchMin) || 60, out = [];
  (projects || []).filter(p => p.status !== "archived" && p.status !== "soldout").forEach(p => { const sc = matchScore(req, itemOf(p, "project", td), td, S); if (sc != null && sc >= min) out.push({ kind: "project", id: p.id, score: sc }); });
  (listings || []).filter(l => l.status === "live").forEach(l => { const sc = matchScore(req, itemOf(l, "listing", td), td, S); if (sc != null && sc >= min) out.push({ kind: "listing", id: l.id, score: sc }); });
  return out.sort((a, b) => b.score - a.score);
}
Object.assign(E, { itemOf, matchScore, matchesFor });

/* ---------------------------------------------------------------- compliance & privacy */
const SENSITIVE = [
  { k: "ic", re: /\b\d{6}[- ]?\d{2}[- ]?\d{4}\b/ },
  { k: "passport", re: /\b[A-Z]{1,2}\d{7,8}\b/ },
  { k: "account", re: /(account|acct|acc|a\/c|akaun|户口|账号|帳號)\s*(no\.?|number|nombor|号码)?\s*[:#]?\s*\d[\d\s-]{6,}/i }
];
const sensitiveIn = s => SENSITIVE.filter(x => x.re.test(String(s || ""))).map(x => x.k);
const CHECKS = [
  { k: "guarantee", re: /guarantee[ds]?|assured\s+(return|rental|profit)|confirm(ed)?\s+(untung|profit|can\s+rent)|sure\s+(profit|untung|can\s+rent)|保证|包赚|稳赚|包租|保租|dijamin|jamin(an)?\s+(untung|sewa|pulangan)|pasti\s+untung/i },
  { k: "gain", re: /(capital\s+(gain|appreciation)|value\s+will\s+(go\s+up|rise|double)|price\s+will\s+(go\s+up|rise|double)|sure\s+naik|confirm\s+naik|肯定涨|一定涨|必涨|harga\s+(pasti|confirm)\s+naik)/i },
  { k: "idreq", re: /(send|give|share|provide|hantar|bagi|beri|kongsi|发|给我|提供)\s*(me\s*|saya\s*)?(your\s*|anda\s*|你的)?\s*(\bIC\b|NRIC|MyKad|passport|pasport|护照|身份证|bank\s*account|akaun\s*bank|银行户口|户口号)/i }
];
/* ctx: { project, td, S } — warns when a price or rebate is mentioned but the price list or campaign is out of date */
function checkMsg(s, ctx) {
  const out = CHECKS.filter(c => c.re.test(String(s || ""))).map(c => c.k);
  if (ctx && ctx.project && /RM\s?\d|rebate|discount|cashback|回扣|折扣|diskaun|rebat/i.test(String(s || ""))) {
    if (priceStale(ctx.project, ctx.td, ctx.S && ctx.S.priceStaleDays)) out.push("stale");
    if ((ctx.project.campaigns || []).length && !campaignsLive(ctx.project, ctx.td).length && /rebate|discount|cashback|回扣|折扣|diskaun|rebat|promo/i.test(s)) out.push("expired");
  }
  return out;
}
function dealFlags(d, ctx) {
  const f = [], c = ctx.contact, l = ctx.listing;
  if ((d.kind === "sub" || d.kind === "rent") && (d.side === "seller" || d.side === "both" || d.side === "landlord" || l) && !(l && l.auth && isDate(l.auth.to))) f.push("noauth");
  if (l && l.auth && isDate(l.auth.to) && l.auth.to < ctx.td && isOpen(d)) f.push("authexp");
  if ((d.deposits || []).some(x => x.paidTo === "other" || PAID_TO.indexOf(x.paidTo) < 0)) f.push("deposit");
  const kycStage = d.kind === "new" ? "booking" : d.kind === "sub" ? "otp" : "loo";
  if (!d.cancel && reached(d, kycStage) && !(c && c.kyc && c.kyc.done)) f.push("kyc");
  if (tagLive(d) && d.tag.exp <= addDays(ctx.td, 7)) f.push(d.tag.exp < ctx.td ? "tagged_out" : "tagsoon");
  return f;
}
Object.assign(E, { sensitiveIn, checkMsg, dealFlags });

/* ---------------------------------------------------------------- festivals (ticked per contact; never guessed) */
const FESTS = [
  { k: "cny", e: "🧧", d: ["2027-02-06", "2028-01-26", "2029-02-13", "2030-02-03", "2031-01-23"] },
  { k: "raya", e: "🌙", d: ["2027-03-10", "2028-02-27", "2029-02-15", "2030-02-05", "2031-01-25"] },
  { k: "deepa", e: "🪔", d: ["2026-11-08", "2027-10-28", "2028-10-17", "2029-11-05", "2030-10-26"] },
  { k: "xmas", e: "🎄", md: "12-25" }
];
function festDates(f, td) { if (f.md) { const y = +td.slice(0, 4); return [y - 1, y, y + 1].map(v => v + "-" + f.md); } return f.d || []; }
function festActive(td) {
  const out = [];
  FESTS.forEach(f => festDates(f, td).forEach(d => { if (td >= addDays(d, -3) && td <= addDays(d, 5)) out.push({ k: f.k, d: d }); }));
  return out;
}
const festId = (cid, k, d) => cid + "|fest_" + k + "_" + d.slice(0, 4);
Object.assign(E, { FESTS, festDates, festActive, festId });

/* ---------------------------------------------------------------- follow-up engine
   Every task kind: six = which "i" (0 = prospecting), tpl = WhatsApp template (null = internal to-do),
   pri (0 = time-critical), crit = always shown, never capped away; block = paused by the slow-down rule;
   trans = transactional, still sent to opted-out contacts; stale = days after which it is not worth sending. */
const K = {
  lead_d1: { six: 0, tpl: "lead_d1", pri: 2, block: 1 }, lead_d3: { six: 0, tpl: "lead_d3", pri: 2, block: 1 }, lead_d7: { six: 0, tpl: "lead_d7", pri: 2, block: 1 },
  lead_d14: { six: 0, tpl: "lead_d14", pri: 3, block: 1 }, lead_m: { six: 0, tpl: "lead_m", pri: 3, block: 1 }, nurture: { six: 0, tpl: "nurture", pri: 4, block: 1 },
  nudge: { six: 0, tpl: "nudge", pri: 2, block: 1 }, think: { six: 0, tpl: "think", pri: 2, block: 1 },
  appt_confirm: { six: 0, tpl: "appt_confirm", pri: 0, crit: 1, trans: 1 }, visit_d1: { six: 0, tpl: "visit_d1", pri: 1, block: 1 },
  perm: { six: 0, tpl: "perm", pri: 2 }, fu: { six: 6, tpl: "fu", pri: 1 },
  next: { six: 0, tpl: null, pri: 1 },
  tag_exp: { six: 5, tpl: null, pri: 0, crit: 1 },
  ntf: { six: 1, tpl: "ntf", pri: 1, trans: 1, stale: 7 },
  chk: { six: 2, tpl: "chk", pri: 2, trans: 1, stale: 21 },
  thx: { six: 3, tpl: "thx", pri: 2, stale: 14 }, review: { six: 3, tpl: "review", pri: 3, block: 1, stale: 30 },
  bday: { six: 4, tpl: "bday", pri: 3, block: 1, stale: 7 }, anniv: { six: 4, tpl: "anniv", pri: 3, block: 1, stale: 14 },
  camp_end: { six: 5, tpl: "camp_end", pri: 1, block: 1, stale: 1 },
  vp_soon: { six: 5, tpl: "vp_offer", pri: 2 }, ten_exp: { six: 5, tpl: "ten_renew", pri: 1, trans: 1 },
  auth_exp: { six: 5, tpl: "auth_renew", pri: 1, trans: 1 }, lock_end: { six: 5, tpl: "lock_end", pri: 2, block: 1 },
  rpgt: { six: 5, tpl: null, pri: 3 }, value_upd: { six: 5, tpl: "value_upd", pri: 3, block: 1, stale: 21 },
  claim_due: { six: 5, tpl: null, pri: 1 }, comm_chase: { six: 5, tpl: null, pri: 1 },
  ref_ask: { six: 6, tpl: "ref_ask", pri: 2, block: 1, stale: 30 }, ref_thx: { six: 6, tpl: "ref_thx", pri: 2, stale: 14 },
  xsell: { six: 6, tpl: null, pri: 3 }
};
const LOOKBACK = 45;
const contactOf = (DB, id) => (DB.contacts || []).find(c => c.id === id) || null;
const projectOf = (DB, id) => (DB.projects || []).find(p => p.id === id) || null;
const listingOf = (DB, id) => (DB.listings || []).find(l => l.id === id) || null;
const dealsOf = (DB, cid) => (DB.deals || []).filter(d => d.contactId === cid || d.contact2 === cid);
Object.assign(E, { K, LOOKBACK, contactOf, projectOf, listingOf, dealsOf });

/* a contact is still "a lead" while no deal of theirs has passed qualification */
function leadPhase(DB, c) {
  if (c.temp === "dormant") return false;
  const ds = dealsOf(DB, c.id).filter(d => !d.cancel);
  if (!ds.length) return (c.roles || []).some(r => r === "buyer" || r === "tenant" || r === "investor") || !(c.roles || []).length;
  return ds.every(d => ["lead", "qualified"].indexOf(d.stage) >= 0) && !ds.some(d => (d.appts || []).some(a => !a.done));
}
function tasksForContact(DB, c, td, S, ix) {
  const out = [], add = (key, kind, due, x) => { if (isDate(due)) out.push({ id: c.id + "|" + key, rid: c.id, cid: c.id, key: key, kind: kind, due: due, x: x || null }); };
  if (c.closed) return out;
  const paused = isDate(c.pauseUntil) && td < c.pauseUntil;
  const a = String(c.leadAt || c.createdAt || "").slice(0, 10);
  if (!c.optout && !paused && isDate(a)) {
    if (leadPhase(DB, c)) {
      add("lead_d1", "lead_d1", addDays(a, 1)); add("lead_d3", "lead_d3", addDays(a, 3)); add("lead_d7", "lead_d7", addDays(a, 7)); add("lead_d14", "lead_d14", addDays(a, 14));
      const lx = ix[c.id] || {}, quiet = !lx.pos && (lx.sent || 0) >= 4;
      for (let m = 1; m <= 6; m++) if (!quiet || m % 2 === 0) add("lead_m" + m, "lead_m", addMonths(a, m));
    }
    if (c.temp === "dormant" && c.consent && c.consent.yes) {
      const base = isDate(c.dormantAt) ? c.dormantAt : a, n = Math.max(1, monthsElapsed(base, td));
      add("nurture_" + n, "nurture", addMonths(base, n)); add("nurture_" + (n + 1), "nurture", addMonths(base, n + 1));
    }
  }
  if (!c.optout && !paused && c.bday && /^\d{2}-\d{2}$/.test(c.bday)) {
    const y0 = +td.slice(0, 4);
    [y0 - 1, y0, y0 + 1].forEach(y => { let md = c.bday; if (md === "02-29" && new Date(y, 1, 29).getMonth() !== 1) md = "02-28"; add("bday_" + y, "bday", y + "-" + md); });
  }
  const st = c.status;
  if (!c.optout && !paused && st && (st.k === "noreply" || st.k === "thinking")) { const d0 = String(st.at || "").slice(0, 10); if (isDate(d0)) add((st.k === "noreply" ? "nudge_" : "think_") + d0, st.k === "noreply" ? "nudge" : "think", addDays(d0, 3)); }
  if (!c.optout) {
    (c.fu || []).forEach(x => add("fu_" + x.id, "fu", x.at, { fu: x.id }));
    (c.thx || []).forEach(x => add("refthx_" + x.id, "ref_thx", addDays(x.at, 1)));
  }
  /* campaign ending: hot / warm leads interested in that project */
  if (!c.optout && !paused && (c.temp === "hot" || c.temp === "warm") && c.consent && c.consent.yes) {
    const ints = new Set((c.interest || []).concat(dealsOf(DB, c.id).filter(d => d.kind === "new" && !d.cancel && !reached(d, "booking")).map(d => d.projectId)));
    ints.forEach(pid => {
      const p = projectOf(DB, pid);
      if (!p) return;
      campaignsLive(p, td).forEach(cp => (S.campaignAlert || []).forEach(o => add("camp_" + pid + "_" + cp.id + "_" + o, "camp_end", addDays(cp.to, -o), { pid: pid, camp: cp.id, line: "camp" + pid + cp.id })));
    });
  }
  return out;
}
function tasksForDeal(DB, d, td, S) {
  const out = [], c = contactOf(DB, d.contactId), p = projectOf(DB, d.projectId);
  if (!c) return out;
  const add = (key, kind, due, x) => { if (isDate(due)) out.push({ id: d.id + "|" + key, rid: d.id, cid: c.id, did: d.id, key: key, kind: kind, due: due, x: Object.assign({ did: d.id }, x || {}) }); };
  /* the deal's own next action (internal) */
  if (!d.cancel && d.next && isDate(d.next.due)) add("next_" + d.stage + "_" + d.next.due, "next", d.next.due, { k: d.next.k, txt: d.next.txt || "" });
  /* appointments: confirm the day before; follow up the day after a visit */
  (d.appts || []).forEach(ap => {
    const day = String(ap.at).slice(0, 10);
    if (!isDate(day)) return;
    if (!ap.done && day >= td && !d.cancel) { const due = addDays(day, -1); add("apc_" + ap.id, "appt_confirm", due < td ? td : due, { ap: ap.id }); }
    if (ap.done && ap.result === "follow" && !d.cancel) add("vis_" + ap.id, "visit_d1", addDays(day, 1), { ap: ap.id });
  });
  if (d.cancel) return out;
  /* tagging expiry: critical */
  if (tagLive(d)) (S.tagAlert || [7, 3, 1, 0]).forEach(o => add("tag_" + d.tag.exp + "_" + o, "tag_exp", addDays(d.tag.exp, -o), { exp: d.tag.exp, line: "tag" }));
  /* I-Notify milestones */
  const NTF = { new: ["booking", "loan", "lo", "spa", "vp"], sub: ["otp", "accepted", "spa", "lo", "vp"], rent: ["loo", "ta", "handover"] }[d.kind] || [];
  NTF.forEach(stg => { const at = stageAt(d, stg); if (isDate(at)) add("ntf_" + stg, "ntf", at, { stage: stg }); });
  /* I-Check: 3 days, 1 month, 3 months after SPA, VP, move-in */
  const CHK = d.kind === "rent" ? ["handover"] : ["spa", "vp"];
  CHK.forEach(stg => { const at = stageAt(d, stg); if (!isDate(at)) return; [["3d", addDays(at, 3)], ["1m", addMonths(at, 1)], ["3m", addMonths(at, 3)]].forEach(q => add("chk_" + stg + "_" + q[0], "chk", q[1], { stage: stg, when: q[0] })); });
  /* I-Appreciate + I-Introduce after closing */
  const closeAt = stageAt(d, closeStage(d));
  if (isDate(closeAt)) {
    add("thx", "thx", addDays(closeAt, 1));
    add("review", "review", addDays(closeAt, 14));
    add("ref_ask", "ref_ask", addDays(closeAt, 30));
    if (d.kind !== "rent") {
      for (let y = 1; y <= 10; y++) { add("anniv_" + y, "anniv", addYears(closeAt, y), { years: y }); add("val_" + y, "value_upd", addDays(addYears(closeAt, y), 7), { years: y }); }
      (S.rpgtYears || []).forEach(y => { if (+y > 0) add("rpgt_" + y, "rpgt", addYears(closeAt, +y), { years: +y }); });
    }
  }
  /* investor: VP approaching */
  const vp = d.vpExp || (p && p.vpDate) || "";
  if (d.kind === "new" && d.purpose === "investment" && isDate(vp) && reached(d, "booking") && !reached(d, "vp")) (S.vpAlert || []).forEach(o => add("vp_" + o, "vp_soon", addDays(vp, -o), { vp: vp, line: "vp" }));
  /* tenancy expiry */
  if (d.kind === "rent" && d.tenancy && isDate(d.tenancy.to) && d.stage !== "ended") (S.tenancyAlert || []).forEach(o => add("ten_" + d.tenancy.to + "_" + o, "ten_exp", addDays(d.tenancy.to, -o), { to: d.tenancy.to, line: "ten" }));
  /* loan lock-in end */
  if (d.lockin && +d.lockin.years > 0) { const base = d.lockin.from || stageAt(d, "lo") || closeAt; if (isDate(base)) (S.lockinAlert || [60]).forEach(o => add("lock_" + o, "lock_end", addDays(addYears(base, +d.lockin.years), -o), { end: addYears(base, +d.lockin.years) })); }
  /* commission: submit the claim, then chase it at 30 / 60 / 90 days */
  const trs = (d.comm && d.comm.tranches) || [];
  if (d.kind !== "rent" && isDate(closeAt) && trs.length && trs.every(t => !t.status || t.status === "none")) add("claim_due", "claim_due", addDays(closeAt, 3));
  trs.forEach(t => { if (t.status === "claimed" && isDate(t.claimAt)) [30, 60, 90].forEach(n => add("chase_" + t.id + "_" + n, "comm_chase", addDays(t.claimAt, n), { tr: t.id, age: n, line: "chase" + t.id })); });
  return out;
}
function tasksForListing(DB, l, td, S) {
  const out = [];
  if (!l.auth || !isDate(l.auth.to) || l.status === "closed" || l.status === "withdrawn") return out;
  const c = contactOf(DB, l.ownerId);
  if (!c) return out;
  (S.authAlert || []).forEach(o => { const due = addDays(l.auth.to, -o); out.push({ id: l.id + "|auth_" + l.auth.to + "_" + o, rid: l.id, cid: c.id, lid: l.id, key: "auth_" + o, kind: "auth_exp", due: due, x: { lid: l.id, to: l.auth.to, line: "auth" } }); });
  return out;
}
Object.assign(E, { leadPhase, tasksForContact, tasksForDeal, tasksForListing });

/* ---------------------------------------------------------------- message history + slow-down rule (WST v1.7, unchanged) */
const SIL_MAX = 3, SIL_STOP = 30, SIL_WAIT = 14, SIL_GAP = 60;
const REPLY_T = { appt: 1, apptres: 1, stage: 1, reply: 1, booked: 1 };
function logIndex(log) {
  const ix = {};
  (log || []).forEach(x => {
    const o = ix[x.c] || (ix[x.c] = { sent: 0, pos: false, streak: 0, third: "", perm: "", last: "", touch: "" });
    const d = String(x.at || "").slice(0, 10);
    if (x.t === "sent" || x.t === "call") o.touch = x.at;
    if (x.t === "sent") {
      o.sent++;
      if (o.last && isDate(d) && daysBetween(o.last, d) > SIL_GAP) { o.streak = 0; o.third = ""; }
      o.streak++;
      if (o.streak === SIL_MAX && !o.third) o.third = d;
      if (x.k === "perm") o.perm = d;
      o.last = d;
    } else if (x.t === "out" && x.k !== "noreply" && x.k !== "no") o.pos = true;
    if ((x.t === "out" && x.k !== "noreply") || REPLY_T[x.t]) { o.streak = 0; o.third = ""; o.perm = ""; }
  });
  return ix;
}
function silence(ixc, td) {
  const x = ixc;
  if (!x || !x.streak) return { s: "ok", n: 0 };
  if (x.perm) { const cool = addDays(x.perm, SIL_WAIT); return { s: td >= cool ? "cool" : "wait", n: x.streak, d: cool }; }
  if (x.third) {
    const until = addDays(x.third, SIL_STOP);
    if (td < until) return { s: "stop", n: x.streak, d: until, third: x.third };
    if (td > addDays(until, LOOKBACK)) return { s: "cool", n: x.streak, d: until };
    return { s: "perm", n: x.streak, d: until, third: x.third };
  }
  return { s: "ok", n: x.streak };
}
Object.assign(E, { logIndex, silence, SIL_MAX });

/* a later step in the same line makes the earlier unsent one pointless */
const lineOf = k => (k.x && k.x.line) ? k.x.line + "|" + k.rid : /^lead_/.test(k.kind) ? "l|" + k.rid : k.kind === "nurture" ? "n|" + k.rid : "";
function supersede(list, td) {
  const latest = {};
  list.forEach(k => { const ln = lineOf(k); if (!ln || k.due > td) return; if (!latest[ln] || k.due > latest[ln]) latest[ln] = k.due; });
  return list.filter(k => { const ln = lineOf(k); return !(ln && k.due <= td && k.due < latest[ln]); });
}
/* all open tasks for one user's data */
function openTasks(DB, td, S) {
  S = S || {};
  const ix = logIndex(DB.log), lo = addDays(td, -LOOKBACK), res = [];
  const add = (t, c) => {
    if (DB.done && DB.done[t.id]) return;
    t.eff = (DB.snooze && DB.snooze[t.id]) || t.due;
    if (t.eff < lo) return;
    const k = K[t.kind] || {};
    if (k.stale != null && t.eff < addDays(td, -k.stale)) return;
    t.c = c; res.push(t);
  };
  (DB.contacts || []).forEach(c => {
    let list = tasksForContact(DB, c, td, S, ix);
    dealsOf(DB, c.id).filter(d => d.contactId === c.id).forEach(d => { list = list.concat(tasksForDeal(DB, d, td, S)); });
    (DB.listings || []).filter(l => l.ownerId === c.id).forEach(l => { list = list.concat(tasksForListing(DB, l, td, S)); });
    /* opted-out: only transactional messages and internal to-dos remain */
    if (c.optout) list = list.filter(t => { const k = K[t.kind] || {}; return !k.tpl || k.trans; });
    const sl = silence(ix[c.id], td);
    if (sl.s !== "ok") {
      list = list.filter(t => !(K[t.kind] || {}).block);
      if (sl.s === "perm" && !c.optout) list.push({ id: c.id + "|perm_" + sl.third, rid: c.id, cid: c.id, key: "perm_" + sl.third, kind: "perm", due: sl.d, x: null });
    }
    supersede(list, td).forEach(t => add(t, c));
  });
  return res.sort((a, b) => (a.eff < b.eff ? -1 : a.eff > b.eff ? 1 : (K[a.kind].pri - K[b.kind].pri) || String(a.c.name).localeCompare(String(b.c.name))));
}
function buckets(tasks, td) {
  const wk = addDays(td, 7);
  return { over: tasks.filter(x => x.eff < td), today: tasks.filter(x => x.eff === td), soon: tasks.filter(x => x.eff > td && x.eff <= wk) };
}
/* today's list: critical tasks always; the rest one client message per contact per day, capped */
function dueToday(tasks, td, cap) {
  const b = buckets(tasks, td), due = b.over.concat(b.today).sort((x, y) => (K[x.kind].pri - K[y.kind].pri) || (x.eff < y.eff ? -1 : x.eff > y.eff ? 1 : 0));
  const crit = due.filter(k => K[k.kind].crit), rest = due.filter(k => !K[k.kind].crit);
  const seen = {}, first = [], later = [];
  rest.forEach(k => { const msg = !!K[k.kind].tpl; if (!msg || !seen[k.cid]) { first.push(k); if (msg) seen[k.cid] = true; } else later.push(k); });
  const shown = cap ? first.slice(0, cap) : first;
  return { crit: crit, shown: shown, rest: first.slice(shown.length).concat(later), soon: b.soon };
}
/* speed-to-lead: new contacts not yet contacted */
function speedAlerts(DB, nowStamp, mins) {
  const ix = logIndex(DB.log), out = [];
  (DB.contacts || []).forEach(c => {
    if (c.demo && !c.speedDemo) return;
    const at = c.leadAt || c.createdAt;
    if (!at || String(at).length < 16 || (ix[c.id] && ix[c.id].touch)) return;
    const m = Math.round((Date.parse(nowStamp + "Z") - Date.parse(String(at) + "Z")) / 60000);
    if (m >= 0 && m <= 3 * 24 * 60) out.push({ c: c, mins: m, late: m > (mins || 15) });
  });
  return out.sort((a, b) => b.mins - a.mins);
}
Object.assign(E, { supersede, openTasks, buckets, dueToday, speedAlerts });

/* ---------------------------------------------------------------- cross-sell & portfolio */
function portfolio(DB, cid) {
  return (DB.deals || []).filter(d => d.contactId === cid && !d.cancel && d.kind !== "rent" && reached(d, "spa"));
}
function crossSell(DB, td, S) {
  const out = [];
  const recentProjects = (DB.projects || []).filter(p => p.status !== "archived" && String(p.createdAt || "").slice(0, 10) >= addDays(td, -60));
  (DB.contacts || []).forEach(c => {
    if (c.optout || c.closed) return;
    const ds = (DB.deals || []).filter(d => d.contactId === c.id && !d.cancel);
    ds.forEach(d => {
      const p = projectOf(DB, d.projectId), vp = d.vpExp || (p && p.vpDate);
      if (d.kind === "new" && d.purpose === "investment" && isDate(vp) && reached(d, "spa") && !reached(d, "vp") && vp <= addDays(td, 120)) out.push({ k: "vp_rent", c: c, d: d });
      if (d.kind === "rent" && d.side !== "landlord" && d.tenancy && isDate(d.tenancy.from) && monthsElapsed(d.tenancy.from, td) >= (+S.tenantXsellMonths || 12) && d.stage === "tenancy") out.push({ k: "tenant_buy", c: c, d: d });
    });
    if (portfolio(DB, c.id).length) {
      const reqs = (DB.reqs || []).filter(r => r.contactId === c.id && (r.mode || "buy") === "buy");
      const owned = new Set(ds.map(d => d.projectId));
      recentProjects.filter(p => !owned.has(p.id)).forEach(p => { if (reqs.some(r => (matchScore(r, itemOf(p, "project", td), td, S) || 0) >= (+S.matchMin || 60))) out.push({ k: "second_unit", c: c, p: p }); });
    }
    if ((DB.listings || []).some(l => l.ownerId === c.id && l.type !== "rent" && l.status !== "withdrawn")) out.push({ k: "upgrade", c: c });
  });
  return out;
}
Object.assign(E, { portfolio, crossSell });

/* ---------------------------------------------------------------- record hygiene */
const COLLS = ["contacts", "projects", "listings", "reqs", "deals", "partners", "events"];
function blank() {
  return { v: 1, gate: false, ui: "en", profile: { id: "", name: "", renNo: "", phone: "", role: "ren", teamName: "", leaderName: "", leaderPhone: "", joinedAt: "" },
    settings: {}, contacts: [], projects: [], listings: [], reqs: [], deals: [], partners: [], events: [],
    log: [], done: {}, snooze: {}, del: {}, rm: {}, metaAt: "", lastBackup: null, chg: 0,
    sync: { on: false, email: "", last: "", pend: 0 }, team: { url: "", secret: "", last: "", status: "" }, board: null };
}
/* strips anything that looks like an IC, passport or account number from free text */
function scrub(s) {
  let t = String(s == null ? "" : s);
  SENSITIVE.forEach(x => { t = t.replace(new RegExp(x.re.source, x.re.flags.indexOf("g") >= 0 ? x.re.flags : x.re.flags + "g"), "[removed]"); });
  return t;
}
function cleanContact(c) {
  c.name = String(c.name || "").trim().slice(0, 80);
  c.phone = normPhone(c.phone);
  c.roles = (Array.isArray(c.roles) ? c.roles : []).filter(r => ROLES.indexOf(r) >= 0);
  c.lang = LANGS.indexOf(c.lang) >= 0 ? c.lang : "en";
  if (TEMPS.indexOf(c.temp) < 0) c.temp = "warm";
  c.notes = scrub(c.notes).slice(0, 1000);
  ["ic", "nric", "passport", "passportNo", "bankAcc", "account"].forEach(k => { delete c[k]; });
  if (c.kyc) c.kyc = { done: !!c.kyc.done, at: isDate(c.kyc.at) ? c.kyc.at : "", by: String(c.kyc.by || "").slice(0, 40), funds: !!c.kyc.funds, pep: ["yes", "no", "unknown"].indexOf(c.kyc.pep) >= 0 ? c.kyc.pep : "unknown" };
  if (c.workPass) c.workPass = { valid: !!c.workPass.valid, to: isDate(c.workPass.to) ? c.workPass.to : "" };
  c.fest = (Array.isArray(c.fest) ? c.fest : []).filter(k => FESTS.some(f => f.k === k));
  return c;
}
Object.assign(E, { COLLS, blank, scrub, cleanContact });

/* ---------------------------------------------------------------- merge two copies (this device + Google Drive), WST rules generalised */
const maxS = (a, b) => ((a || "") > (b || "") ? a : b);
const clone = o => JSON.parse(JSON.stringify(o));
function mergeData(loc, rem, td) {
  const out = { n: 0 }, old = addDays(td || today(), -180);
  const del = Object.assign({}, loc.del || {});
  Object.keys(rem.del || {}).forEach(k => { del[k] = maxS(del[k], String(rem.del[k])); });
  const alive = {};
  COLLS.forEach(col => {
    const byId = {}, order = [];
    (loc[col] || []).forEach(r => { byId[r.id] = r; order.push(r.id); });
    (rem[col] || []).forEach(r => {
      if (!r || !r.id) return;
      const cur = byId[r.id];
      if (!cur) { byId[r.id] = clone(r); order.push(r.id); out.n++; }
      else if ((r.updatedAt || "") > (cur.updatedAt || "")) { byId[r.id] = clone(r); out.n++; }
    });
    out[col] = order.map(id => byId[id]).filter(r => !(del[r.id] && del[r.id] >= (r.updatedAt || "")));
    out[col].forEach(r => { alive[r.id] = 1; });
    if ((loc[col] || []).some(r => !alive[r.id])) out.n++;
  });
  out.del = {};
  Object.keys(del).forEach(k => { if (String(del[k]).slice(0, 10) >= old && !alive[k]) out.del[k] = del[k]; });
  const key = e => e.c + "|" + e.t + "|" + e.k + "|" + e.at + "|" + (e.x || ""), seen = {}, log = [];
  (loc.log || []).forEach(e => { seen[key(e)] = 1; log.push(e); });
  (rem.log || []).forEach(e => { if (!e || !e.c || !e.at || seen[key(e)]) return; seen[key(e)] = 1; out.n++; log.push({ c: String(e.c), t: String(e.t || ""), k: String(e.k || ""), x: String(e.x || "").slice(0, 500), at: String(e.at) }); });
  log.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  if (log.length > 8000) log.splice(0, log.length - 8000);
  out.log = log;
  const rm = Object.assign({}, loc.rm || {});
  Object.keys(rem.rm || {}).forEach(k => { rm[k] = maxS(rm[k], String(rem.rm[k])); });
  const done = Object.assign({}, loc.done || {});
  Object.keys(rem.done || {}).forEach(k => { const r = rem.done[k]; if (!r || typeof r !== "object") return; if (!done[k] || String(r.at || "") > String(done[k].at || "")) { if (!done[k]) out.n++; done[k] = { s: String(r.s || "done"), at: String(r.at || "") }; } });
  out.done = {}; out.rm = {};
  Object.keys(done).forEach(k => { if (alive[k.split("|")[0]] && !(rm[k] && rm[k] > String(done[k].at || ""))) out.done[k] = done[k]; });
  Object.keys(rm).forEach(k => { if (String(rm[k]).slice(0, 10) >= old && alive[k.split("|")[0]]) out.rm[k] = rm[k]; });
  const snz = Object.assign({}, loc.snooze || {});
  Object.keys(rem.snooze || {}).forEach(k => { if (isDate(rem.snooze[k])) snz[k] = maxS(snz[k], rem.snooze[k]); });
  out.snooze = {};
  Object.keys(snz).forEach(k => { if (alive[k.split("|")[0]] && !out.done[k]) out.snooze[k] = snz[k]; });
  const remNewer = (rem.metaAt || "") > (loc.metaAt || "") || (!(loc.profile && loc.profile.name) && rem.profile && rem.profile.name);
  out.profile = Object.assign({}, remNewer && rem.profile ? rem.profile : loc.profile);
  out.settings = Object.assign({}, remNewer && rem.settings ? rem.settings : loc.settings);
  out.metaAt = maxS(loc.metaAt, rem.metaAt) || "";
  return out;
}
Object.assign(E, { mergeData });

/* ---------------------------------------------------------------- team link: what one REN shares with the leader's Sheet */
function memberPayload(DB, td, S, opts) {
  opts = opts || {};
  const P = DB.profile, real = r => opts.includeDemo || !r.demo;
  const name = c => (c ? (S.shareFirstName ? String(c.name || "").split(/\s+/)[0] : initials(c.name)) : "?");
  const tasks = openTasks(DB, td, S).filter(t => opts.includeDemo || !t.c.demo);
  const deals = (DB.deals || []).filter(real).map(d => {
    const c = contactOf(DB, d.contactId), p = projectOf(DB, d.projectId), l = listingOf(DB, d.listingId), k = commCalc(d, p, S), cs = commSummary(d, p, S, td);
    const st = {};
    Object.keys(d.stages || {}).forEach(s => { st[s] = d.stages[s].at; });
    return { id: d.id, kind: d.kind, client: name(c), project: p ? p.name : l ? (l.building || l.area || "") : "", unit: d.unit || "", stage: d.stage, stages: st,
      next: d.next ? d.next.due : "", price: +d.price || +d.rent || 0, gross: k.gross, renNet: k.renNet, override: k.override,
      pending: cs.pending, received: cs.received, paid: cs.paid, maxAge: cs.maxAge, clawback: d.comm && d.comm.clawback ? d.comm.clawback.amount : 0,
      src: c ? c.src || "" : "", event: c ? c.eventId || "" : "", cancel: d.cancel ? d.cancel.reason : "", cancelAt: d.cancel ? d.cancel.at : "",
      tagExp: tagLive(d) ? d.tag.exp : "", flags: dealFlags(d, { contact: c, listing: l, td: td }), updatedAt: d.updatedAt || "" };
  });
  const appts = [];
  (DB.deals || []).filter(real).forEach(d => (d.appts || []).forEach(a => { if (String(a.at).slice(0, 10) >= addDays(td, -31)) { const c = contactOf(DB, d.contactId), p = projectOf(DB, d.projectId); appts.push({ at: a.at, kind: a.kind || "showflat", client: name(c), project: p ? p.name : "", done: !!a.done, result: a.result || "" }); } }));
  const leads = {};
  (DB.contacts || []).filter(real).forEach(c => { const s = c.src || "other"; leads[s] = (leads[s] || 0) + 1; });
  const events = (DB.events || []).filter(real).map(e => ({ id: e.id, name: e.name, date: e.date }));
  const eventLeads = {};
  (DB.contacts || []).filter(real).forEach(c => { if (c.eventId) eventLeads[c.eventId] = (eventLeads[c.eventId] || 0) + 1; });
  const bookings = deals.filter(d => d.kind === "new" && stageAt(d, "booking")).map(d => String(stageAt(d, "booking")).slice(0, 10)).filter(x => !P.joinedAt || x >= P.joinedAt).sort();   /* first booking since joining this team */
  return {
    v: 1, team: opts.team || "", member: { id: P.id, name: P.name, renNo: P.renNo, role: P.role, joinedAt: P.joinedAt || "", firstBooking: bookings[0] || "" },
    at: stamp(), deals: deals, appts: appts, leads: leads, events: events, eventLeads: eventLeads,
    overdue: tasks.filter(t => t.eff < td).length, overdueCrit: tasks.filter(t => t.eff < td && K[t.kind].crit).length,
    hashes: opts.hashes || []
  };
}
/* visibility: a REN sees only their own rows; a leader only their own team's */
function visibleRows(rows, viewer) {
  return (rows || []).filter(r => (viewer.role === "leader" ? r.team === viewer.team : r.member && r.member.id === viewer.id && r.team === viewer.team));
}
/* duplicate check against the team's phone hashes: first registration wins, never merged */
function dupOwner(hash, index, myId) {
  const hits = (index || []).filter(x => x.h === hash).sort((a, b) => (a.at < b.at ? -1 : 1));
  if (!hits.length) return null;
  const first = hits[0];
  return first.member === myId ? null : first;
}
/* leader board numbers from all members' payloads */
function board(payloads, from, to, S, td) {
  const inP = s => isDate(String(s || "").slice(0, 10)) && String(s).slice(0, 10) >= from && String(s).slice(0, 10) <= to;
  const month = String(to).slice(0, 7), targets = (S && S.targets) || {};
  const agents = payloads.map(p => {
    const ds = p.deals || [];
    const a = { id: p.member.id, name: p.member.name, role: p.member.role, joinedAt: p.member.joinedAt, firstBooking: p.member.firstBooking,
      daysIn: isDate(p.member.joinedAt) ? daysBetween(p.member.joinedAt, td) : null,
      bookings: ds.filter(d => d.kind === "new" && inP(d.stages.booking)).length,
      spa: ds.filter(d => (d.kind === "new" || d.kind === "sub") && inP(d.stages.spa)).length,
      ta: ds.filter(d => d.kind === "rent" && inP(d.stages.ta)).length,
      cancels: ds.filter(d => d.cancel && inP(d.cancelAt)).length,
      visits: (p.appts || []).filter(x => x.done && x.result !== "noshow" && inP(x.at)).length,
      pending: ds.reduce((n, d) => n + (d.pending || 0), 0), received: ds.reduce((n, d) => n + (d.received || 0), 0),
      clawback: ds.reduce((n, d) => n + (d.clawback || 0), 0),
      aged: ds.filter(d => d.pending && d.maxAge >= 30).length,
      overdue: p.overdue || 0,
      tagSoon: ds.filter(d => d.tagExp && d.tagExp >= td && d.tagExp <= addDays(td, 7)).length,   /* lapsed ones show as their own flag */
      flags: ds.reduce((o, d) => { (d.flags || []).forEach(f => { o[f] = (o[f] || 0) + 1; }); return o; }, {}),
      monthComm: ds.filter(d => !d.cancel && String(d.stages.spa || d.stages.ta || "").slice(0, 7) === month).reduce((n, d) => n + (d.gross || 0), 0),
      monthBookings: ds.filter(d => d.kind === "new" && String(d.stages.booking || "").slice(0, 7) === month).length,
      target: targets[p.member.id] || {}
    };
    return a;
  });
  const src = {};
  payloads.forEach(p => {
    Object.keys(p.leads || {}).forEach(s => { (src[s] = src[s] || { leads: 0, visits: 0, bookings: 0, spa: 0, comm: 0 }).leads += p.leads[s]; });
    (p.deals || []).forEach(d => {
      const s = d.src || "other", o = (src[s] = src[s] || { leads: 0, visits: 0, bookings: 0, spa: 0, comm: 0 });
      if (d.stages.visited || d.stages.viewing) o.visits++;
      if (d.stages.booking || d.stages.otp || d.stages.loo) o.bookings++;
      if (!d.cancel && (d.stages.spa || d.stages.ta)) { o.spa++; o.comm += d.gross || 0; }
    });
  });
  const tot = k => agents.reduce((n, a) => n + (a[k] || 0), 0);
  return { agents: agents, src: src, team: { bookings: tot("bookings"), spa: tot("spa"), ta: tot("ta"), cancels: tot("cancels"), visits: tot("visits"), pending: tot("pending"), received: tot("received"), clawback: tot("clawback"), overdue: tot("overdue"), monthComm: tot("monthComm"), monthBookings: tot("monthBookings") } };
}
/* WhatsApp fallback: the payload as one pasteable block */
const RPT = "CRMRPT1:";
function encodeReport(p) {
  const s = JSON.stringify(p);
  const b = typeof btoa === "function" ? btoa(unescape(encodeURIComponent(s))) : Buffer.from(s, "utf8").toString("base64");
  return RPT + b + ":END";
}
function decodeReports(txt) {
  const out = [], re = /CRMRPT1:([A-Za-z0-9+/=\s]+?):END/g;
  let m;
  while ((m = re.exec(String(txt || "")))) {
    try {
      const b = m[1].replace(/\s+/g, "");
      const s = typeof atob === "function" ? decodeURIComponent(escape(atob(b))) : Buffer.from(b, "base64").toString("utf8");
      const p = JSON.parse(s);
      if (p && p.member && p.member.id) out.push(p);
    } catch (e) { /* skip a damaged block */ }
  }
  const by = {};
  out.forEach(p => { if (!by[p.member.id] || p.at > by[p.member.id].at) by[p.member.id] = p; });
  return Object.keys(by).map(k => by[k]);
}
Object.assign(E, { memberPayload, visibleRows, dupOwner, board, encodeReport, decodeReports });

root.ENGINE = E;
if (typeof module !== "undefined" && module.exports) module.exports = E;
})(typeof window !== "undefined" ? window : globalThis);
