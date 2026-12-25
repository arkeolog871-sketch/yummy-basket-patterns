/**
 * Sonuçlanmış kayıtlar yeniden açılamaz: teslim edilmiş/iptal edilmiş sipariş,
 * sonuçlanmış şikâyet, karara bağlanmış iade ve kapatılmış güvenlik olayı.
 * Aynı kural şikâyet, iade ve olay tablolarında veritabanı tetikleyicisiyle de
 * korunur (göç 0021); buradaki listeler sunucu işlemlerinin koşullu
 * güncellemesinde kullanılır.
 */
export const ORDER_FINAL_STATUSES = ["delivered", "cancelled"] as const;
export const COMPLAINT_FINAL_STATUSES = ["RESOLVED", "REJECTED", "REFUNDED"] as const;
export const REFUND_FINAL_STATUSES = ["approved", "partially_approved", "rejected"] as const;

export const ORDER_FINAL_MESSAGE =
  "Teslim edilmiş veya iptal edilmiş siparişin durumu değiştirilemez.";
export const COMPLAINT_FINAL_MESSAGE = "Şikâyet bulunamadı ya da zaten sonuçlandırılmış.";
export const REFUND_FINAL_MESSAGE = "İade talebi bulunamadı ya da zaten karara bağlanmış.";
export const INCIDENT_REOPEN_MESSAGE =
  "Kapatılmış olay yeniden açılamaz; gerekirse yeni bir olay kaydı açın.";
export const DEVICE_HELD_MESSAGE =
  "Bu cihaz başka bir yetkili hesabında bildirim alıyor. Önce o hesapta bildirimleri kapatın.";

export function isOrderFinal(status: string): boolean {
  return (ORDER_FINAL_STATUSES as readonly string[]).includes(status);
}

export function isComplaintFinal(status: string): boolean {
  return (COMPLAINT_FINAL_STATUSES as readonly string[]).includes(status);
}

export function isRefundFinal(status: string): boolean {
  return (REFUND_FINAL_STATUSES as readonly string[]).includes(status);
}

/** Kapatılmış olayın durumu yalnız "closed" kalabilir. */
export function isIncidentReopen(current: string, next: string): boolean {
  return current === "closed" && next !== "closed";
}

/** PostgREST `not.in` süzgeci için liste: `(a,b)`. */
export function notInList(values: readonly string[]): string {
  return `(${values.join(",")})`;
}

/**
 * Başka bir hesaba kayıtlı bildirim jetonu yalnız o hesap artık yetkili
 * değilse devralınır; hâlâ yetkili olan birinin kaydı silinmez.
 */
export function canTakeOverDeviceToken(holderIsStaff: boolean): boolean {
  return !holderIsStaff;
}
