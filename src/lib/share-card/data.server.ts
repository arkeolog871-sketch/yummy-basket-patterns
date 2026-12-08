import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { ALLOWED_MEDIA_BUCKETS, SAFE_MEDIA_PATH } from "@/lib/vendor-media.server";
import { deliverySummary } from "@/lib/delivery";
import { formatPrice, hasListedPrice, PRICE_ON_REQUEST_LABEL } from "@/lib/format";
import { hoursLabel } from "@/lib/hours";
import { PRODUCTION_OAUTH_ORIGIN } from "@/lib/google-oauth";
import { businessShareImage, isAllowedShareImageUrl } from "@/lib/share";
import type { ShareCardData } from "@/lib/share-card/card";
import { toDataUri, type WebpDecoder } from "@/lib/share-card/images";
import { formatPhoneForCard } from "@/lib/share-card/format";

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const IMAGE_TIMEOUT_MS = 4000;

/**
 * Görsel baytlarını getirir. Kendi depomuzdaki görseller (/api/public/media/…)
 * doğrudan depodan indirilir — çalışan kendi adresine istek atıp kendini
 * beklemesin. Dış adresler yalnız izinli görsel sunucularından (bkz.
 * isAllowedShareImageUrl), boyut ve süre sınırıyla.
 */
async function fetchImageBytes(url: string | null | undefined): Promise<Uint8Array | null> {
  const value = url?.trim();
  if (!value) return null;
  try {
    const own = value.match(
      /^(?:https:\/\/uygulamamcebimde\.online)?\/api\/public\/media\/([^/]+)\/(.+)$/,
    );
    if (own) {
      const [, bucket, path] = own;
      if (!bucket || !path || !ALLOWED_MEDIA_BUCKETS.has(bucket) || !SAFE_MEDIA_PATH.test(path)) {
        return null;
      }
      const { data, error } = await supabaseAdmin.storage.from(bucket).download(path);
      if (error || !data || data.size > MAX_IMAGE_BYTES) return null;
      return new Uint8Array(await data.arrayBuffer());
    }
    if (!isAllowedShareImageUrl(value)) return null;
    // Yönlendirme izlenmez: izinli bir sunucu başka bir adrese yollayamasın.
    const response = await fetch(value, {
      redirect: "error",
      signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const length = Number(response.headers.get("content-length") ?? 0);
    if (length > MAX_IMAGE_BYTES) return null;
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > MAX_IMAGE_BYTES) return null;
    return new Uint8Array(buffer);
  } catch {
    return null;
  }
}

async function loadImage(url: string | null | undefined, decodeWebp: WebpDecoder) {
  const bytes = await fetchImageBytes(url);
  if (!bytes) return null;
  try {
    return await toDataUri(bytes, decodeWebp);
  } catch {
    return null;
  }
}

export type ShareCardSource = {
  data: ShareCardData;
  /** Önbellek anahtarına girer: işletme bilgisi değişince kart yeniden çizilir. */
  version: string;
  /** Çizim başarısız olursa yönlendirilecek görsel (kapak → logo → simge). */
  fallbackImage: string;
};

export async function loadShareCardData(
  slug: string,
  options: { decodeWebp: WebpDecoder; appLogo: string | null },
): Promise<ShareCardSource | null> {
  const { data: business, error } = await supabaseAdmin
    .from("restaurants")
    .select(
      "id, name, tagline, category, contact_phone, cover_image_url, logo_url, rating, review_count, opens_at, closes_at, onsite_only, district, city, delivery_type, delivery_fee, updated_at",
    )
    .eq("slug", slug)
    .eq("is_active", true)
    .maybeSingle();
  if (error || !business) return null;

  const [{ data: items }, { count }] = await Promise.all([
    supabaseAdmin
      .from("menu_items")
      .select("name, price, image_url, is_popular")
      .eq("restaurant_id", business.id)
      .eq("is_available", true)
      .order("is_popular", { ascending: false })
      .order("name")
      .limit(24),
    supabaseAdmin
      .from("menu_items")
      .select("id", { count: "exact", head: true })
      .eq("restaurant_id", business.id)
      .eq("is_available", true),
  ]);

  // Kartta iki ürün görünüyor: önce popüler, sonra görseli olanlar.
  const picked = [...(items ?? [])]
    .sort(
      (a, b) =>
        Number(Boolean(b.is_popular)) - Number(Boolean(a.is_popular)) ||
        Number(Boolean(b.image_url)) - Number(Boolean(a.image_url)),
    )
    .slice(0, 2);

  const itemCount = count ?? items?.length ?? 0;
  const onsiteOnly = Boolean(business.onsite_only) || itemCount === 0;

  const [cover, logo, ...itemImages] = await Promise.all([
    loadImage(business.cover_image_url, options.decodeWebp),
    loadImage(business.logo_url, options.decodeWebp),
    ...picked.map((item) => loadImage(item.image_url, options.decodeWebp)),
  ]);

  return {
    version: `${business.updated_at ?? ""}:${itemCount}`,
    fallbackImage: businessShareImage(business),
    data: {
      name: business.name,
      category: business.category?.trim() || null,
      tagline: business.tagline?.trim() || null,
      phone: formatPhoneForCard(business.contact_phone),
      location: business.district?.trim() || business.city?.trim() || null,
      rating: Number(business.rating) || 0,
      reviewCount: Number(business.review_count) || 0,
      hours: hoursLabel(business),
      delivery: onsiteOnly
        ? null
        : deliverySummary(business.delivery_type, Number(business.delivery_fee)),
      onsiteOnly,
      cover,
      logo,
      appLogo: options.appLogo,
      items: picked.map((item, index) => ({
        name: item.name,
        priceLabel: hasListedPrice(item.price)
          ? formatPrice(Number(item.price))
          : PRICE_ON_REQUEST_LABEL,
        image: itemImages[index] ?? null,
      })),
      itemCount,
      host: new URL(PRODUCTION_OAUTH_ORIGIN).host,
    },
  };
}
