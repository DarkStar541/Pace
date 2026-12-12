import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState, type FormEvent } from "react";
import { Send } from "lucide-react";
import { submitFeedback } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/_authenticated/feedback")({
  staticData: { sitemap: false },
  head: () => ({ meta: [{ title: "Feedback — Pace" }] }),
  component: FeedbackPage,
});

const categories = [
  ["feature", "Feature request"],
  ["improvement", "Improvement"],
  ["bug", "Bug report"],
  ["general", "General feedback"],
] as const;
type Fields = { category: string; title: string; description: string };
const empty: Fields = { category: "", title: "", description: "" };

function FeedbackPage() {
  const [fields, setFields] = useState(empty);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<{ message: string; error: boolean }>();
  const busy = useRef(false);
  const attempt = useRef<{ id: string; signature: string } | null>(null);

  function change(changes: Partial<Fields>) {
    setFields((old) => ({ ...old, ...changes }));
    setStatus(undefined);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    const { category, title, description } = {
      category: fields.category,
      title: fields.title.trim(),
      description: fields.description.trim(),
    };
    if (!categories.some(([key]) => key === category) || !title || !description) {
      setStatus({ error: true, message: "Choose a category and enter a title and description." });
      return;
    }
    const signature = JSON.stringify([category, title, description]);
    if (attempt.current?.signature !== signature) {
      attempt.current = { id: crypto.randomUUID(), signature };
    }
    busy.current = true;
    setPending(true);
    setStatus(undefined);
    try {
      await submitFeedback({
        p_submission_id: attempt.current.id,
        p_category: category,
        p_title: title,
        p_description: description,
      });
      attempt.current = null;
      setFields(empty);
      setStatus({
        error: false,
        message: "Your feedback was saved. Thanks for helping improve Pace.",
      });
    } catch (error) {
      setStatus({
        error: true,
        message: error instanceof Error ? error.message : "Couldn’t send feedback. Try again.",
      });
    } finally {
      setPending(false);
      busy.current = false;
    }
  }

  return (
    <div className="max-w-2xl">
      <header className="page-intro mb-7">
        <div className="space-y-2">
          <Link
            to="/settings"
            className="text-sm font-medium text-primary underline underline-offset-4"
          >
            Settings
          </Link>
          <h1>Feedback</h1>
          <p className="text-sm text-muted-foreground">
            Suggest an improvement, request a feature, or tell us what went wrong.
          </p>
        </div>
      </header>
      <form className="page-section space-y-4 p-4 sm:p-6" onSubmit={(event) => void submit(event)}>
        <fieldset className="grid gap-4" disabled={pending}>
          <label className="grid gap-1.5 text-sm font-medium">
            Category
            <select
              required
              aria-label="Category"
              value={fields.category}
              className="h-10 rounded-md border border-input bg-background px-3 text-foreground"
              onChange={(event) => change({ category: event.target.value })}
            >
              <option value="">Select a category</option>
              {categories.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Short title
            <Input
              required
              maxLength={120}
              value={fields.title}
              onChange={(event) => change({ title: event.target.value })}
            />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Description
            <Textarea
              required
              rows={6}
              maxLength={4000}
              value={fields.description}
              onChange={(event) => change({ description: event.target.value })}
            />
          </label>
        </fieldset>
        {status && (
          <p
            role={status.error ? "alert" : "status"}
            className={status.error ? "text-sm text-destructive" : "text-sm text-foreground"}
          >
            {status.message}
          </p>
        )}
        <Button type="submit" disabled={pending}>
          <Send aria-hidden="true" /> {pending ? "Sending…" : "Send feedback"}
        </Button>
      </form>
    </div>
  );
}
