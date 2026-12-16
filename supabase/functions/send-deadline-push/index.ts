import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createHash, timingSafeEqual } from "node:crypto";
// @ts-types="npm:@types/web-push@3.6.4"
import webPush from "npm:web-push@3.6.7";

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-headers": "apikey, authorization, content-type, x-client-info",
  "cache-control": "no-store",
};
const json = (status: number, data: object) => Response.json(data, { status, headers: cors });
const digest = (text: string) => createHash("sha256").update(text).digest();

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

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const publicKey = Deno.env.get("PACE_WEB_PUSH_PUBLIC_KEY");
  if (request.method === "GET")
    return publicKey
      ? json(200, { publicKey })
      : json(503, { error: "Scheduled reminders are not configured." });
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

  const admin = createClient(url, serverKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await admin.rpc("pace_claim_deadline_push", {
    p_now: new Date().toISOString(),
  });
  if (error) return json(503, { error: "Could not read the reminder queue." });
  const queue = (data ?? []) as Subscription[];
  let sent = 0;
  let unavailable = 0;
  for (let offset = 0; offset < queue.length; offset += 12) {
    await Promise.all(
      queue.slice(offset, offset + 12).map(async (row) => {
        if (supportedEndpoint(row.endpoint)) {
          try {
            await webPush.sendNotification(
              {
                endpoint: row.endpoint,
                keys: { p256dh: row.p256dh, auth: row.auth_key },
              },
              JSON.stringify({ type: "deadline" }),
              {
                TTL: 300,
                timeout: 4_000,
                vapidDetails: { subject: contact, publicKey, privateKey },
              },
            );
            sent++;
            return;
          } catch (error) {
            const status = (error as { statusCode?: number }).statusCode;
            if (status !== 404 && status !== 410) {
              unavailable++;
              return;
            }
          }
        }
        await admin
          .from("browser_push_subscriptions")
          .delete()
          .eq("user_id", row.user_id)
          .eq("endpoint", row.endpoint);
        unavailable++;
      }),
    );
  }
  return json(200, { sent, unavailable });
});
