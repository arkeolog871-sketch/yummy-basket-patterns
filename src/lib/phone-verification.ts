/**
 * WhatsApp ile telefon doğrulaması: istemci ve sunucuda ortak, saf parçalar.
 *
 * Akış: sunucu 6 haneli kodu Meta'da "Kimlik doğrulama" (Authentication)
 * kategorisinde onaylı `telefon_dogrulama` şablonuyla gönderir; kullanıcı kodu
 * girer; doğrulanan numara kullanıcıya bağlanır (verified_phones).
 *
 * Kurucu panelindeki "Telefon doğrulaması zorunlu" anahtarı açıkken:
 * - müşteri, siparişteki telefonu bir kez doğrulamadan sipariş veremez
 *   (aynı numarayla sonraki siparişlerde tekrar sorulmaz),
 * - işletme başvurusu, iletişim telefonu doğrulanmadan gönderilemez,
 * - işletme paneli, işletmenin iletişim telefonu doğrulanmadan kullanılamaz.
 */

export const PHONE_VERIFICATION_TEMPLATE = "telefon_dogrulama" as const;

export type PhoneVerificationPurpose = "order" | "vendor" | "application";

/** Siparişte doğrulama gerektiğinde istemcinin diyaloğu açması için. */
export const PHONE_VERIFICATION_REQUIRED_CODE = "phone_verification_required" as const;

export const PHONE_VERIFICATION_REQUIRED_MESSAGE =
  "Siparişi tamamlamak için telefon numaranızı WhatsApp'a gelen kodla doğrulayın.";

export const VENDOR_PHONE_REQUIRED_MESSAGE =
  "İşletme panelini kullanmak için işletme telefonunu WhatsApp'a gelen kodla doğrulayın.";

export const APPLICATION_PHONE_REQUIRED_MESSAGE =
  "Başvuruyu göndermek için iletişim telefonunu WhatsApp'a gelen kodla doğrulayın.";

export const PHONE_NOT_MOBILE_MESSAGE =
  "Doğrulama kodu WhatsApp'tan gönderilir; WhatsApp kullanan bir cep telefonu numarası (05xx) girin.";

export const PHONE_CODE_SEND_FAILED_MESSAGE =
  "Kod WhatsApp'a gönderilemedi. Numaranın WhatsApp kullandığından emin olup tekrar deneyin.";

export const PHONE_VERIFICATION_UNAVAILABLE_MESSAGE =
  "WhatsApp doğrulaması şu anda kullanılamıyor. Lütfen daha sonra tekrar deneyin.";

/** Bir kullanıcının saatte en fazla kaç farklı numaraya kod isteyebileceği. */
export const MAX_PHONE_CODES_PER_USER_PER_HOUR = 6;

/**
 * Kimlik doğrulama şablonu ("Kodu kopyala" düğmeli): kod hem gövdeye hem
 * düğmeye aynı değerle verilir (Meta'nın istediği biçim).
 */
export function buildAuthTemplatePayload(to: string, code: string) {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "template",
    template: {
      name: PHONE_VERIFICATION_TEMPLATE,
      language: { code: "tr" },
      components: [
        { type: "body", parameters: [{ type: "text", text: code }] },
        {
          type: "button",
          sub_type: "url",
          index: "0",
          parameters: [{ type: "text", text: code }],
        },
      ],
    },
  };
}

/** Doğrulanmış numara kullanıcıya mı ait, yoksa kurucunun elle onayladığı numara mı? */
export function isPhoneVerifiedFor(
  rows: ReadonlyArray<{ phone: string; user_id: string | null }>,
  phone: string,
  userId: string,
): boolean {
  return rows.some(
    (row) => row.phone === phone && (row.user_id === null || row.user_id === userId),
  );
}

/** İşletme telefonu doğrulandı mı: doğrulanan numara bugünkü iletişim numarasıyla aynı olmalı. */
export function isRestaurantPhoneVerified(
  verifiedNumber: string | null | undefined,
  contactPhoneNormalized: string | null,
): boolean {
  return Boolean(
    verifiedNumber && contactPhoneNormalized && verifiedNumber === contactPhoneNormalized,
  );
}

/** Ekranda numaranın yalnız ilk ve son dört hanesi: "0532 *** 45 67". */
export function maskPhoneForDisplay(normalized: string): string {
  const local = normalized.startsWith("90") ? `0${normalized.slice(2)}` : normalized;
  if (local.length !== 11) return local;
  return `${local.slice(0, 4)} *** ${local.slice(7, 9)} ${local.slice(9)}`;
}

// ------------------------------------------------- kod kaydının sahipliği

export const PHONE_CODE_PENDING_FOR_OTHER_MESSAGE =
  "Bu numaraya az önce bir doğrulama kodu gönderildi. Lütfen birkaç dakika sonra tekrar deneyin.";

type CodeOwnership = {
  user_id: string | null;
  code_hash: string | null;
  expires_at: string | null;
};

/** Kod kaydı bu hesabın isteğiyle mi oluştu? Kayıt yoksa deneme de yapılamaz. */
export function codeRowBelongsTo(row: CodeOwnership | null, userId: string): boolean {
  return Boolean(row && row.user_id && row.user_id === userId);
}

/**
 * Numara için BAŞKA bir hesabın süresi dolmamış kodu bekliyor mu? Bekliyorsa
 * yeni kod istenemez; süre dolunca numara yeniden istenebilir.
 */
export function pendingCodeOwnedByOther(
  row: CodeOwnership | null,
  userId: string,
  nowMs: number,
): boolean {
  if (!row || !row.user_id || row.user_id === userId) return false;
  if (!row.code_hash || !row.expires_at) return false;
  return Date.parse(row.expires_at) > nowMs;
}
