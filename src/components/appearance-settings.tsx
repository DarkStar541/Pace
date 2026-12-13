import { useRef, useState, type FormEvent } from "react";
import { Palette, RotateCcw } from "lucide-react";
import { useSaveAppearance } from "@/lib/db";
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
const selectClass =
  "pace-control-size h-9 w-full rounded-md border border-input bg-background px-2 text-foreground";

export function AppearanceSettings({ userId }: { userId: string }) {
  const { draft, saved, setDraft, systemDark } = useWorkspaceAppearance();
  const save = useSaveAppearance();
  const gate = useRef(false);
  const [message, setMessage] = useState<{ text: string; error: boolean }>();
  const current = draft ?? saved;
  const appearance = current.appearance;
  const palette = paletteFor(current, systemDark);
  const scheme = colorScheme(current, systemDark);
  const issues = appearanceIssues(current, systemDark);
  const custom = hasCustomColors(appearance);
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(saved);

  function change(patch: Partial<Appearance>, mode = current.mode) {
    setDraft({ mode, appearance: { ...appearance, ...patch } });
    setMessage(undefined);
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

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!dirty || issues.length || gate.current) return;
    gate.current = true;
    setMessage(undefined);
    try {
      await save.mutateAsync({ userId, settings: current });
      setDraft(null);
      setMessage({ text: "Appearance saved to your account.", error: false });
    } catch (error) {
      setMessage({
        text: error instanceof Error ? error.message : "Couldn’t save appearance. Try again.",
        error: true,
      });
    } finally {
      gate.current = false;
    }
  }

  return (
    <form
      id="appearance"
      aria-labelledby="appearance-title"
      onSubmit={(event) => void submit(event)}
      className="page-section mb-6 space-y-5 p-4 sm:p-5"
    >
      <div className="sticky top-0 z-10 border-b border-border bg-card py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="appearance-title" className="text-lg font-semibold">
            Appearance
          </h2>
          <Button type="submit" disabled={!dirty || !!issues.length || save.isPending}>
            {save.isPending ? "Saving…" : "Save appearance"}
          </Button>
        </div>
        {message ? (
          <p role={message.error ? "alert" : "status"} className="mt-1 text-sm text-foreground">
            {message.text}
          </p>
        ) : (
          <p className="mt-1 text-sm text-muted-foreground" aria-live="polite">
            {dirty
              ? "Unsaved preview. Select Save appearance to keep your changes after a reload."
              : "Preview changes across Pace, then save them to your account."}
          </p>
        )}
      </div>
      <fieldset disabled={save.isPending} className="space-y-5">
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
            <select
              aria-label="Color mode"
              value={current.mode}
              className={selectClass}
              onChange={(event) => change({}, event.target.value as Theme)}
            >
              {modes.map(([key, label]) => (
                <option value={key} key={key}>
                  {label}
                </option>
              ))}
            </select>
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
                <select
                  aria-label={label}
                  value={appearance[key]}
                  className={selectClass}
                  onChange={(event) =>
                    change({ [key]: event.target.value } as Pick<Appearance, DesignKey>)
                  }
                >
                  {values.map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </fieldset>
      </fieldset>

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        <Button
          type="button"
          variant="outline"
          disabled={!dirty || save.isPending}
          onClick={() => {
            setDraft(null);
            setMessage(undefined);
          }}
        >
          Discard preview
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={save.isPending}
          onClick={() => {
            setDraft(defaultTheme);
            setMessage(undefined);
          }}
        >
          Reset to defaults
        </Button>
      </div>
    </form>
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
