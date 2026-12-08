import { z } from "zod";

/**
 * Satıcının (işletmenin) resmî kimliği: ödeme sayfasındaki satıcı kutusunda
 * müşteriye gösterilir. Şimdilik isteğe bağlı; aidat dönemine geçerken
 * (fatura için vergi/TC numarası gerekecek) zorunlu yapılabilir.
 *
 * Veritabanı sütunları `restaurants` tablosunda: legal_entity_type,
 * legal_name, tax_office, tax_no, mersis_no. `tax_no` istemci rollerine
 * kapalıdır; yalnız şirketlerin vergi numarası satıcı kutusunda gösterilir
 * (şahıs işletmesinde vergi numarası TC kimlik numarasıdır, gösterilmez).
 */

export const SELLER_TYPES = {
  sahis: "Şahıs işletmesi (vergi mükellefi)",
  sirket: "Şirket (Ltd., A.Ş. vb.)",
  esnaf_muafiyeti: "Esnaf muafiyeti (muafiyet belgeli)",
  kayitsiz: "Henüz vergi kaydı yok",
} as const;

export type SellerType = keyof typeof SELLER_TYPES;

export const SELLER_TYPE_KEYS = Object.keys(SELLER_TYPES) as SellerType[];

export function isSellerType(value: unknown): value is SellerType {
  return typeof value === "string" && value in SELLER_TYPES;
}

/** TC kimlik numarası kontrol haneleri. */
export function isValidTckn(value: string): boolean {
  if (!/^[1-9]\d{10}$/.test(value)) return false;
  const d = value.split("").map(Number);
  const odd = d[0]! + d[2]! + d[4]! + d[6]! + d[8]!;
  const even = d[1]! + d[3]! + d[5]! + d[7]!;
  const tenth = (((odd * 7 - even) % 10) + 10) % 10;
  const eleventh = d.slice(0, 10).reduce((sum, digit) => sum + digit, 0) % 10;
  return d[9] === tenth && d[10] === eleventh;
}

/** Vergi kimlik numarası (10 hane) kontrol hanesi. */
export function isValidVkn(value: string): boolean {
  if (!/^\d{10}$/.test(value)) return false;
  const d = value.split("").map(Number);
  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    const tmp = (d[i]! + 10 - (i + 1)) % 10;
    let v = (tmp * 2 ** (10 - (i + 1))) % 9;
    if (tmp !== 0 && v === 0) v = 9;
    sum += v;
  }
  return (10 - (sum % 10)) % 10 === d[9];
}

export const TAX_NO_MESSAGE =
  "Vergi numarası 10 haneli, TC kimlik numarası 11 haneli olmalı; numarayı kontrol edin.";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => (value ? value : null));

const digitsOrNull = z
  .string()
  .trim()
  .max(30)
  .nullable()
  .transform((value) => (value ? value.replace(/\D/g, "") || null : null));

export const sellerIdentitySchema = z
  .object({
    legal_entity_type: z.enum(SELLER_TYPE_KEYS as [SellerType, ...SellerType[]]).nullable(),
    legal_name: optionalText(200),
    tax_office: optionalText(120),
    tax_no: digitsOrNull.refine(
      (value) => value === null || isValidVkn(value) || isValidTckn(value),
      TAX_NO_MESSAGE,
    ),
    mersis_no: digitsOrNull.refine(
      (value) => value === null || /^\d{16}$/.test(value),
      "MERSİS numarası 16 haneli olmalı.",
    ),
  })
  .strict();

export type SellerIdentityInput = z.input<typeof sellerIdentitySchema>;
export type SellerIdentity = z.output<typeof sellerIdentitySchema>;

/**
 * Türe göre anlamsız alanları temizler: vergi kaydı olmayan işletmenin vergi
 * dairesi/numarası, şirket olmayanın MERSİS numarası kalmaz.
 */
export function normalizeSellerIdentity(identity: SellerIdentity): SellerIdentity {
  const type = identity.legal_entity_type;
  if (type === "kayitsiz") {
    return { ...identity, tax_office: null, tax_no: null, mersis_no: null };
  }
  if (type !== "sirket") return { ...identity, mersis_no: null };
  return identity;
}

/** Satıcı kutusunda vergi numarası yalnız şirketlerde gösterilir. */
export function publicTaxNo(type: string | null | undefined, taxNo: string | null | undefined) {
  return type === "sirket" && taxNo ? taxNo : null;
}

/** Formdaki alanlar (boş metin = girilmedi). */
export type SellerIdentityFormState = {
  legal_entity_type: SellerType | "";
  legal_name: string;
  tax_office: string;
  tax_no: string;
  mersis_no: string;
};

export const EMPTY_SELLER_IDENTITY: SellerIdentityFormState = {
  legal_entity_type: "",
  legal_name: "",
  tax_office: "",
  tax_no: "",
  mersis_no: "",
};

export function sellerIdentityInput(form: SellerIdentityFormState): SellerIdentityInput {
  return {
    legal_entity_type: form.legal_entity_type || null,
    legal_name: form.legal_name || null,
    tax_office: form.tax_office || null,
    tax_no: form.tax_no || null,
    mersis_no: form.mersis_no || null,
  };
}
