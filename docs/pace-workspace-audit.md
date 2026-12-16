# Pace workspace audit

The baseline is commit `fcbb645` on `design/neutral-apple-inspired`. Both builds used the same dependencies, Node 24 and Vite 8.1.5. Figures are decimal kilobytes from the client production build.

| Asset | Before | After | Before gzip | After gzip |
| --- | ---: | ---: | ---: | ---: |
| Main stylesheet | 206.86 | 131.54 | 34.19 | 22.19 |
| Dashboard script | 37.66 | 32.77 | 12.46 | 11.30 |
| Entry script | 592.59 | 587.26 | 173.26 | 171.57 |

A local Node comparison ran the same four calculations on 1,000 synthetic tasks in America/Denver. The median of six runs for today’s progress, upcoming deadlines, calendar indexing and weekly workload fell from 595 ms to 22.5 ms. Both revisions returned the same four summary values. These measurements describe the calculation workload only. Page load also depends on rendering, network latency and database size.

## Findings and fixes

| Area | Finding and change |
| --- | --- |
| Editor | Late subtask responses could turn an untouched list into a deletion. The editor waits for the selected task’s steps and keeps field edits when they arrive. It compares against the list seen when editing began. Unchanged steps incur zero writes. Changed steps use one batch and explicit removals use a separate delete. Stable IDs allow retries. |
| Data access | A single default Supabase result could silently truncate a long history. Tasks, courses, projects, milestones, subtasks and focus queries use ordered pages with ID tie breakers and cancellation. Removing a parent refreshes related records affected by foreign keys. |
| Recurrence | The editor and board now use the same completion operation as list checkboxes. Calendar arithmetic replaces elapsed-hour calculations for selected weekdays. Projections advance to the requested date range before counting the projection limit. |
| Calendar and dashboard | Reuse time zone formatters and deadline groups, compute date boundaries once per list, and index imported events by day. Refresh dashboard totals when returning to a tab and as deadlines pass. Keep Quick Add pinned during customization. |
| Appearance | The old style selector always returned neutral. Removed unreachable layouts and their CSS. Kept the active color presets, live overrides, spacing, card shapes and account settings. Startup can read palette values independently of the editor’s validation schema. |
| Focus | Timer actions persist immediately and synchronize between tabs. Notifications schedule the end time instead of polling local storage every second. A delayed save uses the actual deadline and waits for linked tasks to load. Removed the unused older timer implementation. |
| Insights and courses | Read only the needed focus columns and time range. Reuse daily totals across period changes. Recent Courses now executes the access-time update and updates the cache. |
| Study spaces | Stale shared data and member names refresh on tab focus. Member load errors expose a retry. |
| Quick Add | Browser model availability checks no longer import the natural language parser. Cloud drafts skip redundant JSON conversion. Provider exceptions stay out of application logs. |
| Browser assets | A slow cache write no longer holds up the response. Static assets can load when Cache Storage is unavailable. The Safari build script checks Xcode selection and packages Pace icons. |

## Verification and remaining limits

- Run `npm test`, `npm run lint`, `node_modules/.bin/tsc --noEmit` and `npm run build`. The task editor regression test simulates a delayed response. Run `TZ=America/Denver npm test -- src/test/workspace-audit.test.ts` for the local spring clock change.
- The repository policy suite ran on disposable PostgreSQL 17. The additional batch retry check wrote the same four step IDs twice and verified four updated rows. No new database migration is required.
- Local Chromium used synthetic sessions and intercepted API requests. Feedback and appearance requests used the disposable database. The checks covered a lost feedback acknowledgement, appearance restore and autosave, account separation, and two-tab timer control. These checks do not establish live auth, external AI or school Canvas availability.
- The entry script still exceeds Vite’s 500 kB warning threshold. Workspace queries still assemble all fetched pages in memory. Measure real account sizes and route timings before adding server aggregation or virtual scrolling.
- Task edits, subtask changes and recurring completion remain separate database operations. Stable IDs help retries, but a connection loss can still leave a partial save. A single transactional database function would require a coordinated backend release.
- Safari packaging inputs were checked with a stub converter. Installation, signing and website filtering still require validation on macOS.
