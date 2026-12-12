import { createFileRoute, Link } from "@tanstack/react-router";
import { StudyPlan } from "@/components/study-plan";

export const Route = createFileRoute("/_authenticated/study")({
  staticData: { sitemap: false },
  head: () => ({ meta: [{ title: "Study tools — Pace" }] }),
  component: StudyTools,
});

function StudyTools() {
  return (
    <div>
      <header className="page-intro mb-7 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1>Study tools</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Plan today’s work and see what’s coming up this week.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-sm font-medium text-primary underline-offset-4">
          <Link to="/canvas" className="underline">
            Import from Canvas
          </Link>
          <Link to="/spaces" className="underline">
            Study spaces
          </Link>
        </div>
      </header>
      <StudyPlan />
    </div>
  );
}
