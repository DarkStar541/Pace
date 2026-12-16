import { createContext, useContext, type MutableRefObject } from "react";
import { z } from "zod";

import { colorFields, presets, presetKeys, type Palette, type Theme } from "./palettes";
export { colorFields, presets, type Theme } from "./palettes";

const modes = z.enum(["system", "light", "dark"]);
const color = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i)
  .transform((value) => value.toLowerCase());
const colorOverrides = z
  .object({
    primary: color.optional(),
    secondary: color.optional(),
    background: color.optional(),
    surface: color.optional(),
    text: color.optional(),
    muted: color.optional(),
    border: color.optional(),
  })
  .strict();
export const appearanceSchema = z
  .object({
    preset: z.enum(presetKeys),
    colors: z.object({ light: colorOverrides, dark: colorOverrides }).strict(),
    radius: z.enum(["sharp", "soft", "round"]),
    cards: z.enum(["outlined", "raised", "flat"]),
    density: z.enum(["compact", "comfortable", "spacious"]),
    sidebar: z.enum(["subtle", "blended", "tinted"]),
    contrast: z.enum(["standard", "high"]),
  })
  .strict();
export type Appearance = z.infer<typeof appearanceSchema>;
export type ThemeSettings = { mode: Theme; appearance: Appearance };
export const defaultTheme: ThemeSettings = {
  mode: "system",
  appearance: {
    preset: "minimal",
    colors: { light: {}, dark: {} },
    radius: "soft",
    cards: "outlined",
    density: "comfortable",
    sidebar: "subtle",
    contrast: "standard",
  },
};

export function readTheme(mode: unknown, appearance: unknown): ThemeSettings {
  const validMode = modes.safeParse(mode);
  const validAppearance = appearanceSchema.safeParse(appearance);
  return {
    mode: validMode.success ? validMode.data : defaultTheme.mode,
    appearance: validAppearance.success ? validAppearance.data : defaultTheme.appearance,
  };
}

export const colorScheme = (settings: ThemeSettings, systemDark: boolean) =>
  settings.mode === "dark" || (settings.mode === "system" && systemDark) ? "dark" : "light";

export const hasCustomColors = (appearance: Appearance) =>
  Object.keys(appearance.colors.light).length > 0 || Object.keys(appearance.colors.dark).length > 0;

export function paletteFor(settings: ThemeSettings, systemDark: boolean): Palette {
  const scheme = colorScheme(settings, systemDark);
  const palette = { ...presets[settings.appearance.preset][scheme] };
  for (const [key] of colorFields) {
    const override = settings.appearance.colors[scheme][key];
    if (override) palette[key] = override;
  }
  return palette;
}

export function normalizeHexColor(value: string) {
  const hex = value.trim().replace(/^#/, "");
  return /^[0-9a-f]{6}$/i.test(hex) ? `#${hex.toLowerCase()}` : null;
}

function channels(hex: string) {
  return [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));
}

