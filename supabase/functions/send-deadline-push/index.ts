import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createHash, timingSafeEqual } from "node:crypto";
// @ts-types="npm:@types/web-push@3.6.4"
import webPush from "npm:web-push@3.6.7";
import {
  DEFAULT_REMINDER_SETTINGS,
  remindersForUser,
  type Reminder,
  type ReminderSettings,
  type ReminderTask,
} from "./reminders.ts";

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-headers": "apikey, authorization, content-type, x-client-info, x-pace-cron-secret",
  "cache-control": "no-store",
};
const json = (status: number, data: object) => Response.json(data, { status, headers: cors });
const digest = (text: string) => createHash("sha256").update(text).digest();
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const LOG_RETENTION_DAYS = 45;

function supportedEndpoint(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash)
      return false;
    const host = url.hostname;
    return (
      host === "fcm.googleapis.com" ||
      host === "updates.push.services.mozilla.com" ||
      host === "web.push.apple.com" ||
      host.endsWith(".notify.windows.com")
    );
  } catch {
    return false;
  }
}

type Subscription = { user_id: string; endpoint: string; p256dh: string; auth_key: string };
type SettingsRow = { user_id: string } & ReminderSettings;
type TaskRow = ReminderTask & { user_id: string };

const utcDay = (date: Date) => date.toISOString().slice(0, 10);

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const publicKey = Deno.env.get("PACE_WEB_PUSH_PUBLIC_KEY");
  if (request.method === "GET") {
    if (!publicKey) return json(503, { error: "Scheduled reminders are not configured." });
    // Public, but only a timestamp: it proves the scheduled worker is running.
    let lastRunAt: string | null = null;
    const statusUrl = Deno.env.get("SUPABASE_URL");
    const statusKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (statusUrl && statusKey) {
      const reader = createClient(statusUrl, statusKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data } = await reader
        .from("reminder_runs")
        .select("ran_at")
        .order("ran_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      lastRunAt = (data as { ran_at: string } | null)?.ran_at ?? null;
    }
    return json(200, { publicKey, lastRunAt });
  }
  if (request.method !== "POST") return json(405, { error: "Method not allowed." });

  const secret = Deno.env.get("PACE_WEB_PUSH_CRON_SECRET");
  const supplied = request.headers.get("x-pace-cron-secret");
  if (!secret || !supplied || !timingSafeEqual(digest(secret), digest(supplied)))
    return json(401, { error: "Unauthorized." });

  const privateKey = Deno.env.get("PACE_WEB_PUSH_PRIVATE_KEY");
  const contact = Deno.env.get("PACE_WEB_PUSH_CONTACT");
  const url = Deno.env.get("SUPABASE_URL");
  const serverKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!publicKey || !privateKey || !contact || !url || !serverKey)
    return json(503, { error: "Scheduled reminders are not configured." });

  const appUrl = (Deno.env.get("PACE_APP_URL") ?? "https://paces.lovable.app").replace(/\/$/, "");
  const mailKey = Deno.env.get("RESEND_API_KEY");
  const mailFrom = Deno.env.get("PACE_EMAIL_FROM");

  // The guard above guarantees these, but the checker does not carry that
  // narrowing into the send closure below.
  const vapid: { subject: string; publicKey: string; privateKey: string } = {
    subject: contact as string,
    publicKey: publicKey as string,
    privateKey: privateKey as string,
  };

  const admin = createClient(url, serverKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const now = new Date();
  const iso = now.toISOString();

  const [profiles, settings, subscriptions, tasks] = await Promise.all([
    admin.from("profiles").select("id, timezone"),
    admin.from("notification_settings").select("*"),
    admin.from("browser_push_subscriptions").select("user_id, endpoint, p256dh, auth_key"),
    admin
      .from("tasks")
      .select("id, user_id, title, status, due_at, planned_date")
      .neq("status", "done")
      .or(
        [
          `and(due_at.gte.${new Date(now.getTime() - 2 * DAY_MS).toISOString()},due_at.lte.${new Date(now.getTime() + 26 * HOUR_MS).toISOString()})`,
          `and(planned_date.gte.${utcDay(new Date(now.getTime() - 2 * DAY_MS))},planned_date.lte.${utcDay(new Date(now.getTime() + 2 * DAY_MS))})`,
        ].join(","),
      ),
  ]);
  if (profiles.error || settings.error || subscriptions.error || tasks.error) {
    await admin.from("reminder_runs").insert({ ok: false });
    return json(503, { error: "Could not read the reminder queue." });
  }

  const settingsByUser = new Map<string, ReminderSettings>();
  for (const row of (settings.data ?? []) as SettingsRow[]) {
    settingsByUser.set(row.user_id, {
      digest_enabled: row.digest_enabled,
      digest_hour: row.digest_hour,
      planned_enabled: row.planned_enabled,
      planned_hour: row.planned_hour,
      due_enabled: row.due_enabled,
      email_fallback: row.email_fallback,
    });
  }
  const subsByUser = new Map<string, Subscription[]>();
  for (const row of (subscriptions.data ?? []) as Subscription[]) {
    const list = subsByUser.get(row.user_id) ?? [];
    list.push(row);
    subsByUser.set(row.user_id, list);
  }
  const tasksByUser = new Map<string, ReminderTask[]>();
  for (const row of (tasks.data ?? []) as TaskRow[]) {
    const list = tasksByUser.get(row.user_id) ?? [];
    list.push({
      id: row.id,
      title: row.title,
      status: row.status,
      due_at: row.due_at,
      planned_date: row.planned_date,
    });
    tasksByUser.set(row.user_id, list);
  }

  let pushed = 0;
  let mailed = 0;
  let skipped = 0;
  const staleEndpoints: Subscription[] = [];

  /** Claim a delivery slot; the unique row is what makes "send once" true. */
  async function claim(userId: string, reminder: Reminder, channel: "push" | "email") {
    const { data, error } = await admin.rpc("pace_claim_reminder", {
      p_user: userId,
      p_key: reminder.dedupeKey,
      p_channel: channel,
      p_kind: reminder.kind,
    });
    if (error) return false;
    return data === true;
  }

  async function sendPush(endpoints: Subscription[], reminder: Reminder) {
    let delivered = 0;
    for (let offset = 0; offset < endpoints.length; offset += 12) {
      await Promise.all(
        endpoints.slice(offset, offset + 12).map(async (row) => {
          if (!supportedEndpoint(row.endpoint)) return;
          try {
            await webPush.sendNotification(
              {
                endpoint: row.endpoint,
                keys: { p256dh: row.p256dh, auth: row.auth_key },
              },
              JSON.stringify({
                title: reminder.title,
                body: reminder.body,
                url: reminder.url,
                tag: reminder.tag,
                kind: reminder.kind,
              }),
              {
                TTL: 3_600,
                timeout: 4_000,
                vapidDetails: vapid,
              },
            );
            delivered++;
          } catch (error) {
            const status = (error as { statusCode?: number }).statusCode;
            // 404/410: the browser threw the subscription away.
            if (status === 404 || status === 410) staleEndpoints.push(row);
          }
        }),
      );
    }
    return delivered;
  }

  async function sendEmail(to: string, reminders: Reminder[]) {
    const lines = reminders.map((item) => `${item.title}: ${item.body}`);
    const text = [
      "Here is what Pace has for you:",
      "",
      ...lines.map((line) => `• ${line}`),
      "",
      `Open Pace: ${appUrl}/dashboard`,
      "",
      "You are getting this because email reminders are on in Pace Settings.",
    ].join("\n");
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${mailKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: mailFrom,
        to: [to],
        subject: reminders.length === 1 ? reminders[0].title : "Pace: your day at a glance",
        text,
      }),
    });
    if (!response.ok) {
      console.error("Pace reminder email failed", response.status, await response.text());
      return false;
    }
    return true;
  }

  for (const profile of (profiles.data ?? []) as { id: string; timezone: string | null }[]) {
    const userSettings = settingsByUser.get(profile.id) ?? DEFAULT_REMINDER_SETTINGS;
    const endpoints = subsByUser.get(profile.id) ?? [];
    const reminders = remindersForUser(
      tasksByUser.get(profile.id) ?? [],
      now,
      profile.timezone ?? "UTC",
      userSettings,
    );
    if (!reminders.length) continue;

    const undelivered: Reminder[] = [];
    for (const reminder of reminders) {
      let delivered = false;
      if (endpoints.length && (await claim(profile.id, reminder, "push"))) {
        delivered = (await sendPush(endpoints, reminder)) > 0;
        if (delivered) pushed++;
      }
      if (!delivered) undelivered.push(reminder);
    }

    const canMail = userSettings.email_fallback && mailKey && mailFrom;
    if (!undelivered.length) continue;
    if (!canMail) {
      skipped += undelivered.length;
      continue;
    }

    const toMail: Reminder[] = [];
    for (const reminder of undelivered) {
      if (await claim(profile.id, reminder, "email")) toMail.push(reminder);
    }
    if (!toMail.length) continue;
    const { data: user } = await admin.auth.admin.getUserById(profile.id);
    const address = user?.user?.email;
    if (!address) {
      skipped += toMail.length;
      continue;
    }
    if (await sendEmail(address, toMail)) mailed += toMail.length;
    else skipped += toMail.length;
  }

  if (staleEndpoints.length) {
    await Promise.all(
      staleEndpoints.map((row) =>
        admin
          .from("browser_push_subscriptions")
          .delete()
          .eq("user_id", row.user_id)
          .eq("endpoint", row.endpoint),
      ),
    );
  }
  await admin
    .from("notification_log")
    .delete()
    .lt("sent_at", new Date(now.getTime() - LOG_RETENTION_DAYS * DAY_MS).toISOString());
  // Heartbeat last, so a finished row means the whole run completed.
  await admin.from("reminder_runs").insert({
    pushed,
    mailed,
    skipped,
    expired: staleEndpoints.length,
    ok: true,
  });
  await admin
    .from("reminder_runs")
    .delete()
    .lt("ran_at", new Date(now.getTime() - 7 * DAY_MS).toISOString());

  return json(200, { pushed, mailed, skipped, expired: staleEndpoints.length, at: iso });
});
