import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { isGatedPath } from "@/components/auth/HomeAuthGate";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

/**
 * Kullanıcı isteği: "ilk defa girenleri ilk etapta bir kayıt sayfası
 * karşılasın. Kayıt olmayan vatandaş ana sayfaya erişemesin." HomeAuthGate
 * bunu uygular: anasayfa ve diğer müşteri sayfaları, hesap tamamlanmadan
 * (giriş + e-posta doğrulama + müşteri hesabında ad soyad) gösterilmez.
 */
describe("HomeAuthGate: anasayfa kayıt duvarı", () => {
  it("anasayfa ve müşteri sayfaları kilitli", () => {
    expect(isGatedPath("/")).toBe(true);
    expect(isGatedPath("/restoranlar")).toBe(true);
    expect(isGatedPath("/sepet")).toBe(true);
    expect(isGatedPath("/odeme")).toBe(true);
    expect(isGatedPath("/adreslerim")).toBe(true);
    expect(isGatedPath("/siparislerim")).toBe(true);
    expect(isGatedPath("/hesabim")).toBe(true);
    expect(isGatedPath("/bildirimler")).toBe(true);
  });

  it("dinamik işletme ve sipariş sayfaları da kilitli", () => {
    expect(isGatedPath("/restoran/kahve-diyari")).toBe(true);
    expect(isGatedPath("/siparis/abc123")).toBe(true);
  });

  it("yasal, indirme, başvuru ve kendi girişini zaten zorunlu kılan paneller kilitli DEĞİL", () => {
    expect(isGatedPath("/auth")).toBe(false);
    expect(isGatedPath("/isletme-basvuru")).toBe(false);
    expect(isGatedPath("/gizlilik-politikasi")).toBe(false);
    expect(isGatedPath("/kullanim-kosullari")).toBe(false);
    expect(isGatedPath("/kvkk")).toBe(false);
    expect(isGatedPath("/hizmet-saglayici-bilgileri")).toBe(false);
    expect(isGatedPath("/iptal-ve-iade")).toBe(false);
    expect(isGatedPath("/yasal")).toBe(false);
    expect(isGatedPath("/mobil")).toBe(false);
    expect(isGatedPath("/indir")).toBe(false);
    expect(isGatedPath("/kurucu")).toBe(false);
    expect(isGatedPath("/vendor/dashboard")).toBe(false);
  });

  it("hazır olma koşulu /auth sayfasının giriş-sonrası yönlendirme koşuluyla aynı: hesap + doğrulanmış e-posta + (müşteriyse) ad soyad", () => {
    const gate = read("src/components/auth/HomeAuthGate.tsx");
    expect(gate).toContain("Boolean(user?.email_confirmed_at)");
    expect(gate).toContain(
      "!isCustomerAccount || hasCompleteFullName(profileQuery.data?.full_name)",
    );
  });

  it("hazır değilse niyet (gidilecek yol) hatırlanıp /auth'a yönlendiriliyor", () => {
    const gate = read("src/components/auth/HomeAuthGate.tsx");
    expect(gate).toContain("rememberPostLoginIntent(pathname)");
    expect(gate).toMatch(/navigate\(\{\s*to:\s*"\/auth",\s*search:\s*\{\s*redirect:\s*pathname/);
  });

  it("kök bileşende Outlet, HomeAuthGate ile sarmalanmış", () => {
    const root = read("src/routes/__root.tsx");
    const start = root.indexOf("<main");
    const body = root.slice(start, root.indexOf("</main>"));
    expect(body).toContain("<HomeAuthGate>");
    expect(body).toContain("<Outlet />");
  });
});
