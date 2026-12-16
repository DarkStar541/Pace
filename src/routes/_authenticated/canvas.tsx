import { createFileRoute, Link } from "@tanstack/react-router";
import { CanvasImport } from "@/components/canvas-import";

export const Route = createFileRoute("/_authenticated/canvas")({
  staticData: { sitemap: false },
  head: () => ({ meta: [{ title: "Import from Canvas — Pace" }] }),
  component: CanvasPage,
});

function CanvasPage() {
  return (
    <div>
      <header className="page-intro mb-7 space-y-2">
        <Link to="/study" className="text-sm font-medium text-primary underline underline-offset-4">
          Study tools
        </Link>
        <h1>Import from Canvas</h1>
        <p className="text-sm text-muted-foreground">
          Preview active courses and bring unsubmitted assignments into Pace.
        </p>
      </header>
      <CanvasImport />
    </div>
  );
}
