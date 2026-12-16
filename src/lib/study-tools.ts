import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export function resultData<T>(result: {
  data: T | null;
  error: { message: string; code?: string } | null;
}): T {
  if (result.error)
    throw Object.assign(new Error(result.error.message), { code: result.error.code });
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
    onError: (error: Error) =>
      toast.error(
        missingStudySchema(error) ? "Study spaces are waiting for database setup." : error.message,
      ),
  });
}

// A teammate can change a space while this tab is away.
export const sharedQueryOptions = {
  staleTime: 30_000,
  refetchOnWindowFocus: true,
  retry: (attempt: number, error: Error) => attempt < 2 && !missingStudySchema(error),
};

export const spacesQuery = queryOptions({
  queryKey: ["study_spaces"],
  queryFn: async () =>
    resultData(await supabase.from("study_spaces").select("*").order("created_at")),
  ...sharedQueryOptions,
});

export const studyItemsQuery = (spaceId: string) =>
  queryOptions({
    queryKey: ["study_items", spaceId],
    queryFn: async () =>
      resultData(
        await supabase.from("study_items").select("*").eq("space_id", spaceId).order("created_at"),
      ),
    enabled: Boolean(spaceId),
    ...sharedQueryOptions,
  });

export function missingStudySchema(error: unknown) {
  if (!error || typeof error !== "object" || !("code" in error)) return false;
  return ["PGRST205", "PGRST202", "42P01", "42883"].includes(String(error.code));
}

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
