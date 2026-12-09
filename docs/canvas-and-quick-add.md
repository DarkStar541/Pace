# Canvas import and Quick Add

## Enable Canvas on the existing Pace backend

1. Open the Lovable project connected to Pace. Apply the SQL in [0012_canvas_import.sql](../drizzle/migrations/0012_canvas_import.sql) to its existing Supabase database. The migration adds import references, a quota, and an authenticated import function.
2. Set the Edge Function secret `PACE_CANVAS_BASE_URL` to the school's HTTPS Canvas origin, for example `https://school.instructure.com`. Use the origin alone, as it appears before `/courses`. For a CLI-managed Supabase project, use `supabase secrets set PACE_CANVAS_BASE_URL=https://school.instructure.com --project-ref YOUR_PROJECT_REF`.
3. Deploy [canvas-preview](../supabase/functions/canvas-preview/index.ts) to that same backend. The function validates the Pace user itself via Supabase Auth. The configuration uses `verify_jwt = false` to support projects whose signing keys require this explicit check inside the function. The usual Supabase runtime credentials are already provided by the platform.
4. Open the branch preview or publish the latest version in Lovable. Sign in to Pace, then open **Study tools → Import from Canvas**.

Ask your school whether you can use a personal Canvas API token for Pace. If they approve it and Canvas shows **Account → Settings → Approved Integrations → New Access Token**, create a short-lived token. Enter it in the Pace import form and use **Load courses → Preview assignments**. Pick the assignments to import and either link an existing Pace course or create one. Disconnect when finished. If the school requires approved OAuth applications, ask the Canvas admin which integration is permitted. The existing .ics calendar import is available when the school provides a calendar export.

Pace reads active student courses and each selected course's unsubmitted assignments from the configured Canvas origin. Each preview shows up to 300 items. Pace saves only your selected assignment titles, deadlines, external identifiers, and course names and codes. Repeat imports skip assignments already present. Deadline updates or deletions in Canvas require manual changes to existing Pace tasks. The token stays in the import page's memory while connected and travels to Canvas via the edge function for read requests.

## Quick Add

Write tasks on separate lines. For example:

```text
Physics lab due Friday at 5 pm, work on it Thursday for 45 minutes, high priority
Review calculus every Monday and Wednesday until December 30 for 1 hour
```

Review the titles, courses, deadlines, work dates, durations and repeat settings, then select **Add tasks**. For an existing task, enter `edit physics lab`, `delete physics lab`, or `mark physics lab complete` and select the matching task.

Quick Add works without provider keys. Supported Chrome installations offer **Use on-device AI**. If Chrome needs the model, choose **Download on-device AI** to install it on that device. If the model request fails, the standard browser parser prepares the draft instead. Either path waits for confirmation before writing tasks.
