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
  to_regprocedure('public.pace_consume_canvas_job(uuid)') is not null as canvas_scheduler_ready,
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
| `canvas_scheduler_ready` | [0018_canvas_scheduler.sql](../drizzle/migrations/0018_canvas_scheduler.sql) |
| `feedback_ready` | [0015_feedback.sql](../drizzle/migrations/0015_feedback.sql) |
| `appearance_ready` | [0016_appearance.sql](../drizzle/migrations/0016_appearance.sql) |

5. Run the diagnostic again. Then open **Preview** in Lovable’s editor and sign in to Pace. Open **Feedback**, send a test message, and verify it appears in **More → Database → feedback_submissions**. In **Settings → Appearance**, choose an accent and return to Dashboard. Open Settings again and confirm the color is still there. Settings also offers **Save now**, **Restore last saved**, and **Reset to defaults**. Reloading or closing the page queues unfinished settings locally for the next time you open Pace in that browser.

The Git branch and the live database have separate state. The newer files above are present in Git but absent from the current Drizzle migration journal. Running the files directly in **SQL editor** updates the database without adding manual runs to Lovable’s migration history. [Lovable SQL editor and migration history](https://docs.lovable.dev/features/database#run-sql-queries)

Saved captures now live inside Dashboard Quick Add. Their optional database storage comes from [0007_private_library.sql](../drizzle/migrations/0007_private_library.sql). Apply it only if the storage is missing and you want to enable saving draft text. The Knowledge Library is paused in the app. Existing library data and attachments are retained.

## Set up background Canvas refresh on a Mac

Pace's published server runs the refresh for Windows and Mac users, even when their computers are off. This setup uses the existing Lovable project and database. Publishing the branch and running SQL do not use AI build credits.

1. In Lovable, [run the database check above](#apply-the-database-files-in-lovable). If any of `canvas_import_ready`, `canvas_refresh_ready`, or `canvas_scheduler_ready` says `false`, run its matching SQL file in that order. Open each file, click **Raw**, copy it, and paste it into **More → Database → Manage → SQL editor**.
2. In **More → Secrets**, add any missing values. Keep the existing token key so saved connections can still be opened.
   - `PACE_CANVAS_BASE_URL` is the school’s Canvas address, such as `https://school.instructure.com`. Use just the base address.
   - For `PACE_CANVAS_TOKEN_KEY`, press **Command + Space**, type **Terminal**, and press **Return**. Run `openssl rand -base64 32 | pbcopy`. Paste the copied value into the secret’s value box and save.
3. When Lovable has synced the latest GitHub edits branch, click **Publish**. The Canvas preview and refresh now use Pace's published server routes.
4. Back in **SQL editor**, copy and run [schedule-canvas-refresh.sql](../scripts/schedule-canvas-refresh.sql). It creates one hourly check at five minutes past the hour and returns its job ID. The SQL uses Pace's canonical published address, `https://paces.lovable.app`. A deployment using a different public address should update the URL before running the SQL.
5. In Canvas, create a school-approved access token from **Account → Settings → Approved Integrations → New Access Token** if your school permits tokens. In the published Pace app, go to **Study tools → Import from Canvas**, paste the token, leave **Fetch automatically every six hours** checked, and click **Connect and fetch**.
6. Write down **Last fetched** and close Pace. Reopen it after the first hourly check following **Next eligible refresh**, usually within about seven hours. A newer **Last fetched** before you click **Refresh now** confirms the server refreshed your saved preview while Pace was closed.

If Pace already has a Lovable Workflow or Job for Canvas, use one hourly scheduler. A legacy Lovable Job can still call the authenticated `/api/jobs/canvas-sync` route. The legacy Edge Function remains available for earlier app versions.

The six-hour interval starts at the last successful fetch. The preview includes up to 12 active courses and 300 unsubmitted assignments per course. **Disconnect** clears the stored token and preview. Pace creates tasks after you confirm an import, and existing tasks retain their edits. Background runs use Lovable Cloud resources. [Lovable’s supported database extensions](https://docs.lovable.dev/features/database#supported-postgresql-extensions)

Canvas API permissions come from the Canvas account that created the token. If a connection fails, uncheck automatic refresh and click **Load courses** to check Canvas access without saving the token. If Canvas rejects the token, check the school address shown in the error and use the full token copied from Canvas. If Canvas denies access to the course list, ask the school's Canvas administrator about API permissions. Pace can keep refreshing courses it can read when Canvas restricts assignments in an individual course.

## Quick Add and the cloud model

The Dashboard uses the managed Lovable AI Gateway for **Review drafts** when available. Browser drafting is the fallback. When supported by Chrome, **Use on-device AI instead** drafts on the current device. Quick Add asks for review before saving tasks. Keep private information out of cloud captures. [Lovable AI usage and pricing](https://docs.lovable.dev/features/ai#usage-and-pricing)

## Use Quick Add

Write separate tasks on individual lines. For example:

```text
Physics lab due Friday at 5 pm, work on it Thursday for 45 minutes, high priority
Review calculus every Monday and Wednesday until December 30 for 1 hour
```

Review the titles, courses, deadlines, work dates, durations, and repeat settings before choosing **Add tasks**. For existing tasks, type `edit physics lab`, `delete physics lab`, or `mark physics lab complete` and select the matching task. Chrome devices with built-in AI support can download their model and choose **Use on-device AI**.
