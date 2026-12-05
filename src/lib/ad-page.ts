/**
 * Reklam sayfası (/reklam/<id>) verisi. Hem müşteri sayfası hem panel
 * önizlemesi aynı biçimi kullanır (bkz. AdPageView).
 */
export type AdPageBusiness = {
  id: string;
  name: string;
  slug: string;
  category: string;
  cover_image_url: string | null;
  logo_url: string | null;
  address: string | null;
  district: string | null;
  city: string | null;
  latitude: number | string | null;
  longitude: number | string | null;
  maps_url: string | null;
  mobile_service: boolean | null;
  opens_at: string | null;
  closes_at: string | null;
  is_open_manual: boolean | null;
};

export type AdPageData = {
  id: string;
  title: string;
  body: string;
  image_url: string;
  end_date: string;
  phone: string;
  whatsapp: string;
  website: string;
  business: AdPageBusiness | null;
};

/** Sayfa başlığı boşsa: görsel üstü başlık (nokta değilse), sonra reklamveren adı. */
export function adPageTitle(input: {
  page_title: string;
  title: string;
  client_name: string;
}): string {
  const candidates = [input.page_title, input.title, input.client_name];
  for (const value of candidates) {
    const text = value.trim();
    if (text && /\p{L}|\p{N}/u.test(text)) return text;
  }
  return "Kampanya";
}

/** "31 Aralık'a kadar geçerli" (İstanbul saatiyle gün ve ay). */
export function adValidUntilLabel(endDate: string): string | null {
  const end = new Date(endDate);
  if (Number.isNaN(end.getTime())) return null;
  const label = end.toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "long",
    timeZone: "Europe/Istanbul",
  });
  return `${label} tarihine kadar geçerli`;
}
