import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { hasCompleteFullName } from "@/lib/name-validation";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

/**
 * YAŞANDI (canlı): "ad soyad zorunlu" kuralı eklenmeden önce oluşturulmuş
 * bir hesapta (silvancebimde@gmail.com, 25 Kas'ta açılmış) profiles.full_name
 * tek kelimeydi ("İsmail") — bu değer hiçbir zaman checkFullName'den
 * geçmemişti. Kapı (hem /auth'un kendi needsFullName kontrolü hem
 * HomeAuthGate) yalnızca "boş mu" diye baktığı için bu hesap "ad soyad
 * tamamlanmış" sayılıp anasayfaya geçebiliyordu — oysa gerçek bir ad soyad
 * hiç girilmemişti. Artık her iki kontrol de checkFullName ile AYNI kuralı
 * (ad VE soyad) uyguluyor; eski/tek kelimelik kayıtlar da tamamlanana kadar
 * kilitli kalıyor.
 */
describe("ad soyad tamamlama: eski tek kelimelik kayıtlar da kilitli kalıyor", () => {
  const authPage = read("src/routes/auth.tsx");
  const gate = read("src/components/auth/HomeAuthGate.tsx");

  it("hasCompleteFullName tek kelimeyi eksik sayar, ad+soyadı tamamlanmış sayar", () => {
    expect(hasCompleteFullName("İsmail")).toBe(false);
    expect(hasCompleteFullName("")).toBe(false);
    expect(hasCompleteFullName(null)).toBe(false);
    expect(hasCompleteFullName(undefined)).toBe(false);
    expect(hasCompleteFullName("İsmail Simpil")).toBe(true);
  });

  it("/auth'un tamamlama kontrolü hasCompleteFullName'i (profil kuralı içinde) kullanıyor", () => {
    expect(authPage).toContain("if (!isProfileComplete(profileQuery.data)) {");
    expect(read("src/lib/profile-completion.ts")).toContain(
      "return hasCompleteFullName(profile?.full_name) && hasProfilePhone(profile?.phone);",
    );
  });

  it("HomeAuthGate'in hazır olma koşulu da aynı profil kuralını kullanıyor", () => {
    expect(gate).toContain("!isCustomerAccount || isProfileComplete(profileQuery.data)");
  });
});
