import { useState } from "react";
import { Palette, RotateCcw } from "lucide-react";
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
const designControls = [
  [
    "radius",
    "Corner radius",
    [
      ["sharp", "Sharp"],
      ["soft", "Slightly rounded"],
      ["round", "Highly rounded"],
    ],
  ],
  [
    "cards",
    "Cards",
    [
      ["outlined", "Outlined"],
      ["raised", "Raised"],
      ["flat", "Flat"],
    ],
  ],
  [
    "density",
    "Interface density",
    [
      ["compact", "Compact"],
      ["comfortable", "Comfortable"],
      ["spacious", "Spacious"],
    ],
  ],
  [
    "sidebar",
    "Sidebar",
    [
      ["subtle", "Subtle"],
      ["blended", "Blend with page"],
      ["tinted", "Accent tint"],
    ],
  ],
  [
    "contrast",
    "Visual contrast",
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
      className="page-section space-y-5 p-4 sm:p-5"
    >
      <h2 id="appearance-title" className="text-lg font-semibold">
        Appearance
      </h2>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Color presets</legend>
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
        <label className="grid min-w-32 gap-1 text-sm font-medium">
          Color mode
          <PaceSelect
            label="Color mode"
            value={current.mode}
            onChange={(value) => change({}, value as Theme)}
            options={modes.map(([value, label]) => ({ value, label }))}
          />
        </label>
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
        <legend className="text-sm font-medium">
          Colors · {scheme === "dark" ? "Dark" : "Light"}
        </legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {colorFields.map(([key, label]) => (
            <PaletteField
              key={`${scheme}-${appearance.preset}-${key}`}
              label={label}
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
          {designControls.map(([key, label, values]) => (
            <label key={key} className="grid gap-1 text-sm font-medium">
              {label}
              <PaceSelect
                label={label}
                value={appearance[key]}
                onChange={(value) => change({ [key]: value } as Pick<Appearance, DesignKey>)}
                options={values.map(([value, label]) => ({ value, label }))}
              />
            </label>
          ))}
        </div>
      </fieldset>
    </section>
  );
}

function PaletteField({
  label,
  value,
  customized,
  onChange,
  onReset,
}: {
  label: string;
  value: string;
  customized: boolean;
  onChange(value: string): void;
  onReset(): void;
}) {
  const [hex, setHex] = useState<string | null>(null);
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
      <label className="grid min-w-0 flex-1 gap-0.5 text-sm">
        {label}
        <Input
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
      </label>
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
