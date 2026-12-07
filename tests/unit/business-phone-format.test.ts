import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { isTurkishMobile, normalizePhone } from "@/lib/phone";
import { toWhatsAppId } from "@/lib/whatsapp";
import { vendorProfileSchema } from "@/lib/vendor-profile";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

/**
 * YAŞANDI (7 Aralık 2026): KIRMAZ TARIM'ın telefonu "54318818187" kayıtlıydı
 * (başında 0 yok, bir hane fazla). Eski kontrol yalnız karakterlere bakıyordu;
 * WhatsApp bildirimi açılsaydı mesaj +54 (Arjantin) numarasına gidebilirdi.
 * Üç işletmenin numarası da sabit hattı; WhatsApp sabit hatta mesaj iletmez.
 */
describe("işletme telefonu biçimi", () => {
  it("Türkiye numaraları tek biçime çevriliyor", () => {
    expect(normalizePhone("0532 123 45 67")).toBe("905321234567");
    expect(normalizePhone("+90 (532) 123-45-67")).toBe("905321234567");
    expect(normalizePhone("5321234567")).toBe("905321234567");
    expect(normalizePhone("905321234567")).toBe("905321234567");
    expect(normalizePhone("0412 711 22 00")).toBe("904127112200");
    expect(normalizePhone("0850 885 43 98")).toBe("908508854398");
  });

  it("biçimi bozuk numara reddediliyor (yabancı numara sanılmıyor)", () => {
    expect(normalizePhone("54318818187")).toBe(null);
    expect(normalizePhone("0532 123 45")).toBe(null);
    expect(normalizePhone("0123 456 78 90")).toBe(null);
    expect(normalizePhone("")).toBe(null);
    expect(toWhatsAppId("54318818187")).toBe(null);
  });

  it("yabancı numara yalnız + ile", () => {
    expect(normalizePhone("+49 151 23456789")).toBe("4915123456789");
    expect(toWhatsAppId("+49 151 23456789")).toBe("4915123456789");
  });

  it("WhatsApp yalnız cep telefonuna; sabit hat ve 0850 olmaz", () => {
    expect(isTurkishMobile("0532 123 45 67")).toBe(true);
    expect(isTurkishMobile("0412 711 22 00")).toBe(false);
    expect(toWhatsAppId("0412 711 22 00")).toBe(null);
    expect(toWhatsAppId("0850 885 43 98")).toBe(null);
    expect(toWhatsAppId("0532 123 45 67")).toBe("905321234567");
  });

  it("işletme profil formu bozuk numarayı kabul etmiyor, sabit hattı ediyor", () => {
    const base = {
      tagline: "",
      cuisines: [],
      contact_person: "Ali Veli",
      mobile_service: false,
      address: "",
      district: "Merkez",
      city: "Silvan",
      latitude: null,
      longitude: null,
      maps_url: "",
    };
    const bad = vendorProfileSchema.safeParse({ ...base, contact_phone: "54318818187" });
    expect(bad.success).toBe(false);
    const landline = vendorProfileSchema.safeParse({ ...base, contact_phone: "0412 711 22 00" });
    if (!landline.success) {
      // Yalnız telefon alanı sorun çıkarmamalı (diğer alanların kuralları ayrı).
      expect(landline.error.issues.some((issue) => issue.path[0] === "contact_phone")).toBe(false);
    }
  });

  it("aynı kural kurucu formunda, başvuruda ve işletme profilinde", () => {
    for (const path of [
      "src/lib/founder.functions.ts",
      "src/lib/business-applications.functions.ts",
      "src/lib/vendor-profile.ts",
    ]) {
      expect(read(path), path).toContain(
        ".refine((value) => normalizePhone(value) !== null, PHONE_FORMAT_MESSAGE)",
      );
    }
  });

  it("WhatsApp bildirimi açıksa numara cep olmalı; işletme sabit hatta geçerse kapanıyor", () => {
    const founder = read("src/lib/founder.functions.ts");
    expect(founder).toContain("throw new Error(WHATSAPP_MOBILE_MESSAGE);");
    const profile = read("src/lib/vendor-profile.functions.ts");
    expect(profile).toContain("{ whatsapp_order_alerts: false }");
    const form = read("src/routes/kurucu.tsx");
    expect(form).toContain('data-testid="business-phone-error"');
    expect(form).toContain('data-testid="business-whatsapp-mobile"');
  });
});
