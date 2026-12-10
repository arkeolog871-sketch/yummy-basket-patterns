/**
 * İşletme başvurusunda il/ilçe denetimi (istemci ve sunucu ortak).
 *
 * YAŞANDI (Aralık 2026): il ve ilçe serbest metindi; "Silvan / Diyarbakır"
 * ters yazımı ve "Diyarbakir", "Dıyarbakır" gibi yazımlar yüzünden 10 işletme
 * bölge yetkilisinin listesine girmedi. Artık başvuru yalnız tanımlı bir
 * hizmet bölgesiyle eşleşirse kabul edilir ve bölgenin tek yazımıyla saklanır.
 */

export type RegionArea = { city: string; district: string };

export type RegionFieldErrors = { city?: string; district?: string };

export type RegionCheck =
  | { ok: true; city: string; district: string }
  | { ok: false; errors: RegionFieldErrors };

/** Hizmet bölgeleri okunamazsa kullanılan bölge (useTaxonomy'deki yedekle aynı). */
export const FALLBACK_REGION_AREAS: RegionArea[] = [{ city: "Diyarbakır", district: "Silvan" }];

/** Karşılaştırma için: boşluk, büyük/küçük harf ve Türkçe harf farkları yok sayılır. */
export function foldRegionName(value: string | null | undefined): string {
  return (value ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/** Saklanan ve gösterilen tek yazım: "DİYARBAKIR" → "Diyarbakır". */
export function displayRegionName(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("tr")
    .split(" ")
    .map((word) => word.charAt(0).toLocaleUpperCase("tr") + word.slice(1))
    .join(" ");
}

function listNames(names: string[]): string {
  return [...new Set(names.map(displayRegionName))].join(", ");
}

/** Yazılan il/ilçe tanımlı bir hizmet bölgesi mi? Değilse hatalı alan(lar) döner. */
export function checkApplicationRegion(
  areas: RegionArea[],
  city: string,
  district: string,
): RegionCheck {
  const known = areas.length > 0 ? areas : FALLBACK_REGION_AREAS;
  const cityKey = foldRegionName(city);
  const districtKey = foldRegionName(district);
  const errors: RegionFieldErrors = {};
  if (!cityKey) errors.city = "İl yazın.";
  if (!districtKey) errors.district = "İlçe yazın.";
  if (!cityKey || !districtKey) return { ok: false, errors };

  const match = known.find(
    (area) => foldRegionName(area.city) === cityKey && foldRegionName(area.district) === districtKey,
  );
  if (match) {
    return {
      ok: true,
      city: displayRegionName(match.city),
      district: displayRegionName(match.district),
    };
  }

  const swapped = known.find(
    (area) => foldRegionName(area.city) === districtKey && foldRegionName(area.district) === cityKey,
  );
  if (swapped) {
    const cityName = displayRegionName(swapped.city);
    const districtName = displayRegionName(swapped.district);
    return {
      ok: false,
      errors: {
        city: `İl ve ilçe yer değiştirmiş. İl alanına “${cityName}” yazın.`,
        district: `İl ve ilçe yer değiştirmiş. İlçe alanına “${districtName}” yazın.`,
      },
    };
  }

  const inCity = known.filter((area) => foldRegionName(area.city) === cityKey);
  if (inCity.length === 0) {
    errors.city = `Bu il hatalı ya da hizmet bölgemizde değil. Geçerli il: ${listNames(known.map((area) => area.city))}.`;
    if (!known.some((area) => foldRegionName(area.district) === districtKey)) {
      errors.district = `Bu ilçe hatalı ya da hizmet bölgemizde değil. Geçerli ilçe: ${listNames(known.map((area) => area.district))}.`;
    }
    return { ok: false, errors };
  }
  errors.district = `Bu ilçe hatalı ya da hizmet bölgemizde değil. Geçerli ilçe: ${listNames(inCity.map((area) => area.district))}.`;
  return { ok: false, errors };
}

/** Sunucuda tek satırlık hata metni. */
export function regionErrorMessage(errors: RegionFieldErrors): string {
  return errors.city ?? errors.district ?? "İl ve ilçe bilgisini kontrol edin.";
}

/**
 * Haritada işaretlenen konum, başvurulan bölgede mi?
 * Konumun ili/ilçesi bulunamadıysa `null` döner (denetlenemedi).
 */
export function locationMatchesRegion(
  place: { city: string; district: string } | null | undefined,
  region: RegionArea,
): boolean | null {
  if (!place) return null;
  const placeCity = foldRegionName(place.city);
  const placeDistrict = foldRegionName(place.district);
  if (!placeCity || !placeDistrict) return null;
  return (
    placeCity === foldRegionName(region.city) && placeDistrict === foldRegionName(region.district)
  );
}

/** Konum başka bölgedeyse gösterilen uyarı. */
export function locationMismatchMessage(place: { city: string; district: string }): string {
  return `İşaretlediğiniz konum ${displayRegionName(place.district)} / ${displayRegionName(place.city)} içinde görünüyor. Başvuru yalnız işletmenin bulunduğu bölge için yapılabilir.`;
}
