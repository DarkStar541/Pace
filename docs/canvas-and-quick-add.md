# Canvas import and Quick Add

Use the `design/neutral-apple-inspired` branch in Lovable’s GitHub settings.

## Apply the database files in Lovable

1. Open the existing Pace project. In its GitHub settings, use the branch picker to select `design/neutral-apple-inspired`.
2. Open **More → Database → Manage → SQL editor**. For an external Supabase backend, use the **SQL Editor** inside the existing connected Supabase project instead.
3. Paste this diagnostic into the editor and click **Run**. It only checks what already exists.

```sql
select
  to_regclass('public.study_spaces') is not null as study_spaces_ready,
  to_regprocedure('public.pace_import_canvas_course(text,jsonb,jsonb,uuid)') is not null as canvas_import_ready,
  to_regclass('public.canvas_connections') is not null as canvas_refresh_ready,
  to_regprocedure('public.pace_submit_feedback(uuid,text,text,text)') is not null as feedback_ready,
  exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'appearance'
  ) as appearance_ready;
```

4. For each result that says `false`, open the corresponding file below, click **Raw**, and copy its SQL. Replace the diagnostic in the SQL editor with one file at a time and click **Run**. If a file starts with a standalone `begin;` and ends with a standalone `commit;`, leave out those two outer lines when pasting into Lovable. Keep the SQL inside function bodies as written. If any file gives an error, stop there and inspect the error before running the next file.

| Result | File to run if missing |
| --- | --- |
| `study_spaces_ready` | [0006_shared_study_spaces.sql](../drizzle/migrations/0006_shared_study_spaces.sql) |
| `canvas_import_ready` | [0012_canvas_import.sql](../drizzle/migrations/0012_canvas_import.sql) |
| `canvas_refresh_ready` | [0013_canvas_connections.sql](../drizzle/migrations/0013_canvas_connections.sql) |
| `feedback_ready` | [0015_feedback.sql](../drizzle/migrations/0015_feedback.sql) |
| `appearance_ready` | [0016_appearance.sql](../drizzle/migrations/0016_appearance.sql) |

5. Run the diagnostic again. Then open **Preview** in Lovable’s editor and sign in to Pace. Open **Feedback**, send a test message, and verify it appears in **More → Database → feedback_submissions**. In **Settings → Appearance**, choose an accent and return to Dashboard. Open Settings again and confirm the color is still there. Settings also offers **Save now**, **Restore last saved**, and **Reset to defaults**. Reloading or closing the page queues unfinished settings locally for the next time you open Pace in that browser.

The Git branch and the live database have separate state. The newer files above are present in Git but absent from the current Drizzle migration journal. Running the files directly in **SQL editor** updates the database without adding manual runs to Lovable’s migration history. [Lovable SQL editor and migration history](https://docs.lovable.dev/features/database#run-sql-queries)

Saved captures now live inside Dashboard Quick Add. Their optional database storage comes from [0007_private_library.sql](../drizzle/migrations/0007_private_library.sql). Apply it only if the storage is missing and you want to enable saving draft text. The Knowledge Library is paused in the app. Existing library data and attachments are retained.

## Enable Canvas in the existing Lovable project

1. Apply migrations `0012` and `0013` using the checks above.
2. In **More → Secrets**, check these values. Keep any existing encryption key so previously saved tokens can still be opened.

   | Secret | Value |
   | --- | --- |
   | `PACE_CANVAS_BASE_URL` | The approved HTTPS Canvas origin, with no path |
   | `PACE_CANVAS_TOKEN_KEY` | If missing, generate a private value with `openssl rand -base64 32` |
   | `PACE_CANVAS_SYNC_CRON_SECRET` | If missing, generate a separate private value with `openssl rand -hex 32` |

   You can run those commands on any computer with OpenSSL. The secrets live in Lovable, where the scheduled refresh runs.

3. Paste this instruction into the **Lovable project chat**. Add the generated values through **Secrets**.

   > Deploy the existing `canvas-preview` Supabase Edge Function from `supabase/functions/canvas-preview/`, including its local helper files, to this Pace project's existing backend. Use its settings in `supabase/config.toml`. Create or update one hourly server-side Canvas sync workflow. Its step should POST to the existing backend’s `/functions/v1/canvas-preview?scheduled=1` endpoint with the `x-pace-cron-secret` header set to the server secret `PACE_CANVAS_SYNC_CRON_SECRET`. Treat a non-202 response as a failed run. Use the same deployed Edge Function as the Pace frontend.

   The deployed function should appear in **More → Database → Manage → Edge functions**. The workflow should appear in **More → Workflows**. For an existing Lovable Job, keep one scheduler and use the existing authenticated `/api/jobs/canvas-sync` route. Its private Canvas secret must be available in both the app server and Edge Function. [Lovable Workflows](https://docs.lovable.dev/features/workflows) · [Lovable Edge Functions](https://docs.lovable.dev/features/edge-functions)
4. Open the Pace preview and sign in. Go to **Study tools → Import from Canvas**, enter a short-lived, school-approved Canvas token directly in Pace, leave automatic refresh checked, and choose **Connect and fetch**. In schools that allow tokens, Canvas shows **Account → Settings → Approved Integrations → New Access Token**. A school that requires OAuth must approve the integration before its users can connect.
5. If you created a Workflow, choose **Publish** after the preview works. Lovable runs Workflow schedules on published builds. Note **Last fetched** and **Next eligible refresh**. Close Pace and leave it closed until the first hourly workflow run after the eligible time. On reopening, confirm that **Last fetched** advanced before clicking **Refresh now**. Review the matching run in **More → Workflows**. A `202` means the Edge Function accepted the run, while a newer timestamp confirms this connection refreshed.

The six-hour interval starts at the last successful fetch. The hourly schedule picks up eligible connections, so one connection usually refreshes within about seven hours. The preview includes up to 12 active courses and 300 unsubmitted assignments per course. **Disconnect** clears the stored token and preview. Pace only creates tasks after you confirm an import. Existing tasks retain their edits. Scheduled runs consume Lovable Cloud credits.

## Quick Add and the cloud model

The Dashboard uses the managed Lovable AI Gateway for **Review drafts** when available. Browser drafting is the fallback. When supported by Chrome, **Use on-device AI instead** drafts on the current device. Quick Add asks for review before saving tasks. Keep private information out of cloud captures. [Lovable AI usage and pricing](https://docs.lovable.dev/features/ai#usage-and-pricing)

## Use Quick Add

Write separate tasks on individual lines. For example:

```text
Physics lab due Friday at 5 pm, work on it Thursday for 45 minutes, high priority
Review calculus every Monday and Wednesday until December 30 for 1 hour
```

Review the titles, courses, deadlines, work dates, durations, and repeat settings before choosing **Add tasks**. For existing tasks, type `edit physics lab`, `delete physics lab`, or `mark physics lab complete` and select the matching task. Chrome devices with built-in AI support can download their model and choose **Use on-device AI**.
