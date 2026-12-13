import { useId, useState } from "react";
import { Palette, RotateCcw } from "lucide-react";
import { HelpHint } from "@/components/help-hint";
import { PaceSelect } from "@/components/ui/pace-select";
import {
  appearanceIssues,
  colorFields,
  colorScheme,
  defaultTheme,
  hasCustomColors,
  normalizeHexColor,
  paletteFor,
  presets,
  useWorkspaceAppearance,
  type Appearance,
  type Theme,
} from "@/lib/theme";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type DesignKey = "radius" | "cards" | "density" | "sidebar" | "contrast";
const colorHelp: Record<(typeof colorFields)[number][0], string> = {
  primary: "Used for primary buttons, links, and selected controls.",
  secondary: "Used for softer highlights, such as navigation backgrounds.",
  background: "The base color behind the workspace.",
  surface: "The background of cards, panels, and dialogs.",
  text: "The main color for headings, labels, and body text.",
  muted:
    "Used for hints, dates, and other secondary text. Keep it easy to read against the page and cards.",
  border: "The lines around controls and panels and between sections.",
};
const designControls = [
  [
    "radius",
    "Corner radius",
    "Changes how rounded the corners of cards, buttons, and inputs are.",
    [
      ["sharp", "Sharp"],
      ["soft", "Slightly rounded"],
      ["round", "Highly rounded"],
    ],
  ],
  [
    "cards",
    "Cards",
    "Outlined adds borders, Raised adds shadows, and Flat uses a simpler surface.",
    [
      ["outlined", "Outlined"],
      ["raised", "Raised"],
      ["flat", "Flat"],
    ],
  ],
  [
    "density",
    "Interface density",
    "Compact fits more on screen. Spacious adds room between rows and inside panels.",
    [
      ["compact", "Compact"],
      ["comfortable", "Comfortable"],
      ["spacious", "Spacious"],
    ],
  ],
  [
    "sidebar",
    "Sidebar",
    "Change the desktop navigation background. Blend with page matches the workspace and Accent tint adds a wash of color.",
    [
      ["subtle", "Subtle"],
      ["blended", "Blend with page"],
      ["tinted", "Accent tint"],
    ],
  ],
  [
    "contrast",
    "Visual contrast",
    "High contrast makes borders and supporting text easier to see.",
    [
      ["standard", "Standard"],
      ["high", "High contrast"],
    ],
  ],
] as const;
const modes: [Theme, string][] = [
  ["system", "Follow device"],
  ["light", "Light"],
  ["dark", "Dark"],
];
export function AppearanceSettings() {
  const { draft, saved, setDraft, systemDark } = useWorkspaceAppearance();
  const current = draft ?? saved;
  const appearance = current.appearance;
  const palette = paletteFor(current, systemDark);
  const scheme = colorScheme(current, systemDark);
  const issues = appearanceIssues(current, systemDark);
  const custom = hasCustomColors(appearance);

  function change(patch: Partial<Appearance>, mode = current.mode) {
    setDraft({ mode, appearance: { ...appearance, ...patch } });
  }

  function changeColor(key: (typeof colorFields)[number][0], value: string | null) {
    const colors = { ...appearance.colors[scheme] };
    if (value === null) delete colors[key];
    else colors[key] = value;
    change({ colors: { ...appearance.colors, [scheme]: colors } });
  }

  function choosePreset(preset: Appearance["preset"]) {
    change({ preset, colors: defaultTheme.appearance.colors }, presets[preset].mode);
  }

  function selectCustom() {
    if (custom) return;
    change({ colors: { ...appearance.colors, [scheme]: { ...palette } } });
  }

  return (
    <section
      id="appearance"
      aria-labelledby="appearance-title"
      className="page-section scroll-mt-36 space-y-5 p-4 sm:p-5"
    >
      <h2 id="appearance-title" className="text-lg font-semibold">
        Appearance
      </h2>
      <fieldset className="space-y-2">
        <legend>
          <span className="flex items-center gap-1 text-sm font-medium">
            Color presets
            <HelpHint label="color presets">
              Start with a ready-made palette, then change individual colors below. Picking a preset
              replaces your custom colors.
            </HelpHint>
          </span>
        </legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(Object.keys(presets) as Appearance["preset"][]).map((key) => {
            const preset = presets[key];
            const preview =
              preset.mode === "dark" || (preset.mode === "system" && systemDark)
                ? preset.dark
                : preset.light;
            const selected = !custom && appearance.preset === key;
            return (
              <Button
                type="button"
                key={key}
                variant={selected ? "secondary" : "outline"}
                aria-pressed={selected}
                className="min-w-0 justify-start px-2.5"
                onClick={() => choosePreset(key)}
              >
                <span
                  aria-hidden="true"
                  className="size-3.5 shrink-0 rounded-full border border-border"
                  style={{ background: preview.primary }}
                />
                {preset.label}
              </Button>
            );
          })}
          <Button
            type="button"
            variant={custom ? "secondary" : "outline"}
            aria-pressed={custom}
            className="justify-start px-2.5"
            onClick={selectCustom}
          >
            <Palette aria-hidden="true" /> Custom
          </Button>
        </div>
      </fieldset>

      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="grid min-w-32 gap-1 text-sm font-medium">
          <div className="flex items-center gap-1">
            Color mode
            <HelpHint label="color mode">
              Follow device switches between light and dark with your system. Choose Light or Dark
              to keep Pace in that mode.
            </HelpHint>
          </div>
          <PaceSelect
            label="Color mode"
            value={current.mode}
            onChange={(value) => change({}, value as Theme)}
            options={modes.map(([value, label]) => ({ value, label }))}
          />
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!custom}
          onClick={() => change({ colors: defaultTheme.appearance.colors })}
        >
          Restore {presets[appearance.preset].label} colors
        </Button>
      </div>

      <fieldset className="space-y-2">
        <legend>
          <span className="flex items-center gap-1 text-sm font-medium">
            Colors · {scheme === "dark" ? "Dark" : "Light"}
            <HelpHint label="custom colors">
              Changes apply to the mode shown here. Pick a swatch or enter a six-digit color code,
              like #2563EB. Switch modes to edit the other palette.
            </HelpHint>
          </span>
        </legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {colorFields.map(([key, label]) => (
            <PaletteField
              key={`${scheme}-${appearance.preset}-${key}`}
              label={label}
              help={colorHelp[key]}
              value={palette[key]}
              customized={appearance.colors[scheme][key] !== undefined}
              onChange={(color) => changeColor(key, color)}
              onReset={() => changeColor(key, null)}
            />
          ))}
        </div>
        {issues.length > 0 && (
          <ul aria-live="polite" className="list-disc space-y-1 pl-5 text-sm text-foreground">
            {issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        )}
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Layout and contrast</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {designControls.map(([key, label, help, values]) => (
            <div key={key} className="grid gap-1 text-sm font-medium">
              <div className="flex items-center gap-1">
                {label}
                <HelpHint label={label}>{help}</HelpHint>
              </div>
              <PaceSelect
                label={label}
                value={appearance[key]}
                onChange={(value) => change({ [key]: value } as Pick<Appearance, DesignKey>)}
                options={values.map(([value, label]) => ({ value, label }))}
              />
            </div>
          ))}
        </div>
        <div className="appearance-sample mt-3">
          <p className="text-sm font-semibold">Live preview</p>
          <ul className="divide-y divide-border text-sm text-card-foreground">
            <li className="flex flex-wrap items-center justify-between gap-x-3">
              <span>Read chapter 4</span>
              <span className="text-xs text-muted-foreground">Today</span>
            </li>
            <li className="flex flex-wrap items-center justify-between gap-x-3">
              <span>Review study notes</span>
              <span className="text-xs text-muted-foreground">Tomorrow</span>
            </li>
          </ul>
        </div>
      </fieldset>
    </section>
  );
}

