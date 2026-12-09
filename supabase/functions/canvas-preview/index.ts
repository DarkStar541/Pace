import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createHash, timingSafeEqual } from "node:crypto";
import { importCanvasKey } from "./snapshot.ts";
import { boundedJson, CanvasError, canvasId, canvasOrigin, loadCanvasPreview } from "./canvas.ts";
import {
  claimCanvasRefresh,
  connectCanvas,
  disconnectCanvas,
  readCanvasConnection,
  runCanvasRefresh,
} from "./sync.ts";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
const digest = (value: string) => createHash("sha256").update(value).digest();
const waitUntil = (
  globalThis as typeof globalThis & {
    EdgeRuntime?: { waitUntil(work: Promise<unknown>): void };
  }
).EdgeRuntime;

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const scheduled = new URL(request.url).searchParams.get("scheduled") === "1";
  const authorization = request.headers.get("Authorization");
  if (scheduled) {
    const secret = Deno.env.get("PACE_CANVAS_SYNC_CRON_SECRET");
    const supplied = request.headers.get("x-pace-cron-secret");
    if (!secret || !supplied || !timingSafeEqual(digest(secret), digest(supplied)))
      return json({ error: "Unauthorized." }, 401);
  } else if (!authorization?.startsWith("Bearer ")) {
    return json({ error: "Sign in to import from Canvas." }, 401);
  }

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return json({ error: "Canvas needs backend setup." }, 503);
  const auth = { persistSession: false, autoRefreshToken: false };
  const admin = createClient(url, service, { auth });
  const getKey = () => importCanvasKey(Deno.env.get("PACE_CANVAS_TOKEN_KEY") ?? "");

  try {
    if (scheduled) {
      const origin = canvasOrigin(Deno.env.get("PACE_CANVAS_BASE_URL") ?? "");
      const key = await getKey();
      const claims = await claimCanvasRefresh(admin, origin);
      const job = (async () => {
        for (let offset = 0; offset < claims.length; offset += 2) {
          const outcomes = await Promise.allSettled(
            claims
              .slice(offset, offset + 2)
              .map((claim) => runCanvasRefresh(admin, key, origin, claim)),
          );
          if (outcomes.some((outcome) => outcome.status === "rejected"))
            console.error("A Canvas refresh could not be saved.");
        }
      })();
      if (waitUntil) waitUntil.waitUntil(job);
      else await job;
      return json({ queued: claims.length }, 202);
    }

    const client = createClient(url, anon, {
      global: { headers: { Authorization: authorization! } },
      auth,
    });
    const { data, error } = await client.auth.getUser();
    if (error || !data.user)
      return json({ error: "Your Pace session expired. Sign in again." }, 401);
    const userId = data.user.id;

    const body = (await boundedJson(request, 4096).catch(() => null)) as {
      action?: unknown;
      token?: unknown;
      courseId?: unknown;
    } | null;
    if (!body || typeof body !== "object") return json({ error: "Invalid Canvas request." }, 400);
    if (body.action === "disconnect") {
      await disconnectCanvas(admin, userId);
      return json({ connection: null });
    }

    const origin = canvasOrigin(Deno.env.get("PACE_CANVAS_BASE_URL") ?? "");
    if (body.action === "status")
      return json({ connection: await readCanvasConnection(admin, userId, origin) });
    if (body.action === "refresh") {
      const key = await getKey();
      const claims = await claimCanvasRefresh(admin, origin, userId);
      if (!claims[0])
        return json(
          { error: "Connect a valid token or wait five minutes between refreshes." },
          429,
        );
      await runCanvasRefresh(admin, key, origin, claims[0]);
      return json({ connection: await readCanvasConnection(admin, userId, origin) });
    }

    if (body.action != null && body.action !== "connect")
      return json({ error: "Invalid Canvas request." }, 400);
    const token = body.token;
    const courseId = canvasId(body.courseId);
    if (body.courseId != null && !courseId) return json({ error: "Choose a valid course." }, 400);
    if (typeof token !== "string" || !/^[\x21-\x7e]{20,2048}$/.test(token))
      return json({ error: "Enter a Canvas access token." }, 400);

    const quota = await admin.rpc("pace_consume_canvas_quota", { p_user_id: userId });
    if (quota.error) return json({ error: "Canvas import needs its database migration." }, 503);
    if (!quota.data) return json({ error: "Wait a minute before fetching more from Canvas." }, 429);

    if (body.action === "connect")
      return json({
        connection: await connectCanvas(admin, await getKey(), userId, origin, token),
      });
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
