export type Theme = "light" | "dark" | "system";
export const colorFields = [
  ["primary", "Primary accent"],
  ["secondary", "Secondary accent"],
  ["background", "Main background"],
  ["surface", "Card and surface background"],
  ["text", "Primary text"],
  ["muted", "Secondary text"],
  ["border", "Borders and dividers"],
] as const;
type ColorKey = (typeof colorFields)[number][0];
export type Palette = Record<ColorKey, string>;

export const presetKeys = ["minimal", "midnight", "ocean", "forest", "light", "dark"] as const;
type Preset = (typeof presetKeys)[number];
type PalettePair = { label: string; mode: Theme; light: Palette; dark: Palette };

const neutralLight: Palette = {
  primary: "#0067d8",
  secondary: "#dce9fa",
  background: "#f5f5f6",
  surface: "#ffffff",
  text: "#1a1b1f",
  muted: "#606672",
  border: "#d8dade",
};
const neutralDark: Palette = {
  primary: "#77abff",
  secondary: "#344256",
  background: "#101114",
  surface: "#1a1d22",
  text: "#edeff3",
  muted: "#a5adba",
  border: "#3a404b",
};
export const presets: Record<Preset, PalettePair> = {
  minimal: { label: "Minimal", mode: "system", light: neutralLight, dark: neutralDark },
  midnight: {
    label: "Midnight",
    mode: "dark",
    light: {
      primary: "#533b9b",
      secondary: "#e9defa",
      background: "#eeedf7",
      surface: "#fbf9ff",
      text: "#211a34",
      muted: "#585170",
      border: "#cfc7e1",
    },
    dark: {
      primary: "#b5a3ff",
      secondary: "#46325f",
      background: "#141224",
      surface: "#201c34",
      text: "#f3eeff",
      muted: "#bdb2d9",
      border: "#493e61",
    },
  },
  ocean: {
    label: "Ocean",
    mode: "light",
    light: {
      primary: "#00677f",
      secondary: "#bfe8ed",
      background: "#edf7fb",
      surface: "#f8fdff",
      text: "#142a36",
      muted: "#446372",
      border: "#aac9d4",
    },
    dark: {
      primary: "#70d6ed",
      secondary: "#234e64",
      background: "#111e2a",
      surface: "#162936",
      text: "#ecf9fc",
      muted: "#a6c5d4",
      border: "#385765",
    },
  },
  forest: {
    label: "Forest",
    mode: "light",
    light: {
      primary: "#326343",
      secondary: "#d7e8bb",
      background: "#f0f4ec",
      surface: "#fbfdf6",
      text: "#202c23",
      muted: "#50654f",
      border: "#bacdb5",
    },
    dark: {
      primary: "#a0d5a0",
      secondary: "#385638",
      background: "#141f1a",
      surface: "#1e2c24",
      text: "#eff9ef",
      muted: "#abc4af",
      border: "#425d49",
    },
  },
  light: {
    label: "Light",
    mode: "light",
    light: { ...neutralLight, background: "#fafafa", secondary: "#e9ecf5", primary: "#254991" },
    dark: neutralDark,
  },
  dark: {
    label: "Dark",
    mode: "dark",
    light: neutralLight,
    dark: { ...neutralDark, background: "#0e1013", surface: "#181b20", primary: "#90b6ff" },
  },
};
