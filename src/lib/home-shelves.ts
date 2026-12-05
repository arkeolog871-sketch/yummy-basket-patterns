/**
 * Ana sayfa vitrini (filtre ve arama yokken): öne çıkanlar şeridi ve her ana
 * kategori için yana kayan bir raf.
 *
 * Saf fonksiyonlar; bileşenden ayrı ki sıralama kuralı test edilebilsin.
 */
import { isWithinHours } from "@/lib/hours";
import type { RestaurantSummary } from "@/components/restaurant/RestaurantCard";

/** Bir rafta gösterilen en çok işletme; fazlası için "tümü" kartı çıkar. */
export const SHELF_LIMIT = 8;

export type HomeShelf<C> = {
  category: C;
  /** Rafta gösterilecekler (en çok SHELF_LIMIT). */
  items: RestaurantSummary[];
  /** Kategorideki toplam işletme. */
  total: number;
};

/**
 * Raf sırası: önce şu an açık olanlar, sonra kapak görseli olanlar; eşitlikte
 * sunucunun döndürdüğü (kurucunun belirlediği) sıra korunur. Böylece rafın
 * başında müşteriye boş ya da kapalı bir kart çıkmaz.
 */
export function rankShelfItems(items: RestaurantSummary[], now?: Date): RestaurantSummary[] {
  return items
    .map((business, index) => ({ business, index, open: isWithinHours(business, now) }))
    .sort(
      (a, b) =>
        Number(b.open) - Number(a.open) ||
        Number(Boolean(b.business.cover_image_url)) - Number(Boolean(a.business.cover_image_url)) ||
        a.index - b.index,
    )
    .map((entry) => entry.business);
}

/** Kategori sırasıyla, işletmesi olan her kategori için bir raf. */
export function buildHomeShelves<C extends { slug: string }>(
  businesses: RestaurantSummary[],
  categories: C[],
  now?: Date,
): HomeShelf<C>[] {
  return categories
    .map((category) => {
      const all = rankShelfItems(
        businesses.filter((business) => business.sector === category.slug),
        now,
      );
      return { category, items: all.slice(0, SHELF_LIMIT), total: all.length };
    })
    .filter((shelf) => shelf.total > 0);
}

/** Kurucunun panelden "Öne çıkar" dediği işletmeler, sunucu sırasıyla. */
export function featuredBusinesses(businesses: RestaurantSummary[]): RestaurantSummary[] {
  return businesses.filter((business) => business.is_featured === true);
}

/** Sipariş almayan (yerinde hizmet ya da hiç ürünü olmayan) işletme. */
export function isOnsiteOnlyBusiness(business: RestaurantSummary): boolean {
  return Boolean(business.onsite_only) || business.has_products === false;
}
