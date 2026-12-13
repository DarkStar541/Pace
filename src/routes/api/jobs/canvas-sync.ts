import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/jobs/canvas-sync")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { canvasScheduledRefresh } = await import("@/lib/canvas.server");
        return canvasScheduledRefresh(request);
      },
    },
  },
});
