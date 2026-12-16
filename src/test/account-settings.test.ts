import { afterEach, describe, expect, it } from "vitest";
import type { Profile } from "@/lib/db";
import {
  clearPendingSettings,
  readPendingSettings,
  queueSettings,
  settingsPatch,
} from "@/lib/account-settings";
import { defaultTheme } from "@/lib/theme";

const profile = {
  display_name: "Dana",
  school: "My School",
  default_priority: "medium",
  default_duration_minutes: 60,
} as Profile;

describe("saving account settings", () => {
  afterEach(() => localStorage.clear());

  it("sends only edited values and bounds duration changes", () => {
    expect(settingsPatch(profile, {}, null)).toEqual({});
    expect(
      settingsPatch(profile, { display_name: "Dana", default_duration_minutes: "900" }, null),
    ).toEqual({ default_duration_minutes: 600 });
    expect(settingsPatch(profile, { default_priority: "low" }, defaultTheme)).toEqual({
      default_priority: "low",
      theme: "system",
      appearance: defaultTheme.appearance,
    });
  });

  it("keeps an account-specific pending save and preserves newer updates when clearing an older save", () => {
    queueSettings("first", { school: "A" });
    const pending = readPendingSettings("first");
    expect(pending?.patch).toEqual({ school: "A" });
    expect(readPendingSettings("second")).toBeNull();
    queueSettings("first", { school: "B" });
    clearPendingSettings("first", pending!.id);
    expect(readPendingSettings("first")?.patch).toEqual({ school: "B" });
    clearPendingSettings("first");
    expect(readPendingSettings("first")).toBeNull();
  });

  it("ignores a malformed or out-of-scope local settings write", () => {
    localStorage.setItem(
      "pace:pending-settings:first",
      JSON.stringify({
        id: crypto.randomUUID(),
        patch: { school: "A", id: "someone-else" },
      }),
    );
    expect(readPendingSettings("first")).toBeNull();
  });
});
