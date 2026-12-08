import { z } from "zod";
import { PHONE_FORMAT_MESSAGE, normalizePhone } from "./phone";
import type { DeliveryType } from "./delivery";
import { parseDecimalInput } from "./decimal-input";

/**
 * İşletmenin kendi panelinden düzenleyebildiği bilgiler.
 *
 * İsim ve kategori BİLEREK yok: ikisi de kurucu/sayfa yöneticisi onayından
 * geçiyor (isim paylaşım bağlantısını ve aramayı, kategori ana sayfa
 * filtrelerini belirliyor). E-posta da yok: giriş hesabının kimliği, panelden
 * değişirse hesap ile işletme bağı kopar. Yayın durumu, puan ve sıra da
 * kurucu tarafında kalıyor. Resmî satıcı bilgileri (unvan, vergi) ayrı bir
 * kartla kaydedilir (seller-identity.ts).
 *
 * Şema `.strict()`: istemci bu listede olmayan bir alan gönderirse (ör. `name`)
 * istek reddedilir, sessizce yok sayılmaz.
 */

const timeField = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Saati SS:DD biçiminde girin (ör. 09:00)")
  .nullable();

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => (value ? value : null));

export const vendorProfileSchema = z
  .object({
    tagline: optionalText(160),
    cuisines: z.array(z.string().trim().min(1).max(30)).max(8),
    contact_person: z.string().trim().min(2, "Yetkili ad soyad girin").max(120),
    contact_phone: z
      .string()
      .trim()
      .max(30)
      .refine((value) => normalizePhone(value) !== null, PHONE_FORMAT_MESSAGE),
    mobile_service: z.boolean(),
    address: optionalText(240),
    district: z.string().trim().min(2, "İlçe girin").max(80),
    city: z.string().trim().min(2, "İl girin").max(80),
    latitude: z.number().min(-90).max(90).nullable(),
    longitude: z.number().min(-180).max(180).nullable(),
    maps_url: optionalText(500).refine(
      (value) => value === null || /^https?:\/\//i.test(value),
      "Harita bağlantısı http ile başlamalı",
    ),
    opens_at: timeField,
    closes_at: timeField,
    onsite_only: z.boolean(),
    delivery_type: z.enum(["kurye", "kargo", "gel_al"]),
    delivery_fee: z.number().min(0).max(10000),
    min_order: z.number().min(0).max(100000),
    delivery_minutes: z.number().int().min(0).max(600),
  })
  .strict();

export type VendorProfileInput = z.input<typeof vendorProfileSchema>;
export type VendorProfile = z.output<typeof vendorProfileSchema>;

/** Panelde kilitli gösterilen, yalnız kurucunun değiştirebildiği alanlar. */
export const VENDOR_LOCKED_FIELDS = [
  "name",
  "category",
  "sector",
  "slug",
  "contact_email",
] as const;

/**
 * Kaydetmeden önce birbirine bağlı alanları tutarlı hâle getirir (kurucu
 * panelindeki kurallarla aynı):
 * - İş yeri yoksa eski adres/konum kalmaz; müşteriyi yanlış yere götürürdü.
 * - Yerinde hizmette teslimat ücreti ve min. sepet anlamsız, 0'a sabitlenir.
 * - Gel-al'da adrese teslimat yok, ücret 0.
 * - Saatlerden yalnız biri girildiyse ikisi de boşaltılır (yarım saat bilgisi
 *   "açık/kapalı" hesabını bozuyordu).
 * - Enlem/boylamdan yalnız biri varsa ikisi de boşaltılır.
 */
export function normalizeVendorProfile(profile: VendorProfile): VendorProfile {
  const next = { ...profile, cuisines: [...new Set(profile.cuisines)] };
  if (next.mobile_service) {
    next.address = null;
    next.latitude = null;
    next.longitude = null;
    next.maps_url = null;
  }
  if (next.latitude === null || next.longitude === null) {
    next.latitude = null;
    next.longitude = null;
  }
  if (next.onsite_only) {
    next.delivery_fee = 0;
    next.min_order = 0;
  }
  if (next.delivery_type === "gel_al") next.delivery_fee = 0;
  if (!next.opens_at || !next.closes_at) {
    next.opens_at = null;
    next.closes_at = null;
  }
  return next;
}

/** Formun metin hâli: sayı alanları yazılırken virgül/boşluk kabul edilsin diye metin. */
export type VendorProfileForm = {
  tagline: string;
  cuisines: string;
  contact_person: string;
  contact_phone: string;
  mobile_service: boolean;
  address: string;
  district: string;
  city: string;
  latitude: string;
  longitude: string;
  maps_url: string;
  opens_at: string;
  closes_at: string;
  onsite_only: boolean;
  delivery_type: DeliveryType;
  delivery_fee: string;
  min_order: string;
  delivery_minutes: string;
};

/** Metin formunu sunucu şemasına çevirir; okunamayan alan için Türkçe hata döner. */
export function formToProfile(form: VendorProfileForm): VendorProfileInput | string {
  const number = (value: string, label: string): number | string => {
    const parsed = parseDecimalInput(value || "0");
    return parsed === null || parsed < 0 ? `${label} için geçerli bir sayı girin` : parsed;
  };
  const fee = number(form.delivery_fee, "Teslimat ücreti");
  if (typeof fee === "string") return fee;
  const minOrder = number(form.min_order, "Minimum sepet");
  if (typeof minOrder === "string") return minOrder;
  const minutes = number(form.delivery_minutes, "Hazırlık/teslimat süresi");
  if (typeof minutes === "string") return minutes;
  const latitude = form.latitude.trim() ? parseDecimalInput(form.latitude) : null;
  const longitude = form.longitude.trim() ? parseDecimalInput(form.longitude) : null;
  if (form.latitude.trim() && latitude === null) return "Enlem için geçerli bir sayı girin";
  if (form.longitude.trim() && longitude === null) return "Boylam için geçerli bir sayı girin";
  if (!form.mobile_service && !form.address.trim()) return "Açık adresi girin";
  if (Boolean(form.opens_at) !== Boolean(form.closes_at)) {
    return "Açılış ve kapanış saatinin ikisini de girin (ya da ikisini de boş bırakın)";
  }
  return {
    tagline: form.tagline,
    cuisines: form.cuisines
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean)
      .slice(0, 8),
    contact_person: form.contact_person,
    contact_phone: form.contact_phone,
    mobile_service: form.mobile_service,
    address: form.address,
    district: form.district,
    city: form.city,
    latitude,
    longitude,
    maps_url: form.maps_url,
    opens_at: form.opens_at || null,
    closes_at: form.closes_at || null,
    onsite_only: form.onsite_only,
    delivery_type: form.delivery_type,
    delivery_fee: fee,
    min_order: minOrder,
    delivery_minutes: Math.round(minutes),
  };
}
