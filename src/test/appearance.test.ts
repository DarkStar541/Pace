import { describe, expect, it } from "vitest";
import {
  appearanceIssues,
  applyWorkspaceTheme,
  colorScheme,
  contrastRatio,
  defaultTheme,
  normalizeHexColor,
  paletteFor,
  presets,
  readTheme,
  type ThemeSettings,
} from "@/lib/theme";
import {
  cachedAppearanceKey,
  clearStartupAppearance,
  initialThemeScript,
} from "@/lib/theme-startup";

describe("workspace appearance", () => {
  it("paints the saved background for the active account before rendering the app", () => {
    const sessionKey = "sb-pace-test-auth-token";
    const root = document.documentElement;
    const account = "active-account";
    const cache = cachedAppearanceKey(account);
    const startup = new Function(initialThemeScript("https://pace-test.invalid"));
    try {
      localStorage.setItem(
        cache,
        JSON.stringify({
          mode: "dark",
          appearance: { preset: "midnight", colors: { dark: { background: "#161829" } } },
        }),
      );
      localStorage.setItem(sessionKey, JSON.stringify({ user: { id: account } }));
      startup();
      expect(root.classList.contains("dark")).toBe(true);
      expect(root.style.getPropertyValue("--background")).toBe("#161829");
      expect(root.style.colorScheme).toBe("dark");

      clearStartupAppearance();
      localStorage.setItem(sessionKey, JSON.stringify({ user: { id: "different-account" } }));
      startup();
      expect(root.classList.contains("dark")).toBe(false);
      expect(root.style.getPropertyValue("--background")).toBe("");
    } finally {
      clearStartupAppearance();
      localStorage.removeItem(cache);
      localStorage.removeItem(sessionKey);
      root.classList.remove("dark", "theme-neutral");
    }
  });

  it("normalizes pasted hex colors without accepting incomplete or non-hex values", () => {
    expect(normalizeHexColor("  25A1FE  ")).toBe("#25a1fe");
    expect(normalizeHexColor("#e0dfda")).toBe("#e0dfda");
    expect(normalizeHexColor("#123")).toBeNull();
    expect(normalizeHexColor("red")).toBeNull();
  });

  it("retains the legacy color mode and safely handles missing or malformed preferences", () => {
    expect(readTheme("dark", null)).toEqual({ ...defaultTheme, mode: "dark" });
    expect(
      readTheme("invalid", {
        ...defaultTheme.appearance,
        colors: { light: { primary: "url(test)" }, dark: {} },
      }),
    ).toEqual(defaultTheme);
  });

  it("uses separate color overrides for each device color mode", () => {
    const settings: ThemeSettings = {
      ...defaultTheme,
      appearance: {
        ...defaultTheme.appearance,
        preset: "ocean",
        colors: { light: { primary: "#123456" }, dark: {} },
      },
    };
    expect(colorScheme(settings, true)).toBe("dark");
    expect(paletteFor(settings, false).primary).toBe("#123456");
    expect(paletteFor(settings, true).primary).toBe(presets.ocean.dark.primary);
  });

  it("provides readable light and dark preset combinations and detects insufficient contrast", () => {
    for (const preset of Object.keys(presets) as (keyof typeof presets)[]) {
      expect(
        appearanceIssues(
          { ...defaultTheme, appearance: { ...defaultTheme.appearance, preset } },
          false,
        ),
        preset,
      ).toEqual([]);
    }
    const settings: ThemeSettings = {
      ...defaultTheme,
      appearance: { ...defaultTheme.appearance, colors: { light: { text: "#ffffff" }, dark: {} } },
    };
    expect(appearanceIssues(settings, true)[0]).toMatch(/Primary text needs more contrast/);
    expect(contrastRatio("#000000", "#ffffff")).toBe(21);
  });

  it("applies tokens to the document and clears account-specific values on cleanup", () => {
    const restore = applyWorkspaceTheme(
      {
        mode: "dark",
        appearance: {
          ...defaultTheme.appearance,
          preset: "midnight",
          radius: "sharp",
          density: "compact",
        },
      },
      false,
    );
    const root = document.documentElement;
    expect(root.classList.contains("dark")).toBe(true);
    expect(root.style.getPropertyValue("--background")).toBe(presets.midnight.dark.background);
    expect(root.dataset["paceRadius"]).toBe("sharp");
    restore();
    expect(root.classList.contains("dark")).toBe(false);
    expect(root.style.getPropertyValue("--background")).toBe("");
    expect(root.dataset["paceDensity"]).toBeUndefined();
  });
});
