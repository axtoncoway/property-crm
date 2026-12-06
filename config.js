/* =====================================================================
   [CRM NAME] — CONFIG
   The team leader edits this file (or the same values in Settings).
   Every agency detail is a PLACEHOLDER until the agency is confirmed.
   Defaults marked VERIFY are typical market practice, not law.
   ===================================================================== */
var CONFIG = {
  APP_NAME: "[CRM NAME]",
  VERSION: "v0.1 build (2026-12-06)",
  TEAM_CODE: "TEAM2027",            /* soft gate only, not security */
  GOOGLE_CLIENT_ID: "374177565654-vg7o3sukj42nnojtj126j58ajlo94nrt.apps.googleusercontent.com", /* Property CRM project (separate from WST). Empty = Drive sync hidden */
  QUICKSTART_URL: "",               /* link to the agent Quick Start page, once hosted */
  SHARE_URL: "https://axtoncoway.github.io/property-crm/",                    /* public address of the app once hosted; used in the team join link */
  TZ: "Asia/Kuala_Lumpur"
};

/* Settings defaults. Every value is editable in Settings; agency values override these. */
var DEFAULTS = {
  agency: { name: "[AGENCY NAME]", regNo: "[AGENCY REG. NO.]", address: "", phone: "" },
  cap: 15,                          /* follow-ups shown per day (0 = no cap) */
  remind: "09:30",
  speedMins: 15,                    /* speed-to-lead target in minutes */
  priceStaleDays: 30,               /* price list older than this shows "may be outdated" */
  tagAlert: [7, 3, 1, 0],           /* days before tagging expiry */
  campaignAlert: [7, 2],
  vpAlert: [90, 30],
  tenancyAlert: [90, 60, 30],
  authAlert: [14, 7, 1],
  lockinAlert: [60],
  rpgtYears: [],                    /* VERIFY: leader enters from the current RPGT schedule; empty = off */
  dormantDays: 90,
  tenantXsellMonths: 12,
  matchMin: 60,
  budgetSlack: 10,                  /* % over max budget still matched */
  overdueRed: 5,                    /* leader board: overdue tasks per agent shown red */
  comm: { renPct: 70, overrideOn: false, overridePct: 0, overrideFundedBy: "agency" }, /* VERIFY with agency */
  subsale: { earnestPct: 2, balancePct: 8, completionMonths: 3, extensionMonths: 1 },  /* VERIFY: typical practice */
  rental: { securityMonths: 2, utilityMonths: 1, bookingMonths: 1 },                   /* VERIFY: typical practice */
  shareFirstName: false             /* team sheet shows client initials only unless the leader turns this on */
};
