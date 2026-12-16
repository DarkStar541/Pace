#!/usr/bin/env node
// Proves the background reminder worker answers, and shows when it last ran.
//
//   PACE_CRON_SECRET=... node scripts/check-reminders.mjs            # status only
//   PACE_CRON_SECRET=... node scripts/check-reminders.mjs --run      # also run a tick
//
// --run delivers whatever is due right now, exactly as the schedule would.
const base = process.env.PACE_FUNCTION_URL ??
  "https://hghnknmgfwcaylgggfgg.supabase.co/functions/v1/send-deadline-push";
const secret = process.env.PACE_CRON_SECRET;

const show = (label, value) => console.log(`${label}: ${value}`);

const status = await fetch(base, { method: "GET" });
if (!status.ok) {
  show("status", `HTTP ${status.status} — ${(await status.text()).slice(0, 200)}`);
  console.log("Background reminders are not configured on this deployment yet.");
  process.exit(1);
}
const info = await status.json();
show("public key", info.publicKey ? "configured" : "missing");
show("last scheduled run", info.lastRunAt ?? "never — the cron job is not running");
if (info.lastRunAt) {
  const minutes = Math.round((Date.now() - Date.parse(info.lastRunAt)) / 60_000);
  show("minutes since last run", minutes);
  if (minutes > 30) console.log("That is stale: check the cron job or the Actions workflow.");
}

if (!process.argv.includes("--run")) process.exit(0);
if (!secret) {
  console.log("Set PACE_CRON_SECRET to run a tick.");
  process.exit(2);
}

const tick = await fetch(base, {
  method: "POST",
  headers: { "content-type": "application/json", "x-pace-cron-secret": secret },
  body: "{}",
});
show("tick", `HTTP ${tick.status}`);
console.log(JSON.stringify(await tick.json(), null, 2));
process.exit(tick.ok ? 0 : 1);
