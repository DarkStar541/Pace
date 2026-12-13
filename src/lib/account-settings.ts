import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { appearanceSchema, type ThemeSettings } from "@/lib/theme";
import { PRIORITIES } from "@/lib/task-utils";

const bounded = {
  default_duration_minutes: [5, 600, 60],
  focus_minutes: [5, 180, 25],
  short_break_minutes: [1, 60, 5],
  long_break_minutes: [1, 60, 15],
  long_break_every: [2, 12, 4],
} as const;
const general = z.object({
  display_name: z.string().max(80).nullable(),
  school: z.string().max(120).nullable(),
  timezone: z
    .string()
    .min(1)
    .max(128)
    .refine((zone) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: zone });
        return true;
      } catch {
        return false;
      }
    }),
  default_task_view: z.enum(["list", "board", "calendar"]),
  default_priority: z.enum(PRIORITIES),
  week_starts_on: z.union([z.literal(0), z.literal(1)]),
  default_duration_minutes: z.number().int().min(5).max(600),
  focus_minutes: z.number().int().min(5).max(180),
  short_break_minutes: z.number().int().min(1).max(60),
  long_break_minutes: z.number().int().min(1).max(60),
  long_break_every: z.number().int().min(2).max(12),
});
type General = z.infer<typeof general>;
type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type SettingsPatch = Pick<
  Database["public"]["Tables"]["profiles"]["Update"],
  keyof General | "theme" | "appearance"
>;
export type SettingsFields = { [Key in keyof General]: string };

export const fieldDefaults: Omit<SettingsFields, "display_name" | "school"> = {
  timezone: "UTC",
  default_task_view: "list",
  default_priority: "medium",
  week_starts_on: "1",
  default_duration_minutes: "60",
  focus_minutes: "25",
  short_break_minutes: "5",
  long_break_minutes: "15",
  long_break_every: "4",
};

export function settingsFields(profile: Profile): SettingsFields {
  return {
    display_name: profile.display_name ?? "",
    school: profile.school ?? "",
    ...Object.fromEntries(
      Object.keys(fieldDefaults).map((key) => [
        key,
        String(
          profile[key as keyof typeof fieldDefaults] ??
            fieldDefaults[key as keyof typeof fieldDefaults],
        ),
      ]),
    ),
  } as SettingsFields;
}

export function settingsPatch(
  profile: Profile,
  changes: Partial<SettingsFields>,
  appearance: ThemeSettings | null,
): SettingsPatch {
  const fields = { ...settingsFields(profile), ...changes };
  const normalized = {
    ...fields,
    display_name: fields.display_name.slice(0, 80) || null,
    school: fields.school.slice(0, 120) || null,
    week_starts_on: +fields.week_starts_on,
    ...Object.fromEntries(
      Object.entries(bounded).map(([field, [min, max, fallback]]) => [
        field,
        Math.max(
          min,
          Math.min(max, Number.parseInt(fields[field as keyof typeof bounded], 10) || fallback),
        ),
      ]),
    ),
  };
  const patch: SettingsPatch = Object.fromEntries(
    Object.entries(
      general
        .partial()
        .parse(
          Object.fromEntries(
            Object.entries(normalized).filter(
              ([key, value]) =>
                Object.hasOwn(changes, key) && profile[key as keyof General] !== value,
            ),
          ),
        ),
    ),
  );
  if (appearance) {
    patch.theme = appearance.mode;
    patch.appearance = appearance.appearance;
  }
  return patch;
}

const pendingSchema = z.object({
  id: z.string().uuid(),
  patch: general
    .extend({
      theme: z.enum(["system", "light", "dark"]),
      appearance: appearanceSchema,
    })
    .partial()
    .strict(),
});
type PendingSettings = { id: string; patch: SettingsPatch };
const storageKey = (id: string) => `pace:pending-settings:${id}`;

export function readPendingSettings(userId: string): PendingSettings | null {
  try {
    const stored = pendingSchema.safeParse(
      JSON.parse(localStorage.getItem(storageKey(userId)) ?? "null"),
    );
    if (stored.success && Object.keys(stored.data.patch).length)
      return stored.data as PendingSettings;
  } catch {
    // Recovery is optional when browser storage is unavailable.
  }
  return null;
}

export function queueSettings(userId: string, patch: SettingsPatch) {
  try {
    const previous = readPendingSettings(userId);
    localStorage.setItem(
      storageKey(userId),
      JSON.stringify({
        id: crypto.randomUUID(),
        patch: { ...previous?.patch, ...patch },
      }),
    );
  } catch {
    // An in-app save can still write to the account.
  }
}

export function clearPendingSettings(userId: string, expected?: string) {
  try {
    if (expected && readPendingSettings(userId)?.id !== expected) return;
    localStorage.removeItem(storageKey(userId));
  } catch {
    // The account record was already saved.
  }
}
