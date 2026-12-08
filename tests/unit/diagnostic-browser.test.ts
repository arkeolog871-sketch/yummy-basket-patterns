import { describe, expect, it } from "vitest";
import { diagnosticBrowser } from "@/lib/diagnostic-browser";

describe("diagnostic browser privacy", () => {
  it("keeps only browser and platform, not device model or version", () => {
    expect(diagnosticBrowser("Mozilla/5.0 (Linux; Android 14; SM-S928B) Chrome/125.0.6422.147 Safari/537.36"))
      .toBe("Chrome / Android");
  });
  it("does not store arbitrary personal data from a forged header", () => {
    expect(diagnosticBrowser("person@example.com 05321234567 private-token"))
      .toBe("Other / Other");
  });
  it("recognizes iPhone Safari without retaining versions", () => {
    expect(diagnosticBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1) Version/18 Safari/604.1"))
      .toBe("Safari / iOS");
  });
  it("does not fabricate a header when none exists", () => {
    expect(diagnosticBrowser(null)).toBeNull();
  });
});