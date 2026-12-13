import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("kurucu giriş raporu", () => {
  it("sınıra takılan istek de aynı yanıtı alır (yanıttan bilgi okunmaz)", () => {
    const source = read("src/lib/audit.functions.ts");
    expect(source).not.toContain("return { ok: false }");
    expect(source).toMatch(/tooManyRecentLoginLogs\(\)\) return \{ ok: true \}/);
  });
});

describe("reklam sayaçları", () => {
  const route = read("src/routes/api/v1/banners.$id.track.ts");
  it("aynı hesap aynı reklamı tekrar tekrar sayamaz", () => {
    expect(route).toContain("allowRateLimitedForAccount(");
    expect(route.indexOf("allowRateLimitedForAccount(")).toBeLessThan(
      route.indexOf('rpc("track_advertisement"'),
    );
    expect(route).toContain("if (!counted) return json({ ok: true })");
  });
  it("sayaç fonksiyonu sunucu anahtarıyla çağrılır", () => {
    expect(route).toContain("supabaseAdmin");
    expect(route).not.toContain("createPublicClient");
  });
});

describe("başvuru telefonu", () => {
  it("numara sahipliği kopya kontrolünden önce doğrulanır; gönderim sınırlı", () => {
    const source = read("src/lib/business-applications.functions.ts");
    const handler = source.slice(source.indexOf("export const submitBusinessApplication"));
    expect(handler.indexOf("assertApplicationPhoneVerified(")).toBeLessThan(
      handler.indexOf("assertBusinessPhoneAvailable(data.contact_phone, null)"),
    );
    expect(handler.indexOf('"business-application-submit"')).toBeGreaterThan(-1);
  });

  it("işletme profili kaydı bekleyen başvuruların özel telefonlarını okumaz", () => {
    const source = read("src/lib/vendor-profile.functions.ts");
    const handler = source.slice(source.indexOf("export const saveVendorProfile"));
    expect(handler).not.toContain('from("business_applications")');
    expect(handler).toContain('.from("restaurants")');
    expect(handler).toContain('.neq("id", restaurantId)');
    expect(handler).toContain("isPhoneTaken(values.contact_phone, phones)");
  });
});
