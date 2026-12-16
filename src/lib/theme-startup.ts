import { presets } from "@/lib/palettes";

const appearancePrefix = "pace:appearance:";
export const cachedAppearanceKey = (userId: string) => appearancePrefix + userId;

function sessionKey(supabaseUrl: string | undefined) {
  try {
    return `sb-${new URL(supabaseUrl ?? "").hostname.split(".")[0]}-auth-token`;
  } catch {
    return "";
  }
}

// The document runs this before loading styles or hydrating the workspace.
const backgrounds = Object.fromEntries(
  Object.entries(presets).map(([key, { light, dark }]) => [
    key,
    { light: light.background, dark: dark.background },
  ]),
);
export function initialThemeScript(supabaseUrl: string | undefined) {
  return `(() => {
  const root = document.documentElement;
  let dark = matchMedia("(prefers-color-scheme: dark)").matches;
  let background;
  try {
    const key = ${JSON.stringify(sessionKey(supabaseUrl))};
    if (key && window.top === window && !/^\\/(auth|reset-password)\\/?$/.test(location.pathname)) {
      const session = JSON.parse(localStorage.getItem(key));
      const id = session?.user?.id;
      const saved = typeof id === "string" &&
        JSON.parse(localStorage.getItem(${JSON.stringify(appearancePrefix)} + id));
      if (saved) {
        if (saved.mode === "light" || saved.mode === "dark") dark = saved.mode === "dark";
        const scheme = dark ? "dark" : "light";
        const palettes = ${JSON.stringify(backgrounds)};
        const custom = saved.appearance?.colors?.[scheme]?.background;
        background = /^#[0-9a-f]{6}$/i.test(custom)
          ? custom
          : (Object.hasOwn(palettes, saved.appearance?.preset)
            ? palettes[saved.appearance.preset] : palettes.minimal)[scheme];
        root.style.setProperty("--background", background);
        root.dataset.paceStartup = "true";
      }
    }
  } catch {}
  root.classList.add("theme-neutral");
  root.classList.toggle("dark", dark);
  root.style.backgroundColor = background || (dark ? "${presets.minimal.dark.background}" : "${presets.minimal.light.background}");
  root.style.colorScheme = dark ? "dark" : "light";
})();`;
}

export function clearStartupAppearance() {
  const root = document.documentElement;
  if (root.dataset["paceStartup"]) {
    root.style.removeProperty("--background");
    delete root.dataset["paceStartup"];
  }
  root.style.removeProperty("background-color");
  root.style.removeProperty("color-scheme");
}
