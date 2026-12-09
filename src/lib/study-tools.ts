import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export function resultData<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data as T;
}

export function useStudyMutation<Input, Result>(
  queryKey: readonly unknown[],
  mutationFn: (input: Input) => Promise<Result>,
) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => cache.invalidateQueries({ queryKey }),
    onError: (error: Error) => toast.error(error.message),
  });
}

export const spacesQuery = queryOptions({
  queryKey: ["study_spaces"],
  queryFn: async () =>
    resultData(await supabase.from("study_spaces").select("*").order("created_at")),
  staleTime: 30_000,
});

export const studyItemsQuery = (spaceId: string) =>
  queryOptions({
    queryKey: ["study_items", spaceId],
    queryFn: async () =>
      resultData(
        await supabase.from("study_items").select("*").eq("space_id", spaceId).order("created_at"),
      ),
    enabled: Boolean(spaceId),
    staleTime: 30_000,
  });

export const libraryQuery = queryOptions({
  queryKey: ["library_entries"],
  queryFn: async () =>
    resultData(
      await supabase.from("library_entries").select("*").order("created_at", { ascending: false }),
    ),
});

export const inboxQuery = queryOptions({
  queryKey: ["capture_inbox"],
  queryFn: async () =>
    resultData(
      await supabase.from("capture_inbox").select("*").order("created_at", { ascending: false }),
    ),
});

export function httpLink(input: string): string | null {
  try {
    const url = new URL(input);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}
