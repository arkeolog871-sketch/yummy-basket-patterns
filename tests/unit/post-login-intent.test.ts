import { describe, expect, it } from "vitest";
import { resolvePostLoginTarget, sanitizePostLoginPath } from "@/lib/post-login-intent";

describe("post-login intent", () => {
  it("başvuru ve ödeme yollarını kabul eder", () => {
    expect(sanitizePostLoginPath("/isletme-basvuru")).toBe("/isletme-basvuru");
    expect(sanitizePostLoginPath("/odeme")).toBe("/odeme");
  });

  it("sorgu ve fragment eklerini temizler", () => {
    expect(sanitizePostLoginPath("/isletme-basvuru?ref=apple#form")).toBe("/isletme-basvuru");
  });

  it("dış adresleri ve beyaz liste dışı yolları reddeder", () => {
    expect(sanitizePostLoginPath("https://evil.example/isletme-basvuru")).toBeNull();
    expect(sanitizePostLoginPath("//evil.example")).toBeNull();
    expect(sanitizePostLoginPath("/kurucu")).toBeNull();
    expect(sanitizePostLoginPath("")).toBeNull();
    expect(sanitizePostLoginPath(null)).toBeNull();
  });

  it("adayları sırayla dener", () => {
    expect(resolvePostLoginTarget([null, "/kurucu", "/isletme-basvuru"])).toBe("/isletme-basvuru");
    expect(resolvePostLoginTarget([undefined, "/kurucu"])).toBeNull();
  });

  /**
   * HomeAuthGate (anasayfa kayıt duvarı) kullanıcıyı /, /restoranlar, /sepet
   * gibi sabit yollardan VE /restoran/<slug>, /siparis/<id> gibi dinamik
   * yollardan /auth'a yönlendirebiliyor; girişten sonra aynı yere dönebilmek
   * için bunların hepsi beyaz listede olmalı — ama yine de yalnızca kendi
   * rotalarımızın biçiminde, dış adrese izin vermeden.
   */
  it("anasayfa kayıt duvarının yönlendirdiği sabit yolları kabul eder", () => {
    for (const path of [
      "/",
      "/restoranlar",
      "/sepet",
      "/adreslerim",
      "/siparislerim",
      "/hesabim",
      "/bildirimler",
    ]) {
      expect(sanitizePostLoginPath(path)).toBe(path);
    }
  });

  it("dinamik işletme/sipariş yollarını biçimine göre kabul eder, biçime uymayanı reddeder", () => {
    expect(sanitizePostLoginPath("/restoran/kahve-diyari")).toBe("/restoran/kahve-diyari");
    expect(sanitizePostLoginPath("/siparis/abc-123")).toBe("/siparis/abc-123");
    // Alt yol/çapraz site payload'u: yalnızca tek bir slug segmenti kabul edilir.
    expect(sanitizePostLoginPath("/restoran/../kurucu")).toBeNull();
    expect(sanitizePostLoginPath("/restoran/a/b")).toBeNull();
    expect(sanitizePostLoginPath("/restoranlar2")).toBeNull();
  });
});
