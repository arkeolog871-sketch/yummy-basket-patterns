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
  "İçişleri Bakanlığının resmî bölge servisine şu an ulaşılamıyor. Başvurunuz gönderilmedi; lütfen biraz sonra tekrar deneyin.";
export const OFFICIAL_REGION_OUTSIDE_MESSAGE =
  "İşaretlediğiniz nokta resmî ilçe sınırları içinde bulunamadı. Haritadaki konumu kontrol edin.";
export const OFFICIAL_REGION_PENDING_MESSAGE =
  "Konum resmî MİDAS sınır verisiyle doğrulanıyor. Lütfen doğrulama bitmeden başvurmayın.";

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

/** Başvurunun son sunucu kontrolü: doğrulanamayan veya başka bölgedeki konum geçmez. */
export function assertOfficialRegionMatches(result: OfficialRegionResult, region: RegionArea): void {
  if (result.status === "unavailable") throw new Error(OFFICIAL_REGION_UNAVAILABLE_MESSAGE);
  if (result.status === "outside") throw new Error(OFFICIAL_REGION_OUTSIDE_MESSAGE);
  if (locationMatchesRegion(result, region) === false) {
    throw new Error(locationMismatchMessage(result));
  }
}
