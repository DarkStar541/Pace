import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { boundedJson, CanvasError, canvasId, canvasOrigin, loadCanvasPreview } from "./canvas.ts";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer "))
    return json({ error: "Sign in to import from Canvas." }, 401);
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return json({ error: "Canvas import needs backend setup." }, 503);
  const auth = { persistSession: false, autoRefreshToken: false };

  try {
    const client = createClient(url, anon, {
      global: { headers: { Authorization: authorization } },
      auth,
    });
    const { data, error } = await client.auth.getUser();
    if (error || !data.user)
      return json({ error: "Your Pace session expired. Sign in again." }, 401);

    const origin = canvasOrigin(Deno.env.get("PACE_CANVAS_BASE_URL") ?? "");
    const body = (await boundedJson(request, 4096).catch(() => null)) as {
      token?: unknown;
      courseId?: unknown;
    } | null;
    const token = body?.token;
    const courseId = canvasId(body?.courseId);
    if (body?.courseId != null && !courseId) return json({ error: "Choose a valid course." }, 400);
    if (typeof token !== "string" || !/^[\x21-\x7e]{20,2048}$/.test(token))
      return json({ error: "Enter a Canvas access token." }, 400);

    const admin = createClient(url, service, { auth });
    const quota = await admin.rpc("pace_consume_canvas_quota", { p_user_id: data.user.id });
    if (quota.error) return json({ error: "Canvas import needs its database migration." }, 503);
    if (!quota.data) return json({ error: "Wait a minute before fetching more from Canvas." }, 429);

    return json(await loadCanvasPreview(origin, token, courseId));
  } catch (error) {
    // Avoid logging request bodies, outgoing authorization headers, or Canvas responses.
    if (error instanceof CanvasError) {
      return json(
        {
          error: error.status === 413 ? "Canvas returned too much data to preview." : error.message,
        },
        error.status === 413 ? 502 : error.status,
      );
    }
    const timeout = error instanceof Error && ["AbortError", "TimeoutError"].includes(error.name);
    return json(
      { error: timeout ? "Canvas took too long. Try again." : "Couldn’t reach Canvas. Try again." },
      timeout ? 504 : 502,
    );
  }
});
