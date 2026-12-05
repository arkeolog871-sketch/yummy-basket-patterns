import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  isBotUserAgent,
  isForeignClientError,
  isUserCancelledGoogleSignIn,
} from "@/lib/error-noise";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

describe("sistem hata kaydı: hata olmayanlar ayıklanıyor", () => {
  it("botlar ayırt ediliyor, gerçek tarayıcılar ve uygulamalar değil", () => {
    for (const bot of [
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0 Safari/537.36",
      "Mozilla/5.0 (compatible; Dataprovider.com)",
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "facebookexternalhit/1.1",
    ]) {
      expect(isBotUserAgent(bot), bot).toBe(true);
    }
    for (const user of [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
      "Mozilla/5.0 (Linux; Android 15; Infinix X6871 Build/AP3A.240905.015.A2; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
      null,
    ]) {
      expect(isBotUserAgent(user), String(user)).toBe(false);
    }
  });

  it("Facebook/Instagram iç tarayıcısının betik hatası bizim hatamız sayılmıyor", () => {
    expect(isForeignClientError("Can't find variable: _pcmBridgeCallbackHandler")).toBe(true);
    expect(isForeignClientError("Script error.")).toBe(true);
    expect(isForeignClientError("Cannot read properties of undefined (reading 'id')")).toBe(false);
  });

  it("Google hesap seçiminden vazgeçme hesap sorunu sanılmıyor", () => {
    expect(
      isUserCancelledGoogleSignIn("GetCredentialCancellationException: [16] Cancelled by user."),
    ).toBe(true);
    expect(
      isUserCancelledGoogleSignIn(
        "GetCredentialCancellationException: [16] Account reauth failed.",
      ),
    ).toBe(false);
    expect(isUserCancelledGoogleSignIn("NoCredentialException: No credentials available")).toBe(
      false,
    );
    expect(isUserCancelledGoogleSignIn(undefined)).toBe(false);
  });

  it("hesap ekleme ekranından geri dönmek de vazgeçme sayılıyor", () => {
    expect(
      isUserCancelledGoogleSignIn(
        "GetCredentialCancellationException: [16] User cancelled during add account flow and accounts were present.",
      ),
    ).toBe(true);
    expect(isUserCancelledGoogleSignIn("[16] User canceled the selector")).toBe(true);
    expect(isUserCancelledGoogleSignIn("[16] User cancelled; account reauth failed")).toBe(false);
  });

  it("vazgeçmede uyarı, tarayıcıya atma ve hata kaydı yok", () => {
    const source = read("src/hooks/useNativeGoogleSignIn.tsx");
    const handler = source.slice(source.indexOf("__onNativeGoogleSignInUnavailable = "));
    const cancelCheck = handler.indexOf("isUserCancelledGoogleSignIn(reason)");
    expect(cancelCheck).toBeGreaterThan(-1);
    expect(cancelCheck).toBeLessThan(handler.indexOf("toast.error"));
    expect(cancelCheck).toBeLessThan(handler.indexOf("void report("));
    expect(cancelCheck).toBeLessThan(handler.indexOf("fallbackRef.current?.()"));
  });

  it("botların ve yabancı betiklerin hataları sunucuda da kaydedilmiyor", () => {
    const source = read("src/lib/errors.functions.ts");
    expect(source).toContain('isBotUserAgent(getRequestHeader("user-agent"))');
    expect(source).toContain("isForeignClientError(data.message)");
  });

  it("tekrarlayan hatada son tarayıcı ve React hatasının asıl sebebi kaydediliyor", () => {
    expect(read("src/lib/errors.server.ts")).toMatch(/user_agent: meta\.userAgent/);
    expect(read("src/components/system/ErrorCollector.tsx")).toContain("sebep:");
  });
});

describe("bildirim kayıtları", () => {
  const push = read("src/lib/push.server.ts");

  it("cihazı olmayan müşteriye bildirim gitmemesi hata değil; işletmeye sipariş bildirimi gitmemesi hata", () => {
    expect(push).toContain("options.reportIfUndelivered");
    expect(read("src/lib/order-vendor-alert.server.ts")).toContain("reportIfUndelivered: true");
    expect(read("src/lib/order-customer-alert.server.ts")).not.toContain("reportIfUndelivered");
  });

  it("yalnız geçersiz jeton temizliği hata olarak yazılmıyor", () => {
    expect(push).toContain('!label.startsWith("invalid_token")');
  });

  it("iOS'ta anahtar geç gelirse izin veren kullanıcı 'reddetti' sayılmıyor, arka planda bekleniyor", () => {
    for (const path of [
      "src/components/auth/OnboardingPermissions.tsx",
      "src/components/notifications/PushPermissionPrompt.tsx",
    ]) {
      const source = read(path);
      expect(source, path).toContain("keepWaitingForIosToken(register");
      expect(source, path).not.toContain("anahtar zaman aşımına uğradı");
    }
  });

  it("sunucu da Google vazgeçme kaydını almıyor (önbellekteki eski sürümler için)", () => {
    const fn = read("src/lib/errors.functions.ts");
    expect(fn).toContain('data.message.startsWith("Native Google girişi kullanılamadı:")');
    expect(fn).toContain("isUserCancelledGoogleSignIn(data.message)");
  });
});

describe("harita kapanış hatası (_leaflet_pos) kayda düşmüyor", () => {
  it("zararsız sayılıyor", async () => {
    const { isBenignMapRuntimeError } = await import("@/lib/map-errors");
    expect(
      isBenignMapRuntimeError("Cannot read properties of undefined (reading '_leaflet_pos')"),
    ).toBe(true);
    expect(isBenignMapRuntimeError("Cannot read properties of undefined (reading 'name')")).toBe(
      false,
    );
  });

  it("istemci göndermiyor, sunucu eski sürümden geleni de süzüyor", () => {
    expect(read("src/components/system/ErrorCollector.tsx")).toContain(
      "if (isBenignMapRuntimeError(text, stack)) return;",
    );
    expect(read("src/lib/errors.functions.ts")).toContain(
      'isBenignMapRuntimeError(data.message, data.stack ?? "")',
    );
  });

  it("paket sürümü (leaflet@1.9.4) e-posta sanılıp gizlenmiyor", async () => {
    const { EMAIL_IN_TEXT } = await import("@/lib/error-noise");
    const scrub = (text: string) => text.replace(EMAIL_IN_TEXT, "[EPOSTA]");
    expect(scrub("https://unpkg.com/leaflet@1.9.4/dist/leaflet.js")).toBe(
      "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js",
    );
    expect(scrub("kullanici: ali.veli+x@ornek.com.tr hata")).toBe("kullanici: [EPOSTA] hata");
    expect(scrub("a@b.co ve c@d-e.online")).toBe("[EPOSTA] ve [EPOSTA]");
    expect(read("src/lib/errors.server.ts")).toContain('.replace(EMAIL_IN_TEXT, "[EPOSTA]")');
  });
});
