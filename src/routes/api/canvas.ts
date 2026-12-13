import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/canvas")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { canvasPreview } = await import("@/lib/canvas.server");
        return canvasPreview(request);
      },
    },
  },
});
