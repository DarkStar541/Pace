import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useProfile } from "@/lib/db";
import {
  httpLink,
  missingStudySchema,
  resultData,
  spacesQuery,
  sharedQueryOptions,
  studyItemsQuery,
  useStudyMutation,
} from "@/lib/study-tools";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { HelpHint } from "@/components/help-hint";
import { QueryState } from "@/components/query-state";
import type { Database } from "@/integrations/supabase/types";

type Space = Database["public"]["Tables"]["study_spaces"]["Row"];
type Item = Database["public"]["Tables"]["study_items"]["Row"];

export const Route = createFileRoute("/_authenticated/spaces")({
  staticData: { sitemap: false },
  head: () => ({ meta: [{ title: "Study spaces — Pace" }] }),
  component: StudySpaces,
});

function StudySpaces() {
  const spaces = useQuery(spacesQuery);
  const { data: profile } = useProfile();
  const [selected, setSelected] = useState("");
  const [title, setTitle] = useState("");
  const [code, setCode] = useState("");
  const create = useStudyMutation(spacesQuery.queryKey, async (name: string) =>
    resultData(await supabase.rpc("pace_create_space", { p_title: name })),
  );
  const join = useStudyMutation(spacesQuery.queryKey, async (invite: string) =>
    resultData(await supabase.rpc("pace_join_space", { p_code: invite })),
  );
  const active = spaces.data?.find((space) => space.id === selected) ?? spaces.data?.[0];

  return (
    <div>
      <header className="page-intro mb-7">
        <h1>Study spaces</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Share assignments and links with people you invite. Items added here are visible to
          everyone in that space.
        </p>
      </header>
      {spaces.isLoading ? (
        <QueryState loading loadingLabel="Loading study spaces…" />
      ) : spaces.error ? (
        <SpaceLoadError error={spaces.error} onRetry={() => void spaces.refetch()} />
      ) : (
        <>
          <div className="mb-6 grid gap-3 md:grid-cols-2">
            <form
              className="page-section flex flex-wrap gap-2 p-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (title.trim())
                  create.mutate(title.trim(), {
                    onSuccess: (id) => {
                      setSelected(id);
                      setTitle("");
                    },
                  });
              }}
            >
              <Input
                className="min-w-0 flex-1"
                value={title}
                maxLength={100}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Study space name"
                aria-label="Study space name"
                required
              />
              <Button disabled={!title.trim() || create.isPending}>Create space</Button>
            </form>
            <form
              className="page-section flex flex-wrap gap-2 p-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (code.trim())
                  join.mutate(code.trim(), {
                    onSuccess: (id) => {
                      setSelected(id);
                      setCode("");
                    },
                  });
              }}
            >
              <Input
                className="min-w-0 flex-1"
                value={code}
                maxLength={40}
                onChange={(event) => setCode(event.target.value)}
                placeholder="Invite code"
                aria-label="Invite code"
                required
              />
              <div className="self-center">
                <HelpHint label="study space invite codes">
                  Ask a space owner for an invite code. Joining gives you access to the assignments
                  and resource links shared in that space.
                </HelpHint>
              </div>
              <Button variant="outline" disabled={!code.trim() || join.isPending}>
                Join space
              </Button>
            </form>
          </div>
          <div className="mb-4 flex flex-wrap gap-2" aria-label="Your study spaces">
            {spaces.data?.map((space) => (
              <Button
                key={space.id}
                type="button"
                variant={space.id === active?.id ? "secondary" : "outline"}
                aria-pressed={space.id === active?.id}
                onClick={() => setSelected(space.id)}
              >
                {space.title}
              </Button>
            ))}
          </div>
          {active ? (
            <SpacePanel key={active.id} space={active} userId={profile?.id ?? ""} />
          ) : (
            <p className="text-sm text-muted-foreground">
              Create a space or enter an invite code to get started.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function SpaceLoadError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  if (!missingStudySchema(error)) return <QueryState error={error} onRetry={onRetry} />;
  return (
    <section className="page-section space-y-2 p-4 sm:p-5" role="status">
      <p className="font-medium">Study spaces are waiting for setup</p>
      <p className="text-sm text-muted-foreground">
        A Pace admin needs to apply the Study Spaces migration to the hosted database.
      </p>
      <Button size="sm" variant="outline" onClick={onRetry}>
        Check again
      </Button>
    </section>
  );
}

function SpacePanel({ space, userId }: { space: Space; userId: string }) {
  const items = useQuery(studyItemsQuery(space.id));
  const owner = space.owner_id === userId;
  const membersKey = ["study_members", space.id, owner] as const;
  const members = useQuery({
    queryKey: membersKey,
    ...sharedQueryOptions,
    queryFn: async () => {
      if (owner) {
        const names = await supabase.rpc("pace_study_member_names", { p_space: space.id });
        if (names.error?.code !== "PGRST202" && names.error?.code !== "42883") {
          return resultData(names);
        }
      }
      const rows = resultData(
        await supabase.from("study_space_members").select("user_id").eq("space_id", space.id),
      );
      return rows.map((row) => ({ ...row, display_name: null }));
    },
  });
  const [invite, setInvite] = useState("");
  const [editing, setEditing] = useState<Item | null>(null);
  const [kind, setKind] = useState<Item["kind"]>("task");
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [link, setLink] = useState("");
  const field = useId();
  const key = studyItemsQuery(space.id).queryKey;
  const add = useStudyMutation(
    key,
    async (row: Database["public"]["Tables"]["study_items"]["Insert"]) =>
      resultData(await supabase.from("study_items").insert(row)),
  );
  const edit = useStudyMutation(
    key,
    async (row: { item: string; title: string; due: string | null; url: string | null }) =>
      resultData(
        await supabase.rpc("pace_edit_study_item", {
          p_item: row.item,
          p_title: row.title,
          p_due: row.due as string,
          p_url: row.url as string,
        }),
      ),
  );
  const dismiss = useStudyMutation(membersKey, async (memberId: string) =>
    resultData(
      await supabase.rpc("pace_remove_space_member", { p_space: space.id, p_member: memberId }),
    ),
  );
  const rename = useStudyMutation(spacesQuery.queryKey, async (name: string) =>
    resultData(await supabase.from("study_spaces").update({ title: name }).eq("id", space.id)),
  );
  const deleteSpace = useStudyMutation(spacesQuery.queryKey, async () =>
    resultData(await supabase.from("study_spaces").delete().eq("id", space.id)),
  );
  const toggle = useStudyMutation(key, async (item: Item) =>
    resultData(await supabase.from("study_items").update({ done: !item.done }).eq("id", item.id)),
  );
  const remove = useStudyMutation(key, async (id: string) =>
    resultData(await supabase.from("study_items").delete().eq("id", id)),
  );
  const createInvite = useStudyMutation(key, async () =>
    resultData(await supabase.rpc("pace_invite_to_space", { p_space: space.id })),
  );
  const revoke = useStudyMutation(key, async () =>
    resultData(await supabase.rpc("pace_revoke_space_invites", { p_space: space.id })),
  );
  const leave = useStudyMutation(spacesQuery.queryKey, async () =>
    resultData(await supabase.rpc("pace_leave_space", { p_space: space.id })),
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    const url = kind === "resource" ? httpLink(link) : null;
    if (kind === "resource" && !url) {
      toast.error("Enter a valid http or https link.");
      return;
    }
    const due = kind === "task" ? date || null : null;
    const onSuccess = () => {
      setTitle("");
      setDate("");
      setLink("");
      setEditing(null);
    };
    if (editing) edit.mutate({ item: editing.id, title: title.trim(), due, url }, { onSuccess });
    else
      add.mutate(
        { space_id: space.id, kind, title: title.trim(), due_date: due, url },
        { onSuccess },
      );
  }

  return (
    <section className="page-section space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold">{space.title}</h2>
          {members.data && (
            <p className="text-sm text-muted-foreground">
              {members.data.length} {members.data.length === 1 ? "member" : "members"}
            </p>
          )}
        </div>
        {owner ? (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={createInvite.isPending}
              onClick={() => createInvite.mutate(undefined, { onSuccess: setInvite })}
            >
              Create invite
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={rename.isPending}
              onClick={() => {
                const name = window.prompt("Rename this study space", space.title)?.trim();
                if (name && name !== space.title) rename.mutate(name.slice(0, 100));
              }}
            >
              Rename
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={deleteSpace.isPending}
              onClick={() => {
                if (window.confirm("Delete this space and all its shared items?"))
                  deleteSpace.mutate(undefined);
              }}
            >
              Delete space
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={revoke.isPending}
              onClick={() =>
                revoke.mutate(undefined, {
                  onSuccess: () => {
                    setInvite("");
                    toast.success("Unused invites revoked");
                  },
                })
              }
            >
              Revoke unused invites
            </Button>
          </div>
        ) : (
          <Button
            variant="outline"
            size="sm"
            disabled={leave.isPending}
            onClick={() => {
              if (window.confirm("Leave this study space?")) leave.mutate(undefined);
            }}
          >
            Leave space
          </Button>
        )}
      </div>
      {members.error && (
        <p role="alert" className="text-sm">
          Couldn’t refresh members.{" "}
          <Button size="sm" variant="outline" onClick={() => void members.refetch()}>Retry</Button>
        </p>
      )}
      {owner && (members.data ?? []).some((member) => member.user_id !== userId) && (
        <details className="rounded-lg border border-border p-3 text-sm">
          <summary className="cursor-pointer font-medium">Manage members</summary>
          <ul className="mt-2 divide-y divide-border">
            {members.data
              ?.filter((member) => member.user_id !== userId)
              .map((member) => (
                <li key={member.user_id} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="mr-auto">{member.display_name ?? "Unnamed member"}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={dismiss.isPending}
                    onClick={() => {
                      if (window.confirm("Remove this member from the space?"))
                        dismiss.mutate(member.user_id);
                    }}
                  >
                    Remove access
                  </Button>
                </li>
              ))}
          </ul>
        </details>
      )}
      {invite && (
        <div className="rounded-lg bg-muted p-3 text-sm">
          <p>
            Private invite code. It works once and expires after 7 days. Share it only with the
            person you want to invite.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="break-all">{invite}</code>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(invite);
                  toast.success("Invite copied");
                } catch {
                  toast.error("Copy the code from the screen.");
                }
              }}
            >
              Copy
            </Button>
          </div>
        </div>
      )}
      <form
        className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-2"
        onSubmit={submit}
      >
        <div className="flex gap-2 sm:col-span-2" aria-label="Item type">
          <Button
            size="sm"
            type="button"
            variant={kind === "task" ? "secondary" : "ghost"}
            aria-pressed={kind === "task"}
            disabled={Boolean(editing)}
            onClick={() => setKind("task")}
          >
            Shared assignment
          </Button>
          <Button
            size="sm"
            type="button"
            variant={kind === "resource" ? "secondary" : "ghost"}
            aria-pressed={kind === "resource"}
            disabled={Boolean(editing)}
            onClick={() => setKind("resource")}
          >
            Shared link
          </Button>
        </div>
        <Input
          id={field + "-title"}
          aria-label="Item title"
          placeholder="Title"
          value={title}
          maxLength={200}
          required
          onChange={(event) => setTitle(event.target.value)}
        />
        {kind === "task" ? (
          <div className="flex items-center gap-2">
            <label htmlFor={field} className="shrink-0 text-xs">
              Due date
            </label>
            <Input
              id={field}
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </div>
        ) : (
          <Input
            aria-label="Resource link"
            type="url"
            placeholder="https://…"
            value={link}
            maxLength={2000}
            required
            onChange={(event) => setLink(event.target.value)}
          />
        )}
        <div className="flex flex-wrap gap-2">
          <Button disabled={add.isPending || edit.isPending || !title.trim()}>
            {editing ? "Save changes" : "Add to space"}
          </Button>
          {editing && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEditing(null);
                setTitle("");
                setDate("");
                setLink("");
              }}
            >
              Cancel
            </Button>
          )}
        </div>
      </form>
      {items.isLoading ? (
        <QueryState loading loadingLabel="Loading shared items…" />
      ) : items.error ? (
        <SpaceLoadError error={items.error} onRetry={() => void items.refetch()} />
      ) : items.data?.length ? (
        <ul className="divide-y divide-border">
          {items.data.map((item) => {
            const url = item.url ? httpLink(item.url) : null;
            return (
              <li key={item.id} className="flex min-w-0 items-center gap-3 py-3">
                {item.kind === "task" && (
                  <Checkbox
                    aria-label={`Complete ${item.title}`}
                    checked={item.done}
                    disabled={toggle.isPending}
                    onCheckedChange={() => toggle.mutate(item)}
                  />
                )}
                <div className="min-w-0 flex-1">
                  {url ? (
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="break-words text-sm font-medium text-primary underline"
                    >
                      {item.title}
                    </a>
                  ) : (
                    <p
                      className={
                        item.done
                          ? "break-words text-sm line-through text-muted-foreground"
                          : "break-words text-sm font-medium"
                      }
                    >
                      {item.title}
                    </p>
                  )}
                  {item.due_date && (
                    <p className="text-xs text-muted-foreground">Due {item.due_date}</p>
                  )}
                </div>
                {(owner || item.author_id === userId) && (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditing(item);
                        setKind(item.kind);
                        setTitle(item.title);
                        setDate(item.due_date ?? "");
                        setLink(item.url ?? "");
                        document.getElementById(field + "-title")?.focus();
                      }}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={remove.isPending}
                      onClick={() => {
                        if (window.confirm("Remove this shared item?")) remove.mutate(item.id);
                      }}
                    >
                      Remove
                    </Button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No shared assignments or links yet.</p>
      )}
    </section>
  );
}
