/**
 * Kayıt kapısındaki "İzinler" adımı yalnızca hesap başına BİR kez gösterilir
 * (bildirim/konum izinleri cihaz düzeyinde; her girişte tekrar sormanın
 * anlamı yok). "Devam et" ile kapatılınca bir daha hiç çıkmaz — izin
 * verilsin ya da verilmesin, karar kaydedilmiştir.
 */
const SEEN_KEY = (userId: string) => `silvan.onboarding-permissions.v1.${userId}`;

export function hasSeenOnboardingPermissions(userId: string): boolean {
  try {
    return window.localStorage.getItem(SEEN_KEY(userId)) === "1";
  } catch {
    return false;
  }
}

export function markOnboardingPermissionsSeen(userId: string): void {
  try {
    window.localStorage.setItem(SEEN_KEY(userId), "1");
  } catch {
    /* gizli sekme */
  }
}
