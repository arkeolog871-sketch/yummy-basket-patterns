import { parseOfficialRegionPayload, type OfficialRegionResult } from "./official-region";

const MIDAS_DISTRICT_WFS =
  "https://ucbp-api.tucbs.gov.tr/geoservice/haritagoruntuleyici/98194/wfs/03e80d08-b4fd-4310-9c77-9cba8ec2815b";
const REQUEST_TIMEOUT_MS = 12_000;

/** Noktanın çok yakın çevresini getir; tüm ülke geometrisini indirme. */
export function buildMidasDistrictUrl(lat: number, lng: number): string {
  const delta = 0.00001;
  const params = new URLSearchParams({
    SERVICE: "WFS",
    VERSION: "1.0.0",
    REQUEST: "GetFeature",
    TYPENAME: "midas_tucbs:midas_ilce",
    SRSNAME: "EPSG:4326",
    OUTPUTFORMAT: "application/json",
    MAXFEATURES: "10",
    BBOX: [lng - delta, lat - delta, lng + delta, lat + delta]
      .map((value) => value.toFixed(6))
      .join(","),
  });
  return `${MIDAS_DISTRICT_WFS}?${params.toString()}`;
}

/**
 * İçişleri Bakanlığı İller İdaresi Genel Müdürlüğü MİDAS "İLÇE SINIRI"
 * açık veri katmanı. Servis hatası ile bölge dışında olma durumu asla
 * birbirine karıştırılmaz; başvuru tarafı yalnız "found" sonucunu kabul eder.
 */
export async function lookupOfficialRegion(lat: number, lng: number): Promise<OfficialRegionResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(buildMidasDistrictUrl(lat, lng), {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) return { status: "unavailable" };
    const payload: unknown = await response.json();
    return parseOfficialRegionPayload(payload, lat, lng);
  } catch {
    return { status: "unavailable" };
  } finally {
    clearTimeout(timeout);
  }
}
