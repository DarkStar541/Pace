# Canvas import and Quick Add

Use the `design/neutral-apple-inspired` branch in Lovable’s GitHub settings.

## Enable Canvas

1. Apply [0012_canvas_import.sql](../drizzle/migrations/0012_canvas_import.sql) and [0013_canvas_connections.sql](../drizzle/migrations/0013_canvas_connections.sql) to the project's existing database.
2. In project secrets, set `PACE_CANVAS_BASE_URL` to the approved HTTPS Canvas origin with no path. Generate an encryption key with `openssl rand -base64 32` and save it as `PACE_CANVAS_TOKEN_KEY`. Generate a separate secret with `openssl rand -hex 32` and save it as `PACE_CANVAS_SYNC_CRON_SECRET`. Keep the values in the project’s Secrets screen.
3. Deploy [canvas-preview](../supabase/functions/canvas-preview/index.ts) with the settings in [supabase/config.toml](../supabase/config.toml). Its user routes verify the Pace session through Supabase Auth. The scheduled entry point checks the private cron secret.
4. In Lovable's project chat, ask it to schedule an hourly authenticated POST to the existing `/api/jobs/canvas-sync` route. The route checks Lovable’s generated `LOVABLE_CRON_SECRET` and forwards to the Edge Function. Make `PACE_CANVAS_SYNC_CRON_SECRET` available to both the app server and Edge Function. For Supabase-managed scheduling, an equivalent hourly POST can call `/functions/v1/canvas-preview?scheduled=1` with `x-pace-cron-secret` supplied from the scheduler’s secret store.
5. In the preview, sign in to Pace, open **Study tools → Import from Canvas**, and connect with a short-lived, school-approved Canvas token. When approved and available in your school’s Canvas, use **Account → Settings → Approved Integrations → New Access Token**. Paste the token only in Pace. If the school requires approved OAuth applications, ask the Canvas administrator which integration is permitted. The planner also supports .ics import when the school offers a calendar export.

A connection fetches immediately and is eligible to refresh again after six hours. The hourly job picks up due connections with no browser open. The page displays when Canvas was last fetched. **Refresh now** is available after a five-minute cooldown. The scheduled view covers the first 12 active courses and up to 300 unsubmitted assignments per course. Use this-visit mode for manual previews. Canvas reads are limited to the configured school. The job processes up to four due connections each hour.

Pace stores tokens encrypted for automatic refresh. Each token is bound to its Pace account and school. **Disconnect** clears the stored token and fetched preview. Losing or replacing the encryption key requires reconnecting. Pace saves assignments as tasks only after you choose them and confirm import. Repeat imports skip existing tasks. Changes in Canvas show up in subsequent previews, and existing Pace tasks retain their edits. Scheduled jobs consume Lovable Cloud run credits.

## Enable cloud Quick Add

1. Apply [0014_cloud_quick_add_quota.sql](../drizzle/migrations/0014_cloud_quick_add_quota.sql), then deploy [cloud-quick-add](../supabase/functions/cloud-quick-add/index.ts).
2. Have the workspace owner review the model's terms, student privacy requirements, and AI gateway usage settings. Enable the project’s managed AI Gateway for the OpenAI GPT-6 Luna model. Lovable supplies the project's `LOVABLE_API_KEY`. Set `PACE_CLOUD_AI_ENABLED=true` only after those checks.
3. In the preview, type a sample task and choose **Review with cloud AI**. Check the dates and confirm before saving. The cloud option sends the capture text and a reference date. Account records, course lists, and Canvas tokens stay in Pace.

Pace caps cloud drafting at 10 requests per account and 60 requests per workspace per UTC day. The gateway consumes Lovable AI credits. Browser drafting and optional on-device Chrome AI remain available if the gateway is disabled, reaches its quota, or fails. [Lovable AI usage and pricing](https://docs.lovable.dev/features/ai#usage-and-pricing)

## Use Quick Add

Write separate tasks on individual lines. For example:

```text
Physics lab due Friday at 5 pm, work on it Thursday for 45 minutes, high priority
Review calculus every Monday and Wednesday until December 30 for 1 hour
```

Review the titles, courses, deadlines, work dates, durations, and repeat settings before choosing **Add tasks**. For existing tasks, type `edit physics lab`, `delete physics lab`, or `mark physics lab complete` and select the matching task. Chrome devices with built-in AI support can download their model and choose **Use on-device AI**.
