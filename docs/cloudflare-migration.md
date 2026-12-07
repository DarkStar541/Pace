# Pace migration to Cloudflare

## Workers hosting preview

The existing `pace` Worker pulls `migration/cloudflare-staging` from GitHub. Its build command is `bun run build` and its deploy command is `npx wrangler deploy`. With Cloudflare's `WORKERS_CI=1` environment variable, Nitro generates the Wrangler config for the `pace` Worker and includes the existing frontend assets.

The Worker uses its `workers.dev` address and connects to the existing Lovable backend. Both hosts share the same accounts and planner records during the hosting migration. Add the exact Worker origin to the authentication provider's allowed redirect URLs while keeping the current Lovable URLs. Verify existing email and OAuth accounts, reset emails, application features and AI Quick Add before directing testers to the Worker. A successful Worker deploy does not move the backend or data to D1.

## Pages alpha hosting

Deploy the existing TanStack Start application using Cloudflare Pages Git integration. Use a separate Pages project with `migration/cloudflare-staging` as its production branch for this proof of deployment. That branch serves the alpha project’s free `pages.dev` address. Limit branch builds to the intended branch, and keep the existing Lovable site serving current users.

| Pages setting | Value |
| --- | --- |
| Repository | `DarkStar541/Pace` |
| Build command | `bun install --frozen-lockfile && npm run build` |
| Build output directory | `dist` |
| Build environment | `SKIP_DEPENDENCY_INSTALL=true`, `NODE_VERSION=22`, `BUN_VERSION=1.4.5` |
| Pages Functions compatibility | Enable `nodejs_compat` and use a compatibility date of December 4, 2026 or later |
| Application configuration | Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for an isolated backend before testing sign-up or writes |

Cloudflare sets `CF_PAGES=1` and Nitro generates the Pages SSR Worker and asset routing. This retains server rendering and direct navigation to application URLs. Keep credentials such as service-role keys, provider secrets and exports out of the public repository, build output and browser variables.

The current checked-in environment points to the live Lovable backend. A hosting-only preview can render public routes with the existing configuration. Treat its signed-in functionality as production until both build-time and runtime Supabase settings point to the isolated backend. The Vite values are embedded at build time and must be set before building.

## Data and identity

1. In Lovable, request a full database export from **More → Database → Manage → Settings → Export project data**. Inventory **More → Storage** separately. The repository has no attachment feature, so decide what to move based on the actual bucket inventory. Store the export in a private, encrypted location. It contains account password hashes and application records.
2. Rehearse restoring authentication to a separate Supabase project. Keep IDs, password hashes and provider identity mappings. Reconfigure Google OAuth, confirmation and password-reset redirects and email delivery. Verify how accounts created exclusively with **Continue with Lovable** can retain access to their original IDs. Keep the existing sign-in path available until the affected accounts can sign in and open their data. Sessions may require signing in again.
3. Import application records into a separate D1 database. The initial schema is in `cloudflare/d1/migrations`. Import profiles, courses, projects, milestones, tasks, subtasks and focus sessions in that order. Check live schema and source counts against the export before transforming it. Preserve UUIDs, date-only values and relationships. Convert booleans to SQLite integers, arrays and JSON to JSON text, and timestamps to a consistent UTC format. Resolve missing profiles or ownership conflicts before cutover. Compare counts, IDs and representative restored records and run a foreign-key check.
4. Route application data through Cloudflare Workers with a D1 binding. Keep Supabase Auth as the credential authority. Verify the token against the new auth project and derive the owner ID server-side. Scope reads and writes to that ID, bind SQL parameters, reject client-supplied ownership changes, and enforce related-record ownership in D1. PostgreSQL row-level security does not travel with the export. Cover direct writes in task edits, board drag, course activity and focus history in addition to the shared data layer.
5. Move AI Quick Add to the Worker after data access is available. Preserve proposal validation, review-before-save and server-side rate limiting. The current function uses Gemini with a server-only key. Confirm the existing model and quota before changing providers.
6. Keep staging separate from live data. After regression testing, schedule a source write pause and perform a final export, import and comparison before moving traffic. Retain the previous build and backend. If new data has been written after cutover, reconcile it before reverting data sources. Only retire the previous deployment after a verified backup and restore.

### Convert a Lovable backup on the Chromebook

With PostgreSQL server and client tools installed in Chromebook Linux, run the archive converter from the checkout:

```sh
mkdir -m 700 -p "$HOME/pace-private"
PATH="/usr/lib/postgresql/17/bin:$PATH" bash cloudflare/d1/prepare-backup.sh   "$HOME/paces_261207.backup" "$HOME/pace-private/workspace-d1.sql"
```

Use the bin directory for your installed PostgreSQL major version. The converter restores the seven application tables into a temporary PostgreSQL instance listening only on a private local socket. It skips all authentication tables and password hashes. It validates the records and generates a private SQL import without contacting the live site.

### Prepare the app-only D1 import from an existing PostgreSQL restore

Run this after the private PostgreSQL restore. Use a protected directory outside the checkout. Set PostgreSQL connection settings through a private connection profile or password file. Keep the raw account export separate.

```sh
umask 077
psql -X -qAt -v ON_ERROR_STOP=1 -f cloudflare/d1/export-workspace.sql > "$PACE_PRIVATE_DIR/workspace.jsonl"
python3 cloudflare/d1/prepare-import.py "$PACE_PRIVATE_DIR/workspace.jsonl" "$PACE_PRIVATE_DIR/workspace-d1.sql"
```

