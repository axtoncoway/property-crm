/* =====================================================================
   [CRM NAME] — seed.js : CLEARLY FAKE demo / test data (Phase 4 spec)
   1 team leader + 4 RENs (Team TEST-A), 1 REN in another team (TEST-B, for leak tests),
   3 fake projects, 8 new-project deals across all stages (incl. 1 cancellation with clawback
   and 1 tagging-expiry case), 2 subsale, 3 rental, 2 investors with several units,
   1 co-broke deal, 1 duplicate-lead conflict. All dates are relative to "today".
   ===================================================================== */
(function (root) {
"use strict";
const E = root.ENGINE || (typeof require === "function" ? require("./engine.js") : null);

function seedTeam(td, S) {
  const D = n => E.addDays(td, n), M = n => E.addMonths(td, n), T = (n, hm) => D(n) + "T" + (hm || "10:00") + ":00";
  const RM = n => Math.round(n * 100);
  const mk = (id, name, renNo, role, team, joined) => {
    const db = E.blank();
    db.gate = true; db.demo = true;
    db.profile = { id: id, name: name, renNo: renNo, phone: "60110000" + id.slice(-3), role: role, teamName: team, leaderName: "Demo Leader Lim (TEST)", leaderPhone: "601100000100", joinedAt: joined };
    db.settings = {};
    return db;
  };
  const leader = mk("u100", "Demo Leader Lim (TEST)", "REN 00000 (TEST)", "leader", "TEST-A", M(-36));
  const A = mk("u101", "Demo REN Aisyah (TEST)", "REN 00001 (TEST)", "ren", "TEST-A", M(-14));
  const B = mk("u102", "Demo REN Bala (TEST)", "REN 00002 (TEST)", "ren", "TEST-A", M(-8));
  const C = mk("u103", "Demo REN Chong (TEST)", "REN 00003 (TEST)", "ren", "TEST-A", M(-3));
  const Dn = mk("u104", "Demo REN Daniel (TEST)", "REN 00004 (TEST)", "ren", "TEST-A", D(-20));
  const X = mk("u201", "Demo REN Other-Team (TEST)", "REN 00009 (TEST)", "ren", "TEST-B", M(-6));

  /* ---- 3 fake projects (leader's library, shared read-only) ---- */
  const projects = [
    { id: "p_alpha", team: true, developer: "Fictional Developer One Sdn Bhd (TEST)", name: "Alpha Residences (TEST)", area: "Cheras", state: "Kuala Lumpur", tenure: "leasehold 99", title: "strata", ptype: "condo",
      units: [{ name: "Type A", sqft: 850, rooms: 3, baths: 2, parks: 1, min: RM(480000), max: RM(520000) }, { name: "Type B", sqft: 1050, rooms: 3, baths: 2, parks: 2, min: RM(590000), max: RM(640000) }],
      priceList: { version: "v3 (TEST)", date: D(-10), link: "" }, bumi: "Demo text only — leader enters the real quota and discount", campaigns: [{ id: "c1", name: "Early-bird package (TEST)", desc: "Fake campaign for testing", from: D(-20), to: D(5) }],
      booking: "RM 2,000 (TEST)", showflat: { addr: "Fake Showflat, Jalan Contoh 1, Cheras", map: "", hours: "10:00–18:00 daily" }, picId: "", tagRules: "Register at showflat counter with client (TEST)", tagDays: 14,
      commRate: 3, commBasis: "net", commTerms: "50% on SPA, 50% on loan drawdown (TEST)", tranches: [{ label: "SPA signed", pct: 50 }, { label: "Loan drawdown", pct: 50 }], vpDate: M(30), status: "open", createdAt: T(-200) },
    { id: "p_beta", team: true, developer: "Fictional Developer Two Bhd (TEST)", name: "Beta Parkhomes (TEST)", area: "Semenyih", state: "Selangor", tenure: "freehold", title: "individual", ptype: "terrace",
      units: [{ name: "2-storey 22x75", sqft: 2100, rooms: 4, baths: 3, parks: 2, min: RM(680000), max: RM(760000) }],
      priceList: { version: "v1 (TEST)", date: D(-75), link: "" }, bumi: "", campaigns: [{ id: "c2", name: "Old rebate (TEST, expired)", desc: "", from: D(-120), to: D(-30) }],
      booking: "RM 5,000 (TEST)", showflat: { addr: "Fake Gallery, Semenyih", map: "", hours: "Sat–Sun 10:00–17:00" }, tagRules: "", tagDays: 30,
      commRate: 2.5, commBasis: "spa", commTerms: "100% after SPA (TEST)", tranches: [{ label: "After SPA", pct: 100 }], vpDate: M(4), status: "open", createdAt: T(-300) },
    { id: "p_gamma", team: true, developer: "Fictional Developer Three Bhd (TEST)", name: "Gamma Suites (TEST)", area: "Mont Kiara", state: "Kuala Lumpur", tenure: "freehold", title: "strata", ptype: "serviced",
      units: [{ name: "Studio", sqft: 550, rooms: 1, baths: 1, parks: 1, min: RM(450000), max: RM(480000) }, { name: "2-bed", sqft: 820, rooms: 2, baths: 2, parks: 1, min: RM(690000), max: RM(750000) }],
      priceList: { version: "v2 (TEST)", date: D(-5), link: "" }, bumi: "", campaigns: [],
      booking: "RM 3,000 (TEST)", showflat: { addr: "Fake Sales Gallery, Mont Kiara", map: "", hours: "10:00–19:00" }, tagRules: "", tagDays: 21,
      commRate: 3, commBasis: "spa", commTerms: "Paid in 2 tranches (TEST)", tranches: [{ label: "SPA", pct: 60 }, { label: "VP", pct: 40 }], vpDate: D(-10), status: "open", createdAt: T(-40) }
  ];
  [leader, A, B, C, Dn].forEach(db => { db.projects = JSON.parse(JSON.stringify(projects)).map(p => Object.assign(p, { demo: true, updatedAt: T(-1) })); });

  const contact = (db, o) => { const c = E.cleanContact(Object.assign({ id: "", roles: ["buyer"], lang: "en", temp: "warm", consent: { yes: true, at: D(-30), how: "verbal" }, fest: [], demo: true, createdAt: T(-30), updatedAt: T(-1) }, o)); db.contacts.push(c); return c; };
  const deal = (db, o) => { const d = Object.assign({ demo: true, stages: {}, appts: [], loans: [], deposits: [], comm: { tranches: [] }, createdAt: T(-30), updatedAt: T(-1) }, o); db.deals.push(d); return d; };
  const st = (o) => { const s = {}; Object.keys(o).forEach(k => { s[k] = { at: o[k], by: "" }; }); return s; };
  const tr = (p, extra) => (p.tranches || []).map((t, i) => Object.assign({ id: "t" + (i + 1), label: t.label, pct: t.pct, status: "none" }, (extra || [])[i] || {}));

  /* ---- REN A: lead, booking with tagging expiring, subsale co-broke (seller side), rental without auth letter, duplicate lead (first) ---- */
  const a1 = contact(A, { id: "ca1", name: "Test Buyer Farah", phone: "011-0000 1001", lang: "ms", temp: "hot", src: "propertyguru", createdAt: T(0, "09:05"), leadAt: T(0, "09:05"), interest: ["p_alpha"], speedDemo: true });
  deal(A, { id: "da1", kind: "new", contactId: a1.id, projectId: "p_alpha", stage: "lead", stages: st({ lead: D(0) }), next: { k: "na_new_lead", due: D(0) }, purpose: "own" });
  const a2 = contact(A, { id: "ca2", name: "Test Buyer Ong", phone: "011-0000 1002", lang: "zh", temp: "hot", src: "roadshow", fest: ["cny"], kyc: { done: true, at: D(-12), by: "Demo REN Aisyah", funds: true, pep: "no" } });
  deal(A, { id: "da2", kind: "new", contactId: a2.id, projectId: "p_alpha", unit: "A-12-03 (TEST)", price: RM(505000), netPrice: RM(480000), purpose: "own", stage: "booking",
    stages: st({ lead: D(-25), qualified: D(-22), appt: D(-20), visited: D(-18), booking: D(-12) }), tag: { at: D(-12), exp: D(2) }, next: { k: "na_new_booking", due: D(-5) },
    booking: { fee: RM(2000), paidTo: "developer", at: D(-12) }, comm: { tranches: tr(projects[0]) } });
  const a3 = contact(A, { id: "ca3", name: "Test Seller Kumar", phone: "011-0000 1003", roles: ["seller"], src: "referral", kyc: { done: true, at: D(-40), by: "Demo REN Aisyah", funds: true, pep: "no" } });
  A.listings.push({ id: "la3", demo: true, type: "sale", ownerId: a3.id, area: "Puchong", building: "Fake Court (TEST)", unit: "B-5-2", ptype: "condo", rooms: 3, tenure: "leasehold", price: RM(420000),
    auth: { kind: "exclusive", from: D(-60), to: D(10), link: "" }, portals: ["propertyguru", "iproperty"], status: "offer", viewings: [{ at: D(-20), who: "Co-broke agent (TEST)", fb: "liked" }], offers: [{ at: D(-6), amt: RM(405000), from: "Buyer via co-broke", st: "accepted" }], createdAt: T(-60), updatedAt: T(-1) });
  A.partners.push({ id: "pa1", demo: true, kind: "cobroke", name: "Outside Agent Test", firm: "Other Agency (TEST)", phone: "601100009999" });
  deal(A, { id: "da3", kind: "sub", side: "seller", contactId: a3.id, listingId: "la3", price: RM(405000), stage: "otp", stages: st({ lead: D(-60), qualified: D(-58), viewing: D(-20), otp: D(-6) }),
    next: { k: "na_sub_otp", due: D(1) }, cobroke: { agentId: "pa1", side: "buyer", pct: 50 },
    deposits: [{ type: "earnest", amount: RM(8100), paidTo: "lawyer", at: D(-6) }], comm: { rate: 2, tranches: [{ id: "t1", label: "On completion", pct: 100, status: "none" }] } });
  const a4 = contact(A, { id: "ca4", name: "Test Tenant Wong", phone: "011-0000 1004", roles: ["tenant"], lang: "zh", src: "mudah", workPass: null });
  const a4l = contact(A, { id: "ca4l", name: "Test Landlord Siti", phone: "011-0000 1014", roles: ["landlord"], lang: "ms", src: "existing" });
  A.listings.push({ id: "la4", demo: true, type: "rent", ownerId: a4l.id, area: "Bangsar South", building: "Fake Tower (TEST)", unit: "12-8", ptype: "serviced", rooms: 2, rent: RM(2800), auth: null, status: "live", createdAt: T(-20), updatedAt: T(-1) });
  deal(A, { id: "da4", kind: "rent", side: "tenant", contactId: a4.id, listingId: "la4", rent: RM(2800), stage: "loo", stages: st({ lead: D(-15), qualified: D(-14), viewing: D(-10), loo: D(-3) }), next: { k: "na_rent_loo", due: D(4) },
    deposits: [{ type: "booking", amount: RM(2800), paidTo: "client_acc", at: D(-3) }], comm: { months: 1, tranches: [{ id: "t1", label: "On TA signing", pct: 100, status: "none" }] } });
  const dupA = contact(A, { id: "ca5", name: "Test Walk-in Tan", phone: "011-0000 1999", lang: "en", src: "walkin", createdAt: T(-9), leadAt: T(-9) });

  /* ---- REN B: appointment booked, loan with 2 banks (investor Y), landlord rental expiring (investor Y's 2nd unit) ---- */
  const b1 = contact(B, { id: "cb1", name: "Test Buyer Nurul", phone: "011-0000 2001", lang: "ms", src: "fb", temp: "warm", fest: ["raya"] });
  deal(B, { id: "db1", kind: "new", contactId: b1.id, projectId: "p_beta", stage: "appt", stages: st({ lead: D(-6), qualified: D(-4), appt: D(-2) }), purpose: "own",
    appts: [{ id: "ap1", at: T(1, "11:00"), kind: "showflat", place: "Beta gallery", done: false }], next: { k: "na_new_appt", due: D(0) } });
  const y = contact(B, { id: "cb2", name: "Test Investor Yusof", phone: "011-0000 2002", roles: ["buyer", "investor", "landlord"], lang: "en", src: "existing", temp: "hot", bday: E.addDays(td, 3).slice(5),
    kyc: { done: true, at: D(-50), by: "Demo REN Bala", funds: true, pep: "no" } });
  deal(B, { id: "db2", kind: "new", contactId: y.id, projectId: "p_gamma", unit: "G-20-1 (TEST)", price: RM(720000), purpose: "investment", stage: "loan",
    stages: st({ lead: D(-45), qualified: D(-44), appt: D(-40), visited: D(-38), booking: D(-30), loan: D(-21) }), tag: { at: D(-30), exp: D(-9) }, next: { k: "na_new_loan", due: D(-7) },
    loans: [{ bank: "Fake Bank One (TEST)", at: D(-21), st: "submitted" }, { bank: "Fake Bank Two (TEST)", at: D(-20), st: "approved", lo: D(-2) }], booking: { fee: RM(3000), paidTo: "developer", at: D(-30) },
    comm: { tranches: tr(projects[2]) } });
  B.listings.push({ id: "lb2", demo: true, type: "rent", ownerId: y.id, area: "Cheras", building: "Older Fake Condo (TEST)", unit: "7-3", ptype: "condo", rooms: 3, rent: RM(1900), auth: { kind: "open", from: M(-13), to: M(1), link: "" }, status: "closed", createdAt: T(-400), updatedAt: T(-1) });
  const bt = contact(B, { id: "cb3", name: "Test Tenant Raj", phone: "011-0000 2003", roles: ["tenant"], src: "iproperty" });
  deal(B, { id: "db3", kind: "rent", side: "landlord", contactId: y.id, contact2: bt.id, listingId: "lb2", rent: RM(1900), stage: "tenancy",
    stages: st({ lead: M(-13), qualified: M(-13), viewing: M(-13), loo: M(-12), ta: M(-12), stamped: M(-12), deposits: M(-12), handover: M(-12), tenancy: M(-12) }),
    tenancy: { from: E.addDays(M(-12), 60), to: D(60) }, deposits: [{ type: "security", amount: RM(3800), paidTo: "client_acc", at: M(-12) }, { type: "utility", amount: RM(1900), paidTo: "client_acc", at: M(-12) }],
    comm: { months: 1, tranches: [{ id: "t1", label: "TA signed", pct: 100, status: "paid", claimAt: M(-12), recvAt: M(-12), paidAt: M(-11) }] } });

  /* ---- REN C: visited, SPA with claim aging, tenant renting 14 months, duplicate lead (second) ---- */
  const c1 = contact(C, { id: "cc1", name: "Test Buyer Lee", phone: "011-0000 3001", lang: "zh", src: "xhs", temp: "warm" });
  deal(C, { id: "dc1", kind: "new", contactId: c1.id, projectId: "p_alpha", stage: "visited", stages: st({ lead: D(-10), qualified: D(-8), appt: D(-4), visited: D(-3) }), purpose: "own",
    appts: [{ id: "ap2", at: T(-3, "14:00"), kind: "showflat", place: "Alpha showflat", done: true, result: "follow" }], next: { k: "na_new_visited", due: D(-2) } });
  const c2 = contact(C, { id: "cc2", name: "Test Buyer Mei", phone: "011-0000 3002", lang: "zh", src: "tiktok", kyc: { done: true, at: D(-60), by: "Demo REN Chong", funds: true, pep: "no" } });
  deal(C, { id: "dc2", kind: "new", contactId: c2.id, projectId: "p_beta", unit: "B-07 (TEST)", price: RM(700000), purpose: "own", stage: "claim",
    stages: st({ lead: D(-90), qualified: D(-88), appt: D(-85), visited: D(-84), booking: D(-80), loan: D(-75), lo: D(-60), spa: D(-50), claim: D(-45) }), tag: { at: D(-80), exp: D(-50) },
    next: { k: "na_new_claim", due: D(-15) }, spa: { lawyer: "Fake Lawyer & Co (TEST)" }, lockin: { years: 3, from: D(-60) },
    comm: { tranches: [{ id: "t1", label: "After SPA", pct: 100, status: "claimed", claimAt: D(-45), with: "developer" }] } });
  const c3 = contact(C, { id: "cc3", name: "Test Tenant Hafiz", phone: "011-0000 3003", roles: ["tenant"], lang: "ms", src: "mudah", workPass: null });
  deal(C, { id: "dc3", kind: "rent", side: "tenant", contactId: c3.id, rent: RM(1600), stage: "tenancy", stages: st({ lead: M(-15), loo: M(-15), ta: M(-14), stamped: M(-14), deposits: M(-14), handover: M(-14), tenancy: M(-14) }),
    tenancy: { from: M(-14), to: M(10) }, listingId: "",
    deposits: [{ type: "security", amount: RM(3200), paidTo: "client_acc", at: M(-14) }], comm: { months: 1, tranches: [{ id: "t1", label: "TA signed", pct: 100, status: "paid", claimAt: M(-14), recvAt: M(-14), paidAt: M(-13) }] } });
  const dupC = contact(C, { id: "cc5", name: "Test Walk-in Tan (dup)", phone: "+60 11-0000 1999", lang: "en", src: "walkin", createdAt: T(-2), leadAt: T(-2), conflict: { owner: "Demo REN Aisyah (TEST)", at: D(-9) } });

  /* ---- REN D (new agent, no booking yet in own name): investor X with VP + subsale, cancellation with clawback ---- */
  const x = contact(Dn, { id: "cd1", name: "Test Investor Xavier", phone: "011-0000 4001", roles: ["buyer", "investor"], lang: "en", src: "referral", temp: "warm", fest: ["xmas"],
    kyc: { done: true, at: M(-26), by: "Demo REN Daniel", funds: true, pep: "no" } });
  deal(Dn, { id: "dd1", kind: "new", contactId: x.id, projectId: "p_gamma", unit: "G-8-2 (TEST)", price: RM(460000), purpose: "investment", stage: "after",
    stages: st({ lead: M(-26), qualified: M(-26), appt: M(-26), visited: M(-26), booking: M(-25), loan: M(-25), lo: M(-24), spa: E.addDays(td, -365), claim: M(-11), received: M(-9), vp: D(-10), after: D(-7) }),
    vpExp: D(-10), comm: { tranches: tr(projects[2], [{ status: "paid", claimAt: M(-11), recvAt: M(-10), paidAt: M(-9) }, { status: "claimed", claimAt: D(-8) }]) } });
  deal(Dn, { id: "dd2", kind: "sub", side: "buyer", contactId: x.id, price: RM(350000), stage: "after", stages: st({ lead: M(-30), qualified: M(-30), viewing: M(-30), otp: M(-29), accepted: M(-29), spa: M(-28), lo: M(-27), completion: M(-25), vp: M(-25), after: M(-24) }),
    deposits: [{ type: "earnest", amount: RM(7000), paidTo: "lawyer", at: M(-29) }, { type: "balance", amount: RM(28000), paidTo: "lawyer", at: M(-28) }],
    comm: { rate: 2, tranches: [{ id: "t1", label: "Completion", pct: 100, status: "paid", claimAt: M(-25), recvAt: M(-25), paidAt: M(-24) }] } });
  const z = contact(Dn, { id: "cd2", name: "Test Buyer Zainal", phone: "011-0000 4002", lang: "ms", src: "expo", temp: "cold", kyc: { done: true, at: D(-40), by: "Demo REN Daniel", funds: true, pep: "unknown" } });
  const dz = deal(Dn, { id: "dd3", kind: "new", contactId: z.id, projectId: "p_alpha", unit: "A-3-9 (TEST)", price: RM(600000), netPrice: RM(570000), purpose: "own", stage: "spa",
    stages: st({ lead: D(-70), qualified: D(-68), appt: D(-66), visited: D(-65), booking: D(-60), loan: D(-55), lo: D(-40), spa: D(-30) }), tag: { at: D(-60), exp: D(-46) },
    comm: { tranches: tr(projects[0], [{ status: "paid", claimAt: D(-28), recvAt: D(-20), paidAt: D(-15) }, { status: "none" }]) } });
  E.cancelDeal(dz, D(-4), "loan", "pending", "Loan rejected after SPA (TEST)", projects[0], S);
  Dn.events.push({ id: "ev1", demo: true, name: "Fake Property Expo (TEST)", type: "expo", date: D(-5), venue: "Fake Convention Centre", projectId: "p_alpha" });
  contact(Dn, { id: "cd3", name: "Test Expo Lead Ravi", phone: "011-0000 4003", src: "expo", eventId: "ev1", createdAt: T(-5, "15:00"), leadAt: T(-5, "15:00"), temp: "warm" });

  /* ---- other team (must never appear on Team TEST-A's board) ---- */
  const o1 = contact(X, { id: "cx1", name: "Other Team Client (TEST)", phone: "011-0000 9001", src: "walkin" });
  deal(X, { id: "dx1", kind: "new", contactId: o1.id, projectId: "", stage: "booking", price: RM(999000), stages: st({ lead: D(-9), booking: D(-3) }) });

  /* log: a little history so the slow-down rule and speed-to-lead have something to read */
  A.log.push({ c: "ca2", t: "sent", k: "lead_d1", at: T(-24) });
  C.log.push({ c: "cc1", t: "sent", k: "visit_d1", at: T(-2) });
  [T(-8), T(-5), T(-2)].forEach(at => Dn.log.push({ c: "cd3", t: "sent", k: "lead_d1", at: at }));

  return { leader: leader, rens: [A, B, C, Dn], other: X, projects: projects, dup: { first: dupA, second: dupC } };
}

const SEED = { seedTeam: seedTeam };
root.SEED = SEED;
if (typeof module !== "undefined" && module.exports) module.exports = SEED;
})(typeof window !== "undefined" ? window : globalThis);
