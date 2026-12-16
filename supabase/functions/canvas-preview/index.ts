import { createClient } from "@supabase/supabase-js";
import { createHash, timingSafeEqual } from "node:crypto";
import { handleCanvasRequest, headers, json } from "./handler.ts";

const digest = (value: string) => createHash("sha256").update(value).digest();
const runtime = (
  globalThis as typeof globalThis & {
    EdgeRuntime?: { waitUntil(work: Promise<unknown>): void };
  }
).EdgeRuntime;

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const scheduled = new URL(request.url).searchParams.get("scheduled") === "1";
  if (scheduled) {
    const secret = Deno.env.get("PACE_CANVAS_SYNC_CRON_SECRET");
    const supplied = request.headers.get("x-pace-cron-secret");
    if (!secret || !supplied || !timingSafeEqual(digest(secret), digest(supplied)))
      return json({ error: "Unauthorized." }, 401);
  }
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return json({ error: "Canvas needs backend setup." }, 503);
  const auth = { persistSession: false, autoRefreshToken: false };
  const admin = createClient(url, service, { auth });
  return handleCanvasRequest({
    request,
    admin,
    originUrl: Deno.env.get("PACE_CANVAS_BASE_URL") ?? "",
    tokenKey: Deno.env.get("PACE_CANVAS_TOKEN_KEY") ?? "",
    ...(scheduled
      ? runtime && { waitUntil: (work: Promise<unknown>) => runtime.waitUntil(work) }
      : {
          identifyUser: async (jwt: string) => {
            const client = createClient(url, anon, { auth });
            const { data } = await client.auth.getUser(jwt);
            return data.user?.id;
          },
        }),
  });
});
