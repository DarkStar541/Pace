// A separate Worker without static assets receives Access identity directly.
// It verifies the owner-to-D1 mapping before changing the live app's backend.
const WORKSPACE_COUNTS = `
  SELECT
    (SELECT COUNT(*) FROM profiles WHERE id = ?1) AS profiles,
    (SELECT COUNT(*) FROM courses WHERE user_id = ?1) AS courses,
    (SELECT COUNT(*) FROM projects WHERE user_id = ?1) AS projects,
    (SELECT COUNT(*) FROM milestones WHERE user_id = ?1) AS milestones,
    (SELECT COUNT(*) FROM tasks WHERE user_id = ?1) AS tasks,
    (SELECT COUNT(*) FROM subtasks WHERE user_id = ?1) AS subtasks,
    (SELECT COUNT(*) FROM focus_sessions WHERE user_id = ?1) AS focus_sessions
`;

function json(data, status) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

export default {
  async fetch(request, env, ctx) {
    if (new URL(request.url).pathname !== "/migration-check") {
      return json({ error: "Not found" }, 404);
    }
    if (request.method !== "GET") {
      return json({ error: "Method not allowed" }, 405);
    }
    // Use Cloudflare's runtime-authenticated identity, never client-supplied
    // email or user ID headers. Bind approval to this Access application.
    if (!env.PACE_ACCESS_AUD || !env.PACE_OWNER_EMAIL || !env.PACE_OWNER_ID || !env.PACE_DB) {
      return json({ error: "Migration check is not configured" }, 503);
    }
    if (ctx.access?.aud !== env.PACE_ACCESS_AUD) {
      return json({ error: "Access sign-in required" }, 403);
    }
    try {
      const identity = await ctx.access.getIdentity();
      if (identity?.email?.toLowerCase() !== env.PACE_OWNER_EMAIL.toLowerCase()) {
        return json({ error: "Access denied" }, 403);
      }
      const counts = await env.PACE_DB.prepare(WORKSPACE_COUNTS).bind(env.PACE_OWNER_ID).first();
      if (counts?.profiles !== 1) {
        return json({ error: "Owner profile has not been imported" }, 409);
      }
      return json({ counts }, 200);
    } catch {
      return json({ error: "Could not verify the workspace" }, 503);
    }
  },
};
