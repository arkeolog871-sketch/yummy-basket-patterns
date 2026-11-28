import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

/**
 * Kullanıcı isteği: "Bu sayfa açılınca ana sayfaya ulaşmadan tüm izinler
 * vatandaşa sunulsun." Kayıt tamamlandıktan (ad soyad dahil) sonra, anasayfaya
 * geçmeden önce bildirim ve konum izni tek ekranda istenir — hesap başına bir
 * kez. İzin reddedilse de "Devam et" her zaman açıktır (App Store/Play
 * incelemesi izni zorla kabul ettirmeyi reddeder).
 */
describe("kayıt kapısı: tek seferlik izinler adımı", () => {
  const authPage = read("src/routes/auth.tsx");
  const onboarding = read("src/components/auth/OnboardingPermissions.tsx");
  const seenHelper = read("src/lib/onboarding-permissions.ts");
  const pushStorage = read("src/lib/push-prompt-storage.ts");

  it("varsayılan sekme artık 'Kayıt ol' — bu sayfa artık yalnızca bir seçenek değil, zorunlu kapı", () => {
    expect(authPage).toContain('useState<"signin" | "signup">("signup")');
  });

  it("izinler adımı yalnızca müşteri hesabında, ad soyad tamamlandıktan SONRA ve hesap başına bir kez gösteriliyor", () => {
    const fullNameIdx = authPage.indexOf("setNeedsFullName(false);");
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

  it("bildirim kartı, kayan bildirim istemiyle AYNI depoyu kullanıyor (çift sormayı önler)", () => {
    expect(onboarding).toContain('from "@/lib/push-prompt-storage"');
    expect(onboarding).toContain("writePushPromptState(user.id,");
    // Zaten kayıtlı bir cihaz varsa kart baştan "verildi" gösterir, tekrar sormaz.
    expect(onboarding).toContain("getMyPushRegistrationStatus");
    expect(onboarding).toContain("status.hasDevice");
  });

  it("konum kartı tarayıcı Geolocation API'sini kullanıyor", () => {
    expect(onboarding).toContain("navigator.geolocation.getCurrentPosition");
  });

  it("'Devam et' her zaman tıklanabilir — izin reddi akışı tıkamıyor (zorla izin istemek mağaza incelemesinden geçmez)", () => {
    const continueButton = onboarding.slice(onboarding.lastIndexOf("<Button"));
    expect(continueButton).not.toContain("disabled");
    expect(continueButton).toContain("Devam et");
  });

  it("iOS/Android native bildirim isteği, mevcut soft-ask yardımcılarını (PushPermissionPrompt ile aynı) tekrar kullanıyor", () => {
    expect(onboarding).toContain("hasNativeIosPush");
    expect(onboarding).toContain("requestNativeIosNotificationPermission");
    expect(onboarding).toContain("waitForNativeIosToken");
  });

  it("push-prompt-storage: paylaşılan modül hem kayan karttan hem izinler adımından içe aktarılıyor", () => {
    const prompt = read("src/components/notifications/PushPermissionPrompt.tsx");
    expect(prompt).toContain('from "@/lib/push-prompt-storage"');
    expect(pushStorage).toContain("export function readPushPromptState");
    expect(pushStorage).toContain("export function writePushPromptState");
  });
});
