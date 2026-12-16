import { describe, expect, it } from "vitest";
import { normalizeFocusSite } from "@/lib/focus-sites";

describe("Focus study sites", () => {
  it("keeps the chosen page and adds HTTPS to bare addresses", () => {
    expect(normalizeFocusSite(" docs.google.com/document/d/example ")).toBe(
      "https://docs.google.com/document/d/example",
    );
    expect(normalizeFocusSite("https://canvas.example.edu/courses/42")).toBe(
      "https://canvas.example.edu/courses/42",
    );
  });

  it.each([
    "",
    "two words",
    "javascript:alert(1)",
    "file:///tmp/notes.html",
    "chrome://settings",
    "https://user:pass@example.com/",
  ])("rejects a non-website or credential-bearing address %s", (address) => {
    expect(normalizeFocusSite(address)).toBeNull();
  });
});
