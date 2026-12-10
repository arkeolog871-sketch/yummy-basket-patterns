import {
  displayRegionName,
  foldRegionName,
  locationMatchesRegion,
  locationMismatchMessage,
  type RegionArea,
} from "./application-region";

export type OfficialRegion = { city: string; district: string };

export type OfficialRegionResult =
  | { status: "found"; city: string; district: string }
  | { status: "outside" }
  | { status: "unavailable" };

export const OFFICIAL_REGION_UNAVAILABLE_MESSAGE =
  "Konumunuz şu an resmî sınır verisiyle doğrulanamıyor. Başvurunuz gönderilmedi; lütfen biraz sonra tekrar deneyin.";
export const OFFICIAL_REGION_OUTSIDE_MESSAGE =
  "İşaretlediğiniz nokta hizmet verdiğimiz bölgelerin resmî sınırları içinde değil. Haritadaki konumu kontrol edin.";
export const OFFICIAL_REGION_PENDING_MESSAGE =
  "Konum resmî ilçe sınırı verisiyle doğrulanıyor. Lütfen doğrulama bitmeden başvurmayın.";

export type OfficialGeometry = Geometry;

type Geometry =
  | { type: "Polygon"; coordinates: number[][][] }
  | { type: "MultiPolygon"; coordinates: number[][][][] };

export type OfficialRegionFeature = {
  type?: string;
  geometry?: Geometry | null;
  properties?: Record<string, unknown> | null;
};

function pointOnSegment(
  x: number,
  y: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): boolean {
  const cross = (x - ax) * (by - ay) - (y - ay) * (bx - ax);
  if (Math.abs(cross) > 1e-9) return false;
  return (
    x >= Math.min(ax, bx) - 1e-9 &&
    x <= Math.max(ax, bx) + 1e-9 &&
    y >= Math.min(ay, by) - 1e-9 &&
    y <= Math.max(ay, by) + 1e-9
  );
}

function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const currentPoint = ring[index];
    const previousPoint = ring[previous];
    if (!currentPoint || !previousPoint) continue;
    const [x, y] = currentPoint;
    const [px, py] = previousPoint;
    if (x === undefined || y === undefined || px === undefined || py === undefined) continue;
    if (pointOnSegment(lng, lat, x, y, px, py)) return true;
    const crosses = y > lat !== py > lat;
    if (crosses && lng < ((px - x) * (lat - y)) / (py - y) + x) inside = !inside;
  }
  return inside;
}

function pointInPolygon(lng: number, lat: number, polygon: number[][][]): boolean {
  const [outer, ...holes] = polygon;
  if (!outer || !pointInRing(lng, lat, outer)) return false;
  return !holes.some((hole) => pointInRing(lng, lat, hole));
}

/** GeoJSON koordinatları [boylam, enlem] sırasındadır. */
export function pointInOfficialGeometry(lng: number, lat: number, geometry: Geometry): boolean {
  if (geometry.type === "Polygon") return pointInPolygon(lng, lat, geometry.coordinates);
  return geometry.coordinates.some((polygon) => pointInPolygon(lng, lat, polygon));
}

function normalizedKey(value: string): string {
  return foldRegionName(value).replace(/[^a-z0-9]/g, "");
}

function readName(properties: Record<string, unknown>, keys: string[]): string {
  const wanted = new Set(keys.map(normalizedKey));
  for (const [key, value] of Object.entries(properties)) {
    if (wanted.has(normalizedKey(key)) && typeof value === "string" && value.trim()) {
      return displayRegionName(value);
    }
  }
  return "";
}

/** MİDAS/TUCBS şemasındaki yaygın il ve ilçe öznitelik adlarını okur. */
export function regionFromOfficialFeature(feature: OfficialRegionFeature): OfficialRegion | null {
  const properties = feature.properties ?? {};
  const city = readName(properties, ["il", "iladi", "ilad", "province", "city"]);
  const district = readName(properties, [
    "ilce",
    "ilceadi",
    "ilcead",
    "district",
    "ad",
    "name",
    "text",
  ]);
  return city && district ? { city, district } : null;
}

/**
 * Servisin döndürdüğü küçük BBOX adayları içinden noktayı gerçekten kapsayan
 * poligonu seçer. Yalnız BBOX'a bakmak sınır dışındaki noktaları da kabul ederdi.
 */
export function parseOfficialRegionPayload(
  payload: unknown,
  lat: number,
  lng: number,
): OfficialRegionResult {
  if (!payload || typeof payload !== "object") throw new Error("invalid_midas_payload");
  const features = (payload as { features?: unknown }).features;
  if (!Array.isArray(features)) throw new Error("invalid_midas_features");
  for (const value of features) {
    if (!value || typeof value !== "object") continue;
    const feature = value as OfficialRegionFeature;
    if (!feature.geometry || !pointInOfficialGeometry(lng, lat, feature.geometry)) continue;
    const region = regionFromOfficialFeature(feature);
    if (!region) throw new Error("invalid_midas_region_names");
    return { status: "found", ...region };
  }
  return { status: "outside" };
}

/** Veritabanında saklanan resmî ilçe sınırı (MİDAS'tan alınmış ya da resmî dosyadan yüklenmiş). */
export type StoredOfficialBoundary = { city: string; district: string; geometry: Geometry };

/** Nokta, kayıtlı resmî sınırlardan birinin içindeyse o ilçeyi döndürür. */
export function findStoredOfficialRegion(
  boundaries: StoredOfficialBoundary[],
  lat: number,
  lng: number,
): OfficialRegion | null {
  for (const boundary of boundaries) {
    if (pointInOfficialGeometry(lng, lat, boundary.geometry)) {
      return {
        city: displayRegionName(boundary.city),
        district: displayRegionName(boundary.district),
      };
    }
  }
  return null;
}

/** Açık hizmet bölgelerinin hepsinin resmî sınırı kayıtlı mı? */
export function storedBoundariesCoverAreas(
  areas: RegionArea[],
  stored: RegionArea[],
): boolean {
  if (areas.length === 0) return false;
  return areas.every((area) =>
    stored.some((item) => locationMatchesRegion(item, area) === true),
  );
}

/**
 * Doğrulama sırası: önce kayıtlı resmî sınır (ağ gerektirmez), sonra canlı
 * MİDAS. Canlı servis yanıt vermediğinde, bütün açık bölgelerin sınırı
 * kayıtlıysa ve nokta hiçbirinin içinde değilse sonuç kesindir: bölge dışı.
 * Sınırı kayıtlı olmayan bölge varsa karar verilemez (başvuru durur).
 */
export function resolveOfficialRegion(input: {
  storedMatch: OfficialRegion | null;
  live: OfficialRegionResult | null;
  allAreasStored: boolean;
}): OfficialRegionResult {
  if (input.storedMatch) return { status: "found", ...input.storedMatch };
  if (input.live && input.live.status !== "unavailable") return input.live;
  return input.allAreasStored ? { status: "outside" } : { status: "unavailable" };
}

/** Başvurunun son sunucu kontrolü: doğrulanamayan veya başka bölgedeki konum geçmez. */
export function assertOfficialRegionMatches(result: OfficialRegionResult, region: RegionArea): void {
  if (result.status === "unavailable") throw new Error(OFFICIAL_REGION_UNAVAILABLE_MESSAGE);
  if (result.status === "outside") throw new Error(OFFICIAL_REGION_OUTSIDE_MESSAGE);
  if (locationMatchesRegion(result, region) === false) {
    throw new Error(locationMismatchMessage(result));
  }
}
