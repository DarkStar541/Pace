import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type MutableRefObject,
  type ReactNode,
} from "react";
import type { Profile } from "@/lib/db";
import {
  applyWorkspaceTheme,
  defaultTheme,
  readTheme,
  WorkspaceAppearance,
  type ThemeSettings,
} from "@/lib/theme";

const cacheKey = (userId: string) => `pace:appearance:${userId}`;
function cachedTheme(userId: string) {
  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey(userId)) || "null");
    if (cached) return readTheme(cached.mode, cached.appearance);
  } catch {
    // The account profile still loads when browser storage is unavailable.
  }
  return defaultTheme;
}

export function AppearanceProvider({
  profile,
  userId,
  saveBeforeSignOut,
  children,
}: {
  profile: Profile | null | undefined;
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

  useEffect(() => {
    if (!confirmed) return;
    try {
      localStorage.setItem(cacheKey(userId), JSON.stringify(confirmed));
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
    return applyWorkspaceTheme(active, systemDark);
  }, [active, systemDark]);

  return (
    <WorkspaceAppearance value={{ saved, draft, setDraft, systemDark, saveBeforeSignOut }}>
      {children}
    </WorkspaceAppearance>
  );
}
