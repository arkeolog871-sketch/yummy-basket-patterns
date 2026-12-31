import { slugify } from "./format";

/** Başvuru şemasındaki bağlantı adı sınırı. */
const MAX_SLUG = 60;

const withSuffix = (base: string, suffix: string) =>
  `${base.slice(0, MAX_SLUG - suffix.length - 1).replace(/-+$/, "")}-${suffix}`;

/**
 * Yeni işletmenin denenecek sayfa adresleri, sırayla: adın kendisi, ilçeli
 * hali, sonra numaralı halleri.
 *
 * YAŞANDI (31 Aralık 2026): Silvan'da "Taksi" varken Çermik'ten gelen "Taksi"
 * başvurusu onaylanamıyordu; adres (`slug`) bütün ülkede tektir, ad değildir.
 */
export function slugCandidates(slug: string, district: string | null | undefined): string[] {
  const region = slugify(district ?? "");
  const local = region && !slug.endsWith(`-${region}`) ? withSuffix(slug, region) : slug;
  return [
    ...new Set([
      slug,
      local,
      ...Array.from({ length: 20 }, (_, i) => withSuffix(local, `${i + 2}`)),
    ]),
  ];
}

/** Veritabanının "bu sayfa adresi kullanılıyor" hatası. */
export function isSlugTaken(error: { code?: string; message?: string } | null): boolean {
  return error?.code === "23505" && /restaurants_slug_key/.test(error.message ?? "");
}
