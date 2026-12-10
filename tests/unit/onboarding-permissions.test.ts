import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

/**
 * Kullanıcı isteği: "Bu sayfa açılınca ana sayfaya ulaşmadan tüm izinler
 * vatandaşa sunulsun." Kayıt tamamlandıktan (ad soyad dahil) sonra, anasayfaya
 * geçmeden önce konum izni istenir — hesap başına bir kez. Bildirim izni artık
 * yok: sipariş bilgilendirmesi WhatsApp'tan (7 Aralık 2026). İzin reddedilse de "Devam et" her zaman açıktır (App Store/Play
 * incelemesi izni zorla kabul ettirmeyi reddeder).
 */
describe("kayıt kapısı: tek seferlik izinler adımı", () => {
  const authPage = read("src/routes/auth.tsx");
  const onboarding = read("src/components/auth/OnboardingPermissions.tsx");
  const seenHelper = read("src/lib/onboarding-permissions.ts");

  it("sekme yok: giriş ve kayıt aynı sayfada iki ayrı bölüm (10 Aralık 2026)", () => {
    expect(authPage).toContain('data-testid="auth-signin-section"');
    expect(authPage).toContain('data-testid="auth-signup-section"');
  });

  it("izinler adımı yalnızca müşteri hesabında, ad soyad tamamlandıktan SONRA ve hesap başına bir kez gösteriliyor", () => {
    const fullNameIdx = authPage.indexOf("setNeedsProfile(false);");
    const permissionsIdx = authPage.indexOf("setNeedsPermissions(true);");
    const navigateIdx = authPage.indexOf("Rolün varsayılan hedefi");
    expect(fullNameIdx).toBeGreaterThan(-1);
    expect(permissionsIdx).toBeGreaterThan(fullNameIdx);
    expect(navigateIdx).toBeGreaterThan(permissionsIdx);
    expect(authPage).toContain(
      "if (isCustomerAccount && !permissionsAcknowledged && !hasSeenOnboardingPermissions(user.id)) {",
    );
  });

  it("'Devam et' kararı localStorage'a yazıp bir daha göstermiyor", () => {
    expect(authPage).toContain("markOnboardingPermissionsSeen(user.id)");
    expect(authPage).toContain("setPermissionsAcknowledged(true)");
  });

  it("onboarding-permissions: anahtar hesap başına, bir kez görüldü/görülmedi dışında bir şey saklamıyor", () => {
    expect(seenHelper).toContain("silvan.onboarding-permissions.v1.");
    expect(seenHelper).toContain("export function hasSeenOnboardingPermissions");
    expect(seenHelper).toContain("export function markOnboardingPermissionsSeen");
  });

  it("bildirim izni istenmiyor (telefon bildirimi kaldırıldı)", () => {
    expect(onboarding).not.toContain("Notification");
    expect(onboarding).not.toContain("push");
    expect(onboarding).not.toContain("Bildirimler");
  });

  it("konum kartı tarayıcı Geolocation API'sini kullanıyor", () => {
    expect(onboarding).toContain("navigator.geolocation.getCurrentPosition");
  });

  it("'Devam et' her zaman tıklanabilir — izin reddi akışı tıkamıyor (zorla izin istemek mağaza incelemesinden geçmez)", () => {
    const continueButton = onboarding.slice(onboarding.lastIndexOf("<Button"));
    expect(continueButton).not.toContain("disabled");
    expect(continueButton).toContain("Devam et");
  });
});