function luminance(hex: string) {
  const [r, g, b] = channels(hex).map((value) => {
    const srgb = value / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return r! * 0.2126 + g! * 0.7152 + b! * 0.0722;
}

export function contrastRatio(a: string, b: string) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0]! + 0.05) / (values[1]! + 0.05);
}
const readable = (background: string, text: string, ratio = 4.5) => {
  if (contrastRatio(background, text) >= ratio) return text;
  return contrastRatio(background, "#ffffff") > contrastRatio(background, "#000000")
    ? "#ffffff"
    : "#000000";
};
const mix = (a: string, b: string, strength: number) => {
  const end = channels(b);
  return (
    "#" +
    channels(a)
      .map((value, index) =>
        Math.round(value + (end[index]! - value) * strength)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
};

export function appearanceIssues(settings: ThemeSettings, systemDark: boolean) {
  const variants = settings.mode === "system" ? [false, true] : [systemDark];
  const messages: string[] = [];
  for (const [key, label] of [
    ["text", "Primary text"],
    ["muted", "Secondary text"],
  ] as const) {
    if (
      variants.some((variant) => {
        const palette = paletteFor(settings, variant);
        return [palette.background, palette.surface].some(
          (background) => contrastRatio(palette[key], background) < 4.5,
        );
      })
    )
      messages.push(`${label} needs more contrast against the page and card backgrounds.`);
  }
  return messages;
}

function applyColors(css: CSSStyleDeclaration, settings: ThemeSettings, systemDark: boolean) {
  const p = paletteFor(settings, systemDark);
  const stronger = settings.appearance.contrast === "high";
  const sidebar =
    settings.appearance.sidebar === "blended"
      ? p.background
      : settings.appearance.sidebar === "tinted"
        ? mix(p.surface, p.secondary, 0.48)
        : mix(p.surface, p.background, 0.5);
  const text = [p.background, p.surface].every((base) => contrastRatio(base, p.text) >= 4.5)
    ? p.text
    : readable(p.background, p.text);
  const muted = [p.background, p.surface].every((base) => contrastRatio(base, p.muted) >= 4.5)
    ? p.muted
    : text;
  const border = stronger ? mix(p.border, p.text, 0.6) : p.border;
  const accent = mix(p.surface, p.secondary, 0.44);
  const focus = [p.background, p.surface].every((base) => contrastRatio(p.primary, base) >= 3)
    ? p.primary
    : text;
  const primaryText = readable(p.primary, p.text);
  const secondaryText = readable(p.secondary, p.text);
  const primaryHover = mix(
    p.primary,
    luminance(primaryText) > luminance(p.primary) ? "#000000" : "#ffffff",
    0.1,
  );
  const secondaryHover = mix(
    p.secondary,
    luminance(secondaryText) > luminance(p.secondary) ? "#000000" : "#ffffff",
    0.1,
  );
  const tokens = {
    background: p.background,
    foreground: text,
    card: p.surface,
    "card-foreground": readable(p.surface, text),
    popover: p.surface,
    "popover-foreground": readable(p.surface, text),
    primary: p.primary,
    "primary-foreground": primaryText,
    secondary: p.secondary,
    "secondary-foreground": secondaryText,
    accent,
    "accent-foreground": readable(accent, p.text),
    muted: mix(p.surface, p.background, 0.68),
    "muted-foreground": muted,
    border,
    input: stronger ? border : mix(p.border, p.text, 0.12),
    ring: focus,
    sidebar,
    "sidebar-foreground": readable(sidebar, p.text),
    "sidebar-primary": p.primary,
    "sidebar-primary-foreground": primaryText,
    "sidebar-accent": accent,
    "sidebar-accent-foreground": readable(accent, p.text),
    "sidebar-border": border,
    "sidebar-ring": focus,
    "chart-1": p.primary,
    "chart-2": p.secondary,
    "pace-primary-hover": primaryHover,
    "pace-secondary-hover": secondaryHover,
    "pace-accent-text": [p.background, p.surface].every(
      (base) => contrastRatio(p.primary, base) >= 4.5,
    )
      ? p.primary
      : text,
  };
  for (const [key, value] of Object.entries(tokens)) css.setProperty(`--${key}`, value);
  return () => {
    for (const key of Object.keys(tokens)) css.removeProperty(`--${key}`);
  };
}

export function applyWorkspaceTheme(settings: ThemeSettings, systemDark: boolean) {
  const root = document.documentElement;
  const neutral =
    settings.appearance.preset === "minimal" &&
    !Object.keys(settings.appearance.colors[colorScheme(settings, systemDark)]).length &&
    settings.appearance.sidebar === "subtle" &&
    settings.appearance.contrast === "standard";
  const restore = neutral ? undefined : applyColors(root.style, settings, systemDark);
  root.classList.toggle(
    "dark",
    settings.mode === "dark" || (settings.mode === "system" && systemDark),
  );
  root.style.colorScheme = colorScheme(settings, systemDark);
  root.dataset["paceRadius"] = settings.appearance.radius;
  root.dataset["paceCards"] = settings.appearance.cards;
  root.dataset["paceDensity"] = settings.appearance.density;
  root.dataset["paceContrast"] = settings.appearance.contrast;
  return () => {
    restore?.();
    root.classList.toggle("dark", systemDark);
    root.style.removeProperty("color-scheme");
    delete root.dataset["paceRadius"];
    delete root.dataset["paceCards"];
    delete root.dataset["paceDensity"];
    delete root.dataset["paceContrast"];
  };
}

const context = createContext<{
  saved: ThemeSettings;
  draft: ThemeSettings | null;
  setDraft(value: ThemeSettings | null): void;
  systemDark: boolean;
  saveBeforeSignOut: MutableRefObject<(() => Promise<boolean>) | null>;
} | null>(null);
export const WorkspaceAppearance = context.Provider;
export function useWorkspaceAppearance() {
  const value = useContext(context);
  if (!value) throw new Error("Workspace appearance needs the signed-in layout.");
  return value;
}
