import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("hata bildirimi", () => {
  const source = readFileSync("src/lib/errors.functions.ts", "utf8");
  const handler = source.slice(
    source.indexOf("export const reportAppError"),
    source.indexOf("export const listAppErrors"),
  );

  it("oturumsuz bildirim hata kaydına yazılmaz", () => {
    const guard = handler.indexOf("if (!caller) {");
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(handler.indexOf("await recordAppError("));
    expect(handler.slice(guard, handler.indexOf("await recordAppError("))).toContain(
      "return { ok: true };",
    );
  });

  it("kayıt, oturumdan doğrulanan hesapla yazılır", () => {
    expect(handler).toContain("userId: caller.userId");
  });
});
