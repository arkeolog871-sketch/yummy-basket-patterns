import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

/**
 * YAŞANDI (canlı, veritabanı incelemesiyle doğrulandı): bir Google
 * hesabının kendi profil adı tek kelimeydi (yalnızca "İsmail", soyadsız).
 * Google OAuth'ta bu değer `user_metadata.full_name`/`name` olarak aynen
 * geliyor ve `fillFullNameFromProvider` bunu HİÇ KONTROL ETMEDEN
 * `profiles.full_name`'e yazıyordu — "ad soyad tamamlandı" sayılıp kayıt
 * kapısını (hem /auth hem HomeAuthGate) atlatıyordu.
 *
 * Artık sağlayıcıdan gelen aday da elle tamamlama ekranındakiyle AYNI
 * kurala (checkFullName / hasCompleteFullName: ad VE soyad birlikte)
 * tabi; geçmezse hiç kaydedilmiyor, profil boş kalıyor ve kapı kullanıcıyı
 * gerçek ad soyadını elle girmeye yönlendiriyor.
 */
describe("sosyal girişte otomatik ad doldurma: sağlayıcı adı da ad+soyad kuralına tabi", () => {
  const socialProfile = read("src/lib/social-profile.ts");

  it("hasCompleteFullName import edilip kullanılıyor", () => {
    expect(socialProfile).toContain('from "@/lib/name-validation"');
    expect(socialProfile).toContain("hasCompleteFullName");
  });

  it("aday ad soyad kuralını geçmezse profile hiç yazılmıyor", () => {
    const start = socialProfile.indexOf("export async function fillFullNameFromProvider");
    const body = socialProfile.slice(start);
    expect(body).toContain("if (!hasCompleteFullName(fullName)) return;");
    // Eski, kontrolsüz "sadece boş mu" kontrolü artık yok.
    expect(body).not.toContain("if (!fullName) return;");
  });
});
