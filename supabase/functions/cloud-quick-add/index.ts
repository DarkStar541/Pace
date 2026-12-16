import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { boundedJson } from "../canvas-preview/canvas.ts";
import { requestCloudDrafts, validToday } from "./model.ts";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const json = (data: object, status = 200) => Response.json(data, { status, headers });

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer "))
    return json({ error: "Sign in to use cloud AI." }, 401);
  const url = Deno.env.get("SUPABASE_URL");
  const publicKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !publicKey || !service) return json({ error: "Cloud AI needs backend setup." }, 503);

  const auth = { persistSession: false, autoRefreshToken: false };
  try {
    const client = createClient(url, publicKey, {
      global: { headers: { Authorization: authorization } },
      auth,
    });
    const { data, error } = await client.auth.getUser();
    if (error || !data.user)
      return json({ error: "Your Pace session expired. Sign in again." }, 401);
    const body = (await boundedJson(request, 12_000).catch(() => null)) as {
      action?: unknown;
      text?: unknown;
      today?: unknown;
    } | null;
    const key = Deno.env.get("LOVABLE_API_KEY");
    const enabled = Deno.env.get("PACE_CLOUD_AI_ENABLED") === "true" && !!key;
    if (body?.action === "status") return json({ available: enabled });
    if (!enabled || !key)
      return json({ error: "Cloud AI is unavailable. Browser drafting is available." }, 503);

    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!text || text.length > 1500 || !validToday(body?.today))
      return json({ error: "Enter a task capture of up to 1,500 characters." }, 400);

    const admin = createClient(url, service, { auth });
    const quota = await admin.rpc("pace_consume_cloud_quick_add_quota", {
      p_user_id: data.user.id,
    });
    if (quota.error) return json({ error: "Cloud AI needs its database migration." }, 503);
    if (!quota.data) return json({ error: "Today's cloud AI limit was reached." }, 429);
    // On purpose, include only the capture text and its reference date.
    const drafts = await requestCloudDrafts(key, text, body.today);
    return json({ drafts });
  } catch {
    // Provider errors may contain the prompt. Return only a generic message.
    return json({ error: "Cloud AI couldn’t prepare this capture." }, 502);
  }
});
