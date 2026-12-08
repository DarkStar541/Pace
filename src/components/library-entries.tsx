import { useProfile } from "@/lib/db";
import { useQuery } from "@tanstack/react-query";
import { useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { httpLink, libraryQuery, resultData, useStudyMutation } from "@/lib/study-tools";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { QueryState } from "@/components/query-state";
import type { Database } from "@/integrations/supabase/types";

type Entry = Database["public"]["Tables"]["library_entries"]["Row"];
const BUCKET = "pace-library";
const fileTypes = ["application/pdf", "text/plain", "image/png", "image/jpeg", "image/webp"];
const EMPTY = { title: "", notes: "", url: "" };

export function LibraryEntries({ courseId }: { courseId?: string }) {
  const entries = useQuery(libraryQuery);
  const { data: profile } = useProfile();
  const [file, setFile] = useState<File>();
  const fileInput = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(EMPTY);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [filter, setFilter] = useState("");
  const inputId = useId();
  const save = useStudyMutation(
    libraryQuery.queryKey,
    async (row: {
      id?: string | undefined;
      title: string;
      notes: string;
      url: string | null;
      attachment?: File | undefined;
    }) => {
      const { id, attachment, ...content } = row;
      if (id)
        return resultData(await supabase.from("library_entries").update(content).eq("id", id));
      let path: string | null = null;
      if (attachment) {
        if (!profile) throw new Error("Sign in before uploading a resource.");
        if (!fileTypes.includes(attachment.type) || attachment.size > 10 * 1024 * 1024)
          throw new Error("Choose a PDF, text file, PNG, JPEG, or WebP under 10 MB.");
        path = `${profile.id}/${crypto.randomUUID()}`;
        resultData(
          await supabase.storage
            .from(BUCKET)
            .upload(path, attachment, { contentType: attachment.type, upsert: false }),
        );
      }
      try {
        return resultData(
          await supabase.from("library_entries").insert({
            ...content,
            course_id: courseId ?? null,
            file_path: path,
            file_name: attachment?.name.slice(0, 200) ?? null,
          }),
        );
      } catch (error) {
        if (path) await supabase.storage.from(BUCKET).remove([path]);
        throw error;
      }
    },
  );
  const remove = useStudyMutation(libraryQuery.queryKey, async (entry: Entry) => {
    resultData(await supabase.from("library_entries").delete().eq("id", entry.id));
    if (entry.file_path) {
      const { error } = await supabase.storage.from(BUCKET).remove([entry.file_path]);
      if (error) toast.error("The entry was removed. Pace couldn’t clear the private file.");
    }
  });

  async function download(entry: Entry) {
    if (!entry.file_path || !entry.file_name) return;
    try {
      const blob = resultData(await supabase.storage.from(BUCKET).download(entry.file_path));
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = entry.file_name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t download this resource.");
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const url = draft.url.trim() ? httpLink(draft.url) : null;
    if (draft.url && !url) {
      toast.error("Use a valid http or https link.");
      return;
    }
    save.mutate(
      {
        id: editing?.id,
        title: draft.title.trim(),
        notes: draft.notes.trim(),
        url,
        attachment: editing ? undefined : file,
      },
      {
        onSuccess: () => {
          setEditing(null);
          setDraft(EMPTY);
          setFile(undefined);
          if (fileInput.current) fileInput.current.value = "";
          toast.success("Resource saved");
        },
      },
    );
  }

  if (entries.isLoading) return <QueryState loading loadingLabel="Loading resources…" />;
  if (entries.error)
    return <QueryState error={entries.error} onRetry={() => void entries.refetch()} />;
  const q = filter.trim().toLowerCase();
  const list = (entries.data ?? []).filter(
    (entry) =>
      (!courseId || entry.course_id === courseId) &&
      (!q || `${entry.title} ${entry.notes} ${entry.url ?? ""}`.toLowerCase().includes(q)),
  );

  return (
    <div className="space-y-3 p-2">
      <form onSubmit={submit} className="grid gap-2">
        <Label htmlFor={inputId}>{editing ? "Edit resource" : "Add a note, link, or file"}</Label>
        <Input
          id={inputId}
          placeholder="Title"
          required
          maxLength={200}
          value={draft.title}
          onChange={(event) => setDraft({ ...draft, title: event.target.value })}
        />
        <Input
          aria-label="Resource URL"
          placeholder="Link (optional)"
          type="url"
          maxLength={2000}
          value={draft.url}
          onChange={(event) => setDraft({ ...draft, url: event.target.value })}
        />
        <Textarea
          aria-label="Resource notes"
          placeholder="Notes (optional)"
          rows={2}
          maxLength={10000}
          value={draft.notes}
          onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
        />
        {!editing && (
          <label className="grid gap-1 text-xs text-muted-foreground">
            Private attachment (optional, up to 10 MB)
            <Input
              ref={fileInput}
              type="file"
              accept={fileTypes.join(",")}
              onChange={(event) => setFile(event.target.files?.[0])}
            />
          </label>
        )}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={!draft.title.trim() || save.isPending}>
            {editing ? "Save changes" : "Add resource"}
          </Button>
          {editing && (
            <Button
              size="sm"
              type="button"
              variant="outline"
              onClick={() => {
                setDraft(EMPTY);
                setEditing(null);
              }}
            >
              Cancel
            </Button>
          )}
        </div>
      </form>
      {(entries.data?.length ?? 0) > 0 && (
        <Input
          aria-label="Search resources"
          placeholder="Search resources"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        />
      )}
      {list.length ? (
        <ul className="divide-y divide-border">
          {list.map((entry) => {
            const url = entry.url ? httpLink(entry.url) : null;
            return (
              <li key={entry.id} className="space-y-2 py-3">
                {url ? (
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="break-words text-sm font-semibold text-primary underline"
                  >
                    {entry.title}
                  </a>
                ) : (
                  <p className="break-words text-sm font-semibold">{entry.title}</p>
                )}
                {entry.notes && (
                  <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
                    {entry.notes}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {entry.file_path && (
                    <Button size="sm" variant="outline" onClick={() => void download(entry)}>
                      Download file
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditing(entry);
                      setDraft({ title: entry.title, notes: entry.notes, url: entry.url ?? "" });
                      document.getElementById(inputId)?.focus();
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={remove.isPending}
                    onClick={() => {
                      if (window.confirm("Remove this resource?"))
                        remove.mutate(entry, {
                          onSuccess: () => {
                            if (editing?.id === entry.id) {
                              setEditing(null);
                              setDraft(EMPTY);
                            }
                          },
                        });
                    }}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          {filter ? "No matching resources." : "No resources saved."}
        </p>
      )}
    </div>
  );
}
