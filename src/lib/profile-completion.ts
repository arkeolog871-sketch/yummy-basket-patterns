import { hasCompleteFullName } from "./name-validation";
import { isTurkishMobile } from "./phone";

/**
 * Müşteri hesabının tamam sayılması için ad soyad VE cep telefonu gerekir
 * (8 Aralık 2026, sahibin kararı: kayıtta telefon zorunlu). Telefon kayıt
 * formunda istenir; Google/Apple ile girenlerden ve telefonu olmayan eski
 * hesaplardan giriş sonrası bir kez istenir. Cep numarası olmalı: siparişler
 * ve duyurular WhatsApp'tan yürüyor, sabit hatta WhatsApp çalışmaz.
 */

/**
 * Telefon zorunluluğu şimdilik askıda (9 Aralık 2026, sahibin kararı): kayıtta
 * telefon isteğe bağlı, giriş sonrası telefon sorulmaz. Girilen numara yine
 * cep numarası olmalı. Yeniden açmak için `true` yapılır.
 */
export const PROFILE_PHONE_REQUIRED: boolean = false;

export const PROFILE_PHONE_MESSAGE =
  "Cep telefonu numaranızı girin (05xx xxx xx xx). Sipariş ve duyurular WhatsApp'tan yürür.";

export function hasProfilePhone(phone: string | null | undefined): boolean {
  return isTurkishMobile(phone);
}

export function isProfileComplete(
  profile: { full_name?: string | null; phone?: string | null } | null | undefined,
): boolean {
  return (
    hasCompleteFullName(profile?.full_name) &&
    (!PROFILE_PHONE_REQUIRED || hasProfilePhone(profile?.phone))
  );
}
