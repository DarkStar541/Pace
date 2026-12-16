import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const aiTaskDrafts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z.object({ text: z.string().trim().min(1).max(1500), today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = Date.now();
    const quota = await supabaseAdmin.rpc("consume_ai_quick_add_quota", {
      p_user_id: context.userId,
      p_window_start: new Date(Math.floor(now / 60_000) * 60_000).toISOString(),
      p_limit: 10,
    });
    if (quota.error) return { drafts: "", error: "AI is temporarily unavailable." };
    if (!quota.data) return { drafts: "", error: "You've hit the AI limit. Try again in a minute." };
    const [courses, profile] = await Promise.all([
      context.supabase.from("courses").select("name,code,aliases").eq("archived", false).limit(100),
      context.supabase.from("profiles").select("timezone,default_priority,default_duration_minutes").eq("id", context.userId).maybeSingle(),
    ]);
    try {
      const { draftTasksWithAI } = await import("./ai-drafts.server");
      const drafts = await draftTasksWithAI({
        text: data.text,
        today: data.today,
        timeZone: profile.data?.timezone || "UTC",
        courses: courses.data ?? [],
        defaults: {
          priority: profile.data?.default_priority ?? "medium",
          estimatedMinutes: profile.data?.default_duration_minutes ?? 60,
        },
      });
      return { drafts: JSON.stringify(drafts), error: null };
    } catch {
      // Provider errors can contain private capture text.
      console.error("AI quick add failed");
      return { drafts: "", error: "AI couldn't read that capture." };
    }
  });
