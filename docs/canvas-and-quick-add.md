# Canvas import and Quick Add

Use the `design/neutral-apple-inspired` branch in Lovable’s GitHub settings.

## Apply the database files in Lovable

1. Open the existing Pace project. In its GitHub settings, use the branch picker to select `design/neutral-apple-inspired`.
2. Open **More → Database → Manage → SQL editor**. For an external Supabase backend, use the **SQL Editor** inside the existing connected Supabase project instead.
3. Paste this diagnostic into the editor and click **Run**. It only checks what already exists.

```sql
select
  to_regclass('public.study_spaces') is not null as study_spaces_ready,
  to_regprocedure('public.pace_study_member_names(uuid)') is not null as study_member_names_ready,
  to_regprocedure('public.pace_import_canvas_course(text,jsonb,jsonb,uuid)') is not null as canvas_import_ready,
  (to_regclass('public.canvas_connections') is not null and
    to_regprocedure('public.pace_claim_canvas_refresh(text,uuid)') is not null) as canvas_refresh_ready,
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
| `study_member_names_ready` | [0017_study_member_names.sql](../drizzle/migrations/0017_study_member_names.sql) |
| `canvas_import_ready` | [0012_canvas_import.sql](../drizzle/migrations/0012_canvas_import.sql) |
| `canvas_refresh_ready` | [0013_canvas_connections.sql](../drizzle/migrations/0013_canvas_connections.sql) |
| `feedback_ready` | [0015_feedback.sql](../drizzle/migrations/0015_feedback.sql) |
| `appearance_ready` | [0016_appearance.sql](../drizzle/migrations/0016_appearance.sql) |

5. Run the diagnostic again. Then open **Preview** in Lovable’s editor and sign in to Pace. Open **Feedback**, send a test message, and verify it appears in **More → Database → feedback_submissions**. In **Settings → Appearance**, choose an accent and return to Dashboard. Open Settings again and confirm the color is still there. Settings also offers **Save now**, **Restore last saved**, and **Reset to defaults**. Reloading or closing the page queues unfinished settings locally for the next time you open Pace in that browser.

The Git branch and the live database have separate state. The newer files above are present in Git but absent from the current Drizzle migration journal. Running the files directly in **SQL editor** updates the database without adding manual runs to Lovable’s migration history. [Lovable SQL editor and migration history](https://docs.lovable.dev/features/database#run-sql-queries)

Saved captures now live inside Dashboard Quick Add. Their optional database storage comes from [0007_private_library.sql](../drizzle/migrations/0007_private_library.sql). Apply it only if the storage is missing and you want to enable saving draft text. The Knowledge Library is paused in the app. Existing library data and attachments are retained.

## Set up background Canvas refresh on a Mac

Your Mac is just for setup. Lovable runs the hourly check in the cloud for both Windows and Mac users, even when their computers are off. Use your existing Pace project and database.

1. In Lovable, [run the database check above](#apply-the-database-files-in-lovable). If `canvas_import_ready` or `canvas_refresh_ready` says `false`, run the matching SQL file. Run `0012` before `0013` if you need both.
2. In Lovable, open **More → Secrets**. Add any missing entries. Keep existing secret values, especially the token key, so saved connections can still be opened.
   - `PACE_CANVAS_BASE_URL` is the school’s Canvas URL, such as `https://school.instructure.com`. Use just the base address.
   - For `PACE_CANVAS_TOKEN_KEY`, press **Command + Space**, type **Terminal**, and press **Return**. Paste `openssl rand -base64 32 | pbcopy` and press **Return**. It copies a private value without printing it. Switch to Lovable and paste it into the value box for this secret, then save.
   - For `PACE_CANVAS_SYNC_CRON_SECRET`, go back to Terminal and run `openssl rand -hex 32 | pbcopy`. Paste that second value into its own box in Lovable and save.
3. Paste this instruction into the **Lovable project chat**. Put actual secret values only in **Secrets**.

   > Deploy the existing `canvas-preview` Supabase Edge Function from `supabase/functions/canvas-preview/`, including its local helper files, to this Pace project's existing backend. Use its settings in `supabase/config.toml`. Create or update one hourly server-side Canvas sync workflow. Its step should POST to the existing backend’s `/functions/v1/canvas-preview?scheduled=1` endpoint with the `x-pace-cron-secret` header set to the server secret `PACE_CANVAS_SYNC_CRON_SECRET`. Treat a non-202 response as a failed run. Use the same deployed Edge Function as the Pace frontend.

   Find `canvas-preview` in **More → Database → Manage → Edge functions**. Find the hourly schedule in **More → Workflows → Workflow definitions**. If you still see “Ask your Pace admin to deploy the Canvas preview function,” check that `canvas-preview` was deployed to the same backend your Pace project uses, then choose **Check deployment** in Pace. [Lovable Workflows](https://docs.lovable.dev/features/workflows) · [Lovable Edge Functions](https://docs.lovable.dev/features/edge-functions)
4. Open Canvas. If your school allows personal access tokens, go to **Account → Settings → Approved Integrations → New Access Token**. Create a short-lived token. Open the Pace preview, sign in, and go to **Study tools → Import from Canvas**. Paste your token into Pace, leave **Fetch automatically every six hours** checked, and click **Connect and fetch**. If Canvas hides the token button, ask your school’s Canvas administrator what access is permitted.
5. Once the course preview works, click **Publish** in Lovable to start the schedule. Write down the time next to **Last fetched** on the Canvas page and close Pace. Come back after the next hourly workflow run following **Next eligible refresh**, usually within about seven hours. Look for a newer **Last fetched** before clicking **Refresh now**. In **More → Workflows**, a run marked **Schedule** shows that Lovable started the check. An HTTP `202` means the function accepted the check. A newer **Last fetched** confirms your account refreshed successfully.

The six-hour interval starts at the last successful fetch. The hourly schedule picks up eligible connections, so one connection usually refreshes within about seven hours. The preview includes up to 12 active courses and 300 unsubmitted assignments per course. **Disconnect** clears the stored token and preview. Pace only creates tasks after you confirm an import. Existing tasks retain their edits. Scheduled runs consume Lovable Cloud credits.

If the project already uses a legacy Lovable Job, keep one scheduler. The legacy job can call the existing `/api/jobs/canvas-sync` route. Its private Canvas secret must be available to the app server and Edge Function.

## Quick Add and the cloud model

The Dashboard uses the managed Lovable AI Gateway for **Review drafts** when available. Browser drafting is the fallback. When supported by Chrome, **Use on-device AI instead** drafts on the current device. Quick Add asks for review before saving tasks. Keep private information out of cloud captures. [Lovable AI usage and pricing](https://docs.lovable.dev/features/ai#usage-and-pricing)

## Use Quick Add

Write separate tasks on individual lines. For example:

```text
Physics lab due Friday at 5 pm, work on it Thursday for 45 minutes, high priority
Review calculus every Monday and Wednesday until December 30 for 1 hour
```

Review the titles, courses, deadlines, work dates, durations, and repeat settings before choosing **Add tasks**. For existing tasks, type `edit physics lab`, `delete physics lab`, or `mark physics lab complete` and select the matching task. Chrome devices with built-in AI support can download their model and choose **Use on-device AI**.
