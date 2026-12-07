// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

const workersBuild = process.env.WORKERS_CI === "1";
if (workersBuild) {
  process.env.VITE_PACE_OAUTH_BROKER_URL = "https://paces.lovable.app/~oauth/initiate";
}

export default defineConfig({
  ...(workersBuild && {
    nitro: {
      preset: "cloudflare-module",
      cloudflare: { wrangler: { name: "pace" } },
    },
  }),
  tanstackStart: {
    // Load route components only when their route is visited instead of bundling
    // every page into the initial application payload.
    router: { autoCodeSplitting: true },
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
