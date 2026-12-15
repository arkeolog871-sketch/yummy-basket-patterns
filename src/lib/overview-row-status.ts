/**
 * Ayrıntı listelerinde satır rengi, satırda yazan cümleden gelir.
 *
 * 15 Aralık 2026, sahibin kararı: aynı cümle her satırda aynı rengi, farklı
 * cümle farklı rengi taşır. Renk, cümlenin söylemediği bir bilgiyi (örneğin
 * vitrinin boş olmasını) sessizce eklememeli; o bilgi ayrı bir satırda yazılır.
 */

export type OverviewRowTone = "ok" | "warn" | null;

export type OverviewRowStatus = {
  meta: string;
  tone: OverviewRowTone;
};

/**
 * İşletmenin sipariş alma yolu: WhatsApp cebi, yalnız sabit hat ya da hiç telefon.
 *
 * `canNotifyViaWhatsApp` numaranın WhatsApp'ta kullanılabildiğini,
 * `hasAnyPhone` işletmede hiç telefon olup olmadığını söyler.
 */
export function orderContactStatus(
  canNotifyViaWhatsApp: boolean,
  hasAnyPhone: boolean,
): OverviewRowStatus {
  if (canNotifyViaWhatsApp) {
    return { meta: "WhatsApp'tan sipariş alır", tone: "ok" };
  }
  if (hasAnyPhone) {
    return { meta: "cep numarası yok", tone: "warn" };
  }
  return { meta: "telefon yok", tone: null };
}
