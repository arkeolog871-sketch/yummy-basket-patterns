import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isMapsReferrerAllowed } from "@/lib/maps-access";

const RULES = "https://uygulamamcebimde.online/*\nhttps://*.uygulamamcebimde.online/*";

describe("harita tarayıcı anahtarının alan adı sınırı", () => {
  it("kayıtlı alan adı ve alt alan adlarına izin verir", () => {
    expect(isMapsReferrerAllowed("https://uygulamamcebimde.online/isletme-basvuru", RULES)).toBe(true);
    expect(isMapsReferrerAllowed("https://www.uygulamamcebimde.online/", RULES)).toBe(true);
  });

  it("başka ve benzeyen alan adlarını reddeder", () => {
    expect(isMapsReferrerAllowed("https://ornek.invalid/", RULES)).toBe(false);
    expect(isMapsReferrerAllowed("https://uygulamamcebimde.online.ornek.invalid/", RULES)).toBe(false);
    expect(isMapsReferrerAllowed("https://sahteuygulamamcebimde.online/", RULES)).toBe(false);
  });

  it("kayıtlı kural veya doğrulanabilir referrer yoksa anahtar vermez", () => {
    expect(isMapsReferrerAllowed(null, RULES)).toBe(false);
    expect(isMapsReferrerAllowed("https://uygulamamcebimde.online/", null)).toBe(false);
    expect(isMapsReferrerAllowed("https://uygulamamcebimde.online/", "")).toBe(false);
  });

  it("farklı şema, bağlantı noktası ve yol kurallarını uygular", () => {
    expect(isMapsReferrerAllowed("http://uygulamamcebimde.online/", RULES)).toBe(false);
    expect(isMapsReferrerAllowed("https://uygulamamcebimde.online:8443/", RULES)).toBe(false);
    expect(isMapsReferrerAllowed("https://ornek.invalid/private/x", "https://ornek.invalid/public/*")).toBe(false);
    expect(isMapsReferrerAllowed("https://ornek.invalid/public/x", "https://ornek.invalid/public/*")).toBe(true);
  });

  it("sunucu işlevi anahtarı dönmeden önce bu kuralı uygular", () => {
    const source = readFileSync("src/lib/maps.functions.ts", "utf8");
    expect(source).toContain('.select("api_key, allowed_referrers")');
    expect(source).toContain("isMapsReferrerAllowed(");
    expect(source).toContain('if (fetchSite && fetchSite !== "same-origin")');
  });
});
