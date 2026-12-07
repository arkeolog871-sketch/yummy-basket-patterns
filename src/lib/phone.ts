/** İşletme telefonunu `tel:` bağlantısına çevirir. Geçersizse null. */
export function toTelHref(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let compact = raw.trim().replace(/[^\d+]/g, "");
  if (!compact) return null;
  if (compact.startsWith("00")) compact = `+${compact.slice(2)}`;

  const digits = compact.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) return null;

  if (compact.startsWith("+")) return `tel:+${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `tel:+90${digits.slice(1)}`;
  if (digits.length === 10) return `tel:+90${digits}`;
  return `tel:+${digits}`;
}

/** `tel:` içine konacak rakamlar (+ dahil). */
export function toTelNumber(raw: string | null | undefined): string | null {
  const href = toTelHref(raw);
  return href ? href.slice("tel:".length) : null;
}

export { openTelHref } from "@/lib/ios";

/** WhatsApp sohbet bağlantısı (https://wa.me/905…); numara geçersizse null. */
export function toWhatsAppHref(raw: string | null | undefined): string | null {
  const number = toTelNumber(raw);
  return number ? `https://wa.me/${number.replace(/^\+/, "")}` : null;
}

/** Ekranda gösterilecek Türkiye formatı; uymuyorsa orijinal metin. */
export function formatPhoneDisplay(raw: string): string {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, "");
  const local =
    digits.length === 11 && digits.startsWith("0")
      ? digits
      : digits.length === 12 && digits.startsWith("90")
        ? `0${digits.slice(2)}`
        : digits.length === 10
          ? `0${digits}`
          : null;
  if (local && local.length === 11) {
    return `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7, 9)} ${local.slice(9)}`;
  }
  return trimmed;
}

/**
 * Telefonu rakam biçimine çevirir: Türkiye numarası "90" + 10 hane
 * ("0532 123 45 67" → "905321234567"), başında "+" olan yabancı numara
 * rakamlarıyla. Biçimi bozuksa null: başında 0 olmayan 11 haneli bir numara
 * ("54318818187") yanlış yazılmış Türkiye numarasıdır, yabancı numara diye
 * yorumlanmaz.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let compact = raw.trim().replace(/[^\d+]/g, "");
  if (!compact) return null;
  if (compact.startsWith("00")) compact = `+${compact.slice(2)}`;
  const digits = compact.replace(/\D/g, "");
  let normalized: string | null = null;
  if (compact.startsWith("+"))
    normalized = digits.length >= 10 && digits.length <= 15 ? digits : null;
  else if (digits.length === 12 && digits.startsWith("90")) normalized = digits;
  else if (digits.length === 11 && digits.startsWith("0")) normalized = `90${digits.slice(1)}`;
  else if (digits.length === 10) normalized = `90${digits}`;
  if (!normalized) return null;
  // Türkiye numarası: alan kodu 2, 3, 4 (sabit), 5 (cep) ya da 8 (0850 vb.).
  if (normalized.startsWith("90") && !/^90[2-58]\d{9}$/.test(normalized)) return null;
  return normalized;
}

/** Türkiye cep telefonu mu (05xx)? WhatsApp sabit hatta mesaj iletmez. */
export function isTurkishMobile(raw: string | null | undefined): boolean {
  const normalized = normalizePhone(raw);
  return normalized !== null && /^905\d{9}$/.test(normalized);
}

export const PHONE_FORMAT_MESSAGE =
  "Geçerli bir telefon numarası girin (ör. 0532 123 45 67 ya da 0412 711 22 00)";

export const WHATSAPP_MOBILE_MESSAGE =
  "WhatsApp sipariş bildirimi için cep telefonu gerekli (05xx ile başlayan numara).";
