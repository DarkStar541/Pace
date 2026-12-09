import { createFileRoute, Link } from "@tanstack/react-router";
import { CaptureInbox } from "@/components/capture-inbox";
import { LibraryEntries } from "@/components/library-entries";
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
            Capture tasks, plan your work, and keep resources close.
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
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <CaptureInbox />
        <div className="space-y-4">
          <StudyPlan />
          <section className="page-section p-4 sm:p-5">
            <h2 className="mb-2 text-lg font-semibold">Knowledge library</h2>
            <LibraryEntries />
          </section>
        </div>
      </div>
    </div>
  );
}
