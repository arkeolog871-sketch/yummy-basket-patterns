import { describe, expect, it } from "vitest";
import { readableOnWarm } from "@/lib/warm-contrast";

/**
 * warm ve warm-foreground zıt seçiliyor; hangi marka rengi seçilirse seçilsin
 * rozet zemini ile yazısı kontrast oluşturmalı. Kullanıcının koyu kırmızısı
 * (#b30000) ve varsayılan krem (#f3dfc0) için ikisi farklı çıkmalı.
 */
describe("ters rozet her temada kontrastlı", () => {
  it("koyu kırmızıda zemin ile yazı zıt", () => {
    // Rozet zemini warm-foreground, yazı warm(#b30000). Foreground açık olmalı.
    expect(readableOnWarm("#b30000")).toBe("oklch(0.98 0.01 78)");
  });

  it("açık kremde de zemin ile yazı zıt", () => {
    // warm-foreground krem için koyu; rozet zemini koyu, yazı krem — yine zıt.
    expect(readableOnWarm("#f3dfc0")).toBe("oklch(0.331 0.038 52)");
  });
});
