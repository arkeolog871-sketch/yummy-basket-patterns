import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

/**
 * Uygulama indirme QR kodu: basılı QR'lar https://uygulamamcebimde.online/uygulama
 * adresini gösteriyor. Adres ve yönlendirme bozulursa basılmış afişler çöp olur.
 */
describe("uygulama indirme QR kodu", () => {
  const page = read("src/routes/uygulama.tsx");

  it("/uygulama adresi var ve Android'i Play'e, iPhone'u App Store'a yönlendiriyor", () => {
    expect(page).toContain('createFileRoute("/uygulama")');
    expect(page).toContain("scripts: [{ children: redirectScript }]");
    expect(page).toContain("/Android/i.test(u)");
    expect(page).toContain("location.replace(${JSON.stringify(APP_STORE_URL)})");
  });

  it("uygulamanın içinden açılınca yönlendirmiyor", () => {
    expect(page).toContain("if(w.SilvanNative||(w.Capacitor");
  });

  it("basılacak QR dosyaları ve afiş yayında", () => {
    for (const file of [
      "public/qr/uygulama-qr.svg",
      "public/qr/silvan-cebimde-uygulama-qr.png",
      "public/qr/silvan-cebimde-uygulama-qr.svg",
      "public/qr/silvan-cebimde-qr-afis.pdf",
      "public/qr/silvan-cebimde-qr-afis.png",
    ]) {
      expect(existsSync(resolve(__dirname, "../..", file)), file).toBe(true);
    }
  });

  it("kayıt duvarı /uygulama'yı kapatmıyor (QR okutan herkes görebilmeli)", () => {
    const gate = read("src/components/auth/HomeAuthGate.tsx");
    expect(gate).not.toContain('"/uygulama"');
  });
});
