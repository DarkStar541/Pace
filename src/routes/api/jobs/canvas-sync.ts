import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/jobs/canvas-sync")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;

        const url = process.env["SUPABASE_URL"] ?? process.env["VITE_SUPABASE_URL"];
        const secret = process.env["PACE_CANVAS_SYNC_CRON_SECRET"];
        if (!url || !secret)
          return new Response("Canvas scheduler setup is incomplete.", { status: 503 });
        try {
          const edge = new URL("/functions/v1/canvas-preview?scheduled=1", url);
          const result = await fetch(edge, {
            method: "POST",
            headers: { "x-pace-cron-secret": secret },
            signal: AbortSignal.timeout(5000),
            redirect: "error",
          });
          return new Response(null, { status: result.ok ? 202 : 502 });
        } catch {
          return new Response("Couldn’t queue the Canvas refresh.", { status: 502 });
        }
      },
    },
  },
});
