import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { handleCanvasRequest, json } from "../../supabase/functions/canvas-preview/handler";

const originUrl = () => process.env["PACE_CANVAS_BASE_URL"] ?? "";
const tokenKey = () => process.env["PACE_CANVAS_TOKEN_KEY"] ?? "";

export function canvasPreview(request: Request) {
  return handleCanvasRequest({
    request,
    admin: supabaseAdmin,
    originUrl: originUrl(),
    tokenKey: tokenKey(),
    identifyUser: async (jwt) => {
      const { data } = await supabaseAdmin.auth.getUser(jwt);
      return data.user?.id;
    },
  });
}

export async function canvasScheduledRefresh(request: Request) {
  const job = request.headers.get("x-pace-canvas-job");
  if (job) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(job))
      return json({ error: "Unauthorized." }, 401);
    const { data, error } = await supabaseAdmin.rpc("pace_consume_canvas_job", { p_ticket: job });
    if (error) return json({ error: "Canvas scheduling needs database setup." }, 503);
    if (!data) return json({ error: "Unauthorized." }, 401);
  } else {
    if (!request.headers.has("authorization")) return json({ error: "Unauthorized." }, 401);
    const denied = await authenticateCronRequest(request);
    if (denied) return denied;
  }
  return handleCanvasRequest({
    request,
    admin: supabaseAdmin,
    originUrl: originUrl(),
    tokenKey: tokenKey(),
  });
}
