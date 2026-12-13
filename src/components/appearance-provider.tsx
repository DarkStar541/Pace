import { useLayoutEffect, useMemo, useState, type MutableRefObject, type ReactNode } from "react";
import type { Profile } from "@/lib/db";
import { cachedAppearanceKey, clearStartupAppearance } from "@/lib/theme-startup";
import {
  applyWorkspaceTheme,
  defaultTheme,
  readTheme,
  WorkspaceAppearance,
  type ThemeSettings,
} from "@/lib/theme";

function cachedTheme(userId: string) {
  try {
    const cached = JSON.parse(localStorage.getItem(cachedAppearanceKey(userId)) || "null");
    if (cached) return readTheme(cached.mode, cached.appearance);
  } catch {
    // The account profile still loads when browser storage is unavailable.
  }
  return defaultTheme;
}

export function AppearanceProvider({
  profile,
  loading,
  userId,
  saveBeforeSignOut,
  children,
}: {
  profile: Profile | null | undefined;
  loading: boolean;
  userId: string;
  saveBeforeSignOut: MutableRefObject<(() => Promise<boolean>) | null>;
  children: ReactNode;
}) {
  const [cached] = useState(() => cachedTheme(userId));
  const [draft, setDraft] = useState<ThemeSettings | null>(null);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  const confirmed = useMemo(
    () => (profile?.id === userId ? readTheme(profile.theme, profile.appearance) : null),
    [profile?.id, profile?.theme, profile?.appearance, userId],
  );
  const saved = confirmed ?? cached;
  const active = draft ?? saved;

  useLayoutEffect(() => {
    if (!confirmed) return;
    try {
      localStorage.setItem(cachedAppearanceKey(userId), JSON.stringify(confirmed));
    } catch {
      // The saved profile is the source of truth.
    }
  }, [confirmed, userId]);

  useLayoutEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemDark(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useLayoutEffect(() => {
    if (loading) return;
    clearStartupAppearance();
    return applyWorkspaceTheme(active, systemDark);
  }, [active, loading, systemDark]);

  return (
    <WorkspaceAppearance value={{ saved, draft, setDraft, systemDark, saveBeforeSignOut }}>
      {loading ? null : children}
    </WorkspaceAppearance>
  );
}