The converter checks the source columns and relationships against the staged schema and prints table counts. Use a new staging D1 database with the workspace migration applied for the initial import. Before enabling writes in staging, export its full schema and data and compare the result to the prepared import.

```sh
npx wrangler d1 export pace-staging --remote --output "$PACE_PRIVATE_DIR/workspace-d1-verified.sql"
python3 cloudflare/d1/verify-import.py "$PACE_PRIVATE_DIR/workspace-d1.sql" "$PACE_PRIVATE_DIR/workspace-d1-verified.sql"
```

Use the configured staging database name in the export command. A match verifies the application records, including their IDs and ownership, against the prepared import. Verify sign-in, permissions, and the app's read/write paths separately. The SQL files contain private records, so keep them outside the repository.

## Chromebook storage

The alpha runs on Pages, Workers, D1 and cloud authentication. It can run while the Chromebook is asleep, disconnected or powered off. The free Pages hostname serves the website. A named Tunnel with a stable published hostname requires a domain managed by Cloudflare, so the alpha can defer the tunnel. Cloudflare’s temporary tunnels are for testing.

When storage is needed, enable **Settings → About ChromeOS → Developers → Linux development environment**. In Terminal run `dpkg --print-architecture` and `df -h "$PWD"` and share the architecture and available space. Install the matching official `cloudflared` package and run the file service on loopback inside Linux. If you use an external SSD, share only its dedicated data folder with Linux. Verify permissions, write access, restart behavior and disk space before relying on it. Linux can stop during suspend or shutdown. Test sleep, Wi-Fi loss, Linux restart and a disconnected SSD.

Keep files and stable object IDs separate from the planner records. The Worker should check session and metadata ownership before streaming via an Access service token to the Tunnel. Keep the service token server-side, disable directory listing, and return a temporary-unavailable response for local-only files when the device is offline. Keep the upload request below the Cloudflare Free plan’s 100 MB request limit, or verify a resumable chunked workflow for larger files. Keep a second encrypted copy of local files, and test restores. D1 Free Time Travel covers seven days. Export independently of Time Travel. Private R2 can cover selected critical files and backups if its billing and usage limits work for the project.

## Release verification

- Public landing, direct links and reloads, existing themes and mobile layouts.
- Existing email and Google accounts, any Lovable-only accounts, new sign-up, confirmation, reset, refresh, sign-out and account switching.
- Dashboard preferences, course and project editing, milestones, tasks and subtasks, list and board moves, calendar, timezones and dual dates, recurrence completion and skip, focus sessions, insights and settings, AI Quick Add.
- Two distinct test accounts, permission denial across accounts, invalid and expired sessions, and relationship integrity after edits and deletes.
- If storage is active, upload and download checks, owner-only access, file sizes, restored checksums, and the unaffected planner with the Chromebook powered off.
- Source-to-target counts and backup restoration into a separate environment before switching traffic.

## Verified free-tier limits

| Service | Relevant limit |
| --- | --- |
| Pages Free | 500 builds per month, 25 MiB per deployed asset |
| Workers Free | 100,000 requests per day, 10 ms CPU per HTTP invocation |
| D1 Free | 500 MB per database, 5 GB total, 5 million rows read and 100,000 rows written per day |
| R2 Standard | 10 GB-month, 1 million Class A operations and 10 million Class B operations per month included. Usage beyond those allowances is billable. |

The `pages.dev` alpha needs no domain purchase. Domain registration or renewal may add a fee once a stable Tunnel hostname is needed. Verify auth email and AI provider usage separately. No paid services are required for the hosting smoke test.

- [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/) · [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) · [R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- [Cloudflare Tunnel prerequisites](https://developers.cloudflare.com/tunnel/get-started/) · [ChromeOS Linux setup](https://support.google.com/chromebook/answer/9145439) · [Lovable export and external deployment](https://docs.lovable.dev/tips-tricks/external-deployment-hosting)

## Private Cloudflare-native alpha

For a private alpha with one owner, use Cloudflare Access with an email allow rule. Access can protect a `workers.dev` hostname without buying a domain. A one-time email PIN can replace the old password for this alpha. Preserve the existing Pace profile UUID so all imported tasks and other records remain linked to the same workspace. Leave the current deployment in service during this check.

Use `cloudflare/native/worker.mjs` as the entry point of a separate Worker without a static assets binding. Protect that Worker with its own Cloudflare Access application and allow only the intended owner. Bind the imported staging database as `PACE_DB` and set `PACE_ACCESS_AUD` to the Access application audience. Set `PACE_OWNER_EMAIL` to the email in the Access allow rule and `PACE_OWNER_ID` to the existing profile UUID from the restored data. Configure these values in Cloudflare rather than in GitHub. After signing in through Access, open `/migration-check` on that Worker and compare the owner counts to the restored workspace. Verify that other accounts are denied. This endpoint is a migration check. The frontend still needs its D1 read and write paths before switching over.

Cloudflare's static assets router does not forward `ctx.access` to the app Worker. Use the documented signed Access JWT verification path for the main app when connecting it to D1.

- [Cloudflare Access for Workers](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)
- [Cloudflare Access JWT validation](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)
