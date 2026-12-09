import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { checkFullName } from "@/lib/name-validation";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

/**
 * YAŞANDI: kayıt kapısındaki "Adınızı tamamlayın" ekranına yalnızca tek
 * kelime ("İsmail") yazılıp gönderildi. Sunucu (checkFullName) bunu zaten
 * reddediyordu (ad VE soyad gerekir) ama istemci bunu ağ turu beklemeden,
 * net bir mesajla erkenden yakalamıyordu — kullanıcı neden reddedildiğini
 * anlamadan vazgeçti, hesap isimsiz kaldı.
 *
 * Not: Apple'ın web/Supabase üzerinden OAuth girişi (startAppleOAuth/
 * completeAppleOAuthFromCallback) ismi ASLA user_metadata'ya koymaz —
 * Apple adı yalnızca native ilk yetkilendirmede, bir kerelik native kimlik
 * bilgisiyle verir (bkz. social-profile.ts'in kendi açıklaması). Bu yüzden
 * web'den Apple ile giren her kullanıcı adını MUTLAKA elle yazmak zorunda;
 * bu bir hata değil, Apple'ın gizlilik tasarımının sonucu.
 */
describe("ad soyad tamamlama: tek kelime erken ve net şekilde reddediliyor", () => {
  const authPage = read("src/routes/auth.tsx");

  it("sunucu (checkFullName) tek kelimeyi reddeder, ad VE soyad ister", () => {
    expect(checkFullName("İsmail").ok).toBe(false);
    expect(checkFullName("İsmail Simpil").ok).toBe(true);
  });

  it("istemci aynı kuralı ağ turu beklemeden, açık bir mesajla erkenden uyguluyor", () => {
    // Tamamlama formu /auth ve FullNameGate'te ortak bileşen.
    const body = read("src/components/auth/ProfileCompletionForm.tsx");
    expect(body).toContain('!trimmedName.includes(" ")');
    expect(body).toContain("Ad ve soyadınızı birlikte yazın");
  });

  it("giriş alanında örnek biçim ipucu (placeholder) var", () => {
    expect(read("src/components/auth/ProfileCompletionForm.tsx")).toContain(
      'placeholder="Ad Soyad (ör. Ahmet Yılmaz)"',
    );
  });
});
