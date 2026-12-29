/**
 * Müşteri hangi bölgenin işletmelerini görür (istemci ve sunucu ortak).
 *
 * Kural (sahibin kararı, 29 Aralık 2026): herkes kendi ilçesinin işletmelerini
 * görür; büyükşehirlerin merkez ilçeleri tek bölge sayılır ve birbirini görür.
 */
import { displayRegionName, foldRegionName, type RegionArea } from "./application-region";

/** İl → merkez ilçeler. Yeni bir büyükşehir açılınca merkez ilçeleri buraya eklenir. */
const CENTRAL_DISTRICTS: Readonly<Record<string, readonly string[]>> = {
  diyarbakir: ["baglar", "kayapinar", "sur", "yenisehir"],
};

type Placed = { city?: string | null; district?: string | null };

export function isCentralDistrict(region: Placed): boolean {
  return (CENTRAL_DISTRICTS[foldRegionName(region.city)] ?? []).includes(
    foldRegionName(region.district),
  );
}

/** Aynı anahtardaki ilçeler birbirinin işletmelerini görür. */
export function regionGroupKey(region: Placed): string {
  const city = foldRegionName(region.city);
  return isCentralDistrict(region)
    ? `${city}|*merkez`
    : `${city}|${foldRegionName(region.district)}`;
}

function sameDistrict(a: Placed, b: Placed): boolean {
  return (
    foldRegionName(a.city) === foldRegionName(b.city) &&
    foldRegionName(a.district) === foldRegionName(b.district)
  );
}

/**
 * Bölgenin işletmeleri; önce müşterinin kendi ilçesi, sonra grubundaki diğer
 * merkez ilçeler. Her ilçenin içinde kurucunun belirlediği sıra korunur.
 * Bölge bilinmiyorsa liste olduğu gibi döner.
 */
export function businessesInRegion<T extends Placed>(
  businesses: T[],
  region: RegionArea | null,
): T[] {
  if (!region) return businesses;
  const key = regionGroupKey(region);
  const inGroup = businesses.filter((business) => regionGroupKey(business) === key);
  return [
    ...inGroup.filter((business) => sameDistrict(business, region)),
    ...inGroup.filter((business) => !sameDistrict(business, region)),
  ];
}

/** Bölge menüsünde ve başlıkta tek yazım: "SİLVAN, DİYARBAKIR". */
export function regionLabel(region: RegionArea): string {
  return `${region.district}, ${region.city}`.toLocaleUpperCase("tr");
}

function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((bLat - aLat) * rad) / 2) ** 2 +
    Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(((bLng - aLng) * rad) / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(h));
}

type LocatedBusiness = Placed & {
  latitude?: number | string | null;
  longitude?: number | string | null;
};

/**
 * Konuma göre gösterilecek bölge: bulunulan ilçede (ya da merkez grubunda)
 * işletme varsa o ilçe, yoksa en yakın işletmenin ilçesi.
 */
export function pickVisitorRegion(
  place: RegionArea | null,
  point: { lat: number; lng: number },
  businesses: LocatedBusiness[],
): RegionArea | null {
  if (place) {
    const key = regionGroupKey(place);
    if (businesses.some((business) => regionGroupKey(business) === key)) return place;
  }
  let best: { region: RegionArea; km: number } | null = null;
  for (const business of businesses) {
    if (!business.city || !business.district) continue;
    if (business.latitude == null || business.longitude == null) continue;
    const km = distanceKm(
      point.lat,
      point.lng,
      Number(business.latitude),
      Number(business.longitude),
    );
    if (!Number.isFinite(km) || (best && best.km <= km)) continue;
    best = {
      region: {
        city: displayRegionName(business.city),
        district: displayRegionName(business.district),
      },
      km,
    };
  }
  return best?.region ?? place;
}
