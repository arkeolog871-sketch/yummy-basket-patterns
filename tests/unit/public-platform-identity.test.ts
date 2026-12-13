import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PUBLIC_IDENTITY_COLUMNS } from "@/lib/compliance";
import { LEGAL_TOKENS } from "@/lib/legal";

describe("herkese açık platform kimliği", () => {
  it("yalnız yasal metinlerde yayımlanan alanları içerir", () => {
    expect([...PUBLIC_IDENTITY_COLUMNS].sort()).toEqual([...Object.values(LEGAL_TOKENS)].sort());
    expect(PUBLIC_IDENTITY_COLUMNS as readonly string[]).not.toContain("authorized_person");
  });

  it("bütün alanları dönen işlev kurucu denetiminden geçer", () => {
    const source = readFileSync(join(process.cwd(), "src/lib/compliance.functions.ts"), "utf8");
    const founderFn = source.slice(
      source.indexOf("export const getPlatformIdentityForFounder"),
      source.indexOf("export const updatePlatformIdentity"),
    );
    expect(founderFn).toContain(".middleware([requireSupabaseAuth])");
    expect(founderFn).toContain("assertFounder");
  });
});