function PaletteField({
  label,
  help,
  value,
  customized,
  onChange,
  onReset,
}: {
  label: string;
  help: string;
  value: string;
  customized: boolean;
  onChange(value: string): void;
  onReset(): void;
}) {
  const [hex, setHex] = useState<string | null>(null);
  const hexId = useId();
  return (
    <div className="flex items-center gap-2 rounded-md border border-border px-2.5 py-1.5">
      <input
        type="color"
        aria-label={label}
        value={value}
        className="size-8 shrink-0 cursor-pointer border-0 bg-transparent"
        onChange={(event) => {
          setHex(null);
          onChange(event.target.value);
        }}
      />
      <div className="grid min-w-0 flex-1 gap-0.5 text-sm">
        <div className="flex items-center gap-1">
          <label htmlFor={hexId}>{label}</label>
          <HelpHint label={label}>{help}</HelpHint>
        </div>
        <Input
          id={hexId}
          type="text"
          value={hex ?? value}
          aria-label={`${label} hex code`}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-invalid={hex !== null && !normalizeHexColor(hex) ? true : undefined}
          pattern="#?[0-9A-Fa-f]{6}"
          title="Enter a six-digit hex color, such as #2563EB."
          className="w-24 max-w-full px-1.5 font-mono text-xs"
          maxLength={7}
          onChange={(event) => {
            const next = event.target.value.trim();
            setHex(next);
            const valid = normalizeHexColor(next);
            if (valid) onChange(valid);
          }}
          onBlur={() => setHex(null)}
        />
      </div>
      {customized && (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7 shrink-0"
          aria-label={`Restore preset color for ${label}`}
          title="Restore preset color"
          onClick={() => {
            setHex(null);
            onReset();
          }}
        >
          <RotateCcw aria-hidden="true" className="size-3.5" />
        </Button>
      )}
    </div>
  );
}
