/** "05413341694" → "0541 334 16 94"; başka biçimler olduğu gibi kalır. */
export function formatPhoneForCard(phone: string | null | undefined): string | null {
  const raw = phone?.trim();
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  const local = digits.startsWith("90") && digits.length === 12 ? `0${digits.slice(2)}` : digits;
  if (/^0\d{10}$/.test(local)) {
    return `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7, 9)} ${local.slice(9)}`;
  }
  return raw;
}
