/**
 * Resmî ilçe sınırının kayıtlı kopyası için geometri yardımcıları (istemci ve
 * sunucu ortak, ağ çağrısı yok).
 *
 * NEDEN: MİDAS servisi sunucumuzdan sürekli "Bağlantı kurulurken bir hata
 * oluştu" döndü (Aralık 2026). Doğrulama canlı servise bağlı kalmasın diye
 * resmî sınır veritabanında saklanır; bu dosya yüklenen sınırı denetler.
 */
import { foldRegionName, type RegionArea } from "./application-region";
import {
  pointInOfficialGeometry,
  regionFromOfficialFeature,
  type OfficialGeometry,
  type OfficialRegionFeature,
} from "./official-region";

export const BOUNDARY_MAX_POINTS = 250_000;
/** Türkiye'yi rahatça kapsayan enlem/boylam aralığı (WGS84). */
const TURKEY = { minLng: 25, maxLng: 45.5, minLat: 35, maxLat: 43 };
/** Bir ilçe bundan geniş olamaz; daha genişi yanlış katman (il, ülke) demektir. */
const MAX_DISTRICT_SPAN_DEGREES = 3.5;
/** Bölgedeki işletmelerle karşılaştırma için gereken en az konum sayısı. */
const MIN_KNOWN_POINTS = 3;

export type BoundaryBounds = { minLng: number; minLat: number; maxLng: number; maxLat: number };
export type BoundaryProblem = "invalid_geometry" | "too_many_points" | "not_wgs84" | "too_large";
export type BoundaryPoint = { lat: number; lng: number };

const PROBLEM_MESSAGES: Record<BoundaryProblem, string> = {
  invalid_geometry: "Dosyadaki sınır okunamadı. GeoJSON biçiminde, alan (poligon) içeren resmî ilçe sınırı dosyasını yükleyin.",
  too_many_points: "Sınır dosyası çok ayrıntılı. Yalnız bu ilçenin sınırını içeren dosyayı yükleyin.",
  not_wgs84: "Sınır enlem/boylam (WGS84, EPSG:4326) biçiminde değil. Dosyayı indirirken koordinat sistemi olarak EPSG:4326 seçin.",
  too_large: "Bu sınır bir ilçe için fazla geniş. İl ya da ülke sınırı değil, ilçe sınırı dosyasını yükleyin.",
};

export function boundaryProblemMessage(problem: BoundaryProblem): string {
  return PROBLEM_MESSAGES[problem];
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function normalizeRing(value: unknown): number[][] | null {
  if (!Array.isArray(value) || value.length < 4) return null;
  const ring: number[][] = [];
  for (const point of value) {
    if (!Array.isArray(point)) return null;
    const x: unknown = point[0];
    const y: unknown = point[1];
    if (typeof x !== "number" || typeof y !== "number") return null;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    ring.push([round6(x), round6(y)]);
  }
  return ring;
}

function normalizePolygon(value: unknown): number[][][] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const rings: number[][][] = [];
  for (const item of value) {
    const ring = normalizeRing(item);
    if (!ring) return null;
    rings.push(ring);
  }
  return rings;
}

/** Yalnız Polygon/MultiPolygon kabul eder; yükseklik gibi ek boyutları atar. */
export function normalizeBoundaryGeometry(value: unknown): OfficialGeometry | null {
  if (!value || typeof value !== "object") return null;
  const { type, coordinates } = value as { type?: unknown; coordinates?: unknown };
  if (type === "Polygon") {
    const polygon = normalizePolygon(coordinates);
    return polygon ? { type: "Polygon", coordinates: polygon } : null;
  }
  if (type === "MultiPolygon") {
    if (!Array.isArray(coordinates) || coordinates.length === 0) return null;
    const polygons: number[][][][] = [];
    for (const item of coordinates) {
      const polygon = normalizePolygon(item);
      if (!polygon) return null;
      polygons.push(polygon);
    }
    return { type: "MultiPolygon", coordinates: polygons };
  }
  return null;
}

function polygonsOf(geometry: OfficialGeometry): number[][][][] {
  return geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
}

export function boundaryPointCount(geometry: OfficialGeometry): number {
  let count = 0;
  for (const polygon of polygonsOf(geometry)) for (const ring of polygon) count += ring.length;
  return count;
}

export function boundaryBounds(geometry: OfficialGeometry): BoundaryBounds {
  const bounds = { minLng: Infinity, minLat: Infinity, maxLng: -Infinity, maxLat: -Infinity };
  for (const polygon of polygonsOf(geometry)) {
    for (const ring of polygon) {
      for (const point of ring) {
        const lng = point[0];
        const lat = point[1];
        if (lng === undefined || lat === undefined) continue;
        if (lng < bounds.minLng) bounds.minLng = lng;
        if (lng > bounds.maxLng) bounds.maxLng = lng;
        if (lat < bounds.minLat) bounds.minLat = lat;
        if (lat > bounds.maxLat) bounds.maxLat = lat;
      }
    }
  }
  return bounds;
}

/** Bazı WFS çıktıları [enlem, boylam] sırasıyla gelir. */
export function swapBoundaryAxes(geometry: OfficialGeometry): OfficialGeometry {
  const swapPolygon = (polygon: number[][][]) =>
    polygon.map((ring) => ring.map((point) => [point[1] ?? 0, point[0] ?? 0]));
  return geometry.type === "Polygon"
    ? { type: "Polygon", coordinates: swapPolygon(geometry.coordinates) }
    : { type: "MultiPolygon", coordinates: geometry.coordinates.map(swapPolygon) };
}

/** Sınır Türkiye içinde, ilçe büyüklüğünde ve makul ayrıntıda mı? */
export function checkBoundaryGeometry(geometry: OfficialGeometry): BoundaryProblem | null {
  if (boundaryPointCount(geometry) > BOUNDARY_MAX_POINTS) return "too_many_points";
  const bounds = boundaryBounds(geometry);
  if (
    bounds.minLng < TURKEY.minLng ||
    bounds.maxLng > TURKEY.maxLng ||
    bounds.minLat < TURKEY.minLat ||
    bounds.maxLat > TURKEY.maxLat
  ) {
    return "not_wgs84";
  }
  if (
    bounds.maxLng - bounds.minLng > MAX_DISTRICT_SPAN_DEGREES ||
    bounds.maxLat - bounds.minLat > MAX_DISTRICT_SPAN_DEGREES
  ) {
    return "too_large";
  }
  return null;
}

export type BoundaryFit = {
  geometry: OfficialGeometry;
  inside: number;
  total: number;
  swapped: boolean;
};

function countInside(geometry: OfficialGeometry, points: BoundaryPoint[]): number {
  return points.filter((point) => pointInOfficialGeometry(point.lng, point.lat, geometry)).length;
}

/**
 * Yüklenen sınırı bölgedeki işletmelerin bilinen konumlarıyla sınar. Yanlış
 * ilçenin dosyası ya da ters eksen sırası burada yakalanır: işletmelerin en az
 * yarısı sınırın içinde değilse ters sıra denenir, o da tutmazsa `null` döner.
 * Karşılaştıracak yeterli konum yoksa sınır olduğu gibi kabul edilir.
 */
export function fitBoundaryToKnownPoints(
  geometry: OfficialGeometry,
  points: BoundaryPoint[],
): BoundaryFit | null {
  const total = points.length;
  const inside = countInside(geometry, points);
  if (total < MIN_KNOWN_POINTS || inside * 2 >= total) {
    return { geometry, inside, total, swapped: false };
  }
  const swapped = swapBoundaryAxes(geometry);
  if (checkBoundaryGeometry(swapped) === null) {
    const swappedInside = countInside(swapped, points);
    if (swappedInside * 2 >= total) {
      return { geometry: swapped, inside: swappedInside, total, swapped: true };
    }
  }
  return null;
}

export type BoundaryPick =
  | { ok: true; geometry: unknown }
  | { ok: false; reason: "no_features" | "not_found" | "ambiguous" };

const PICK_MESSAGES: Record<"no_features" | "not_found" | "ambiguous", string> = {
  no_features: "Dosyada sınır bulunamadı. GeoJSON biçimindeki resmî ilçe sınırı dosyasını seçin.",
  not_found: "Dosyada bu ilçenin sınırı bulunamadı. İlçe adını içeren resmî ilçe sınırı dosyasını seçin.",
  ambiguous:
    "Dosyada aynı adla birden fazla ilçe var ve il adı yazmıyor. Yalnız bu ilçenin sınırını içeren dosyayı seçin.",
};

export function boundaryPickMessage(reason: "no_features" | "not_found" | "ambiguous"): string {
  return PICK_MESSAGES[reason];
}

type LooseFeature = { geometry?: unknown; properties?: unknown };

function propertyNames(feature: LooseFeature): Set<string> {
  const names = new Set<string>();
  if (!feature.properties || typeof feature.properties !== "object") return names;
  for (const value of Object.values(feature.properties as Record<string, unknown>)) {
    if (typeof value === "string" && value.trim()) names.add(foldRegionName(value));
  }
  return names;
}

/**
 * İndirilen resmî dosyadan (tek ilçe ya da bütün Türkiye) istenen ilçenin
 * sınırını seçer. Tek sınır içeren dosya olduğu gibi alınır; çok sınırlı
 * dosyada ilçe adı, varsa il adıyla birlikte eşleşmelidir.
 */
export function pickBoundaryFeature(payload: unknown, area: RegionArea): BoundaryPick {
  if (!payload || typeof payload !== "object") return { ok: false, reason: "no_features" };
  const root = payload as { type?: unknown; features?: unknown; geometry?: unknown };
  if (root.type === "Polygon" || root.type === "MultiPolygon") return { ok: true, geometry: root };
  const features: LooseFeature[] = Array.isArray(root.features)
    ? root.features.filter((item): item is LooseFeature => Boolean(item) && typeof item === "object")
    : root.type === "Feature"
      ? [root]
      : [];
  const withGeometry = features.filter((feature) => Boolean(feature.geometry));
  if (withGeometry.length === 0) return { ok: false, reason: "no_features" };
  if (withGeometry.length === 1) return { ok: true, geometry: withGeometry[0]?.geometry };

  const districtKey = foldRegionName(area.district);
  const cityKey = foldRegionName(area.city);
  const byDistrict = withGeometry.filter((feature) => propertyNames(feature).has(districtKey));
  if (byDistrict.length === 0) return { ok: false, reason: "not_found" };
  if (byDistrict.length === 1) return { ok: true, geometry: byDistrict[0]?.geometry };
  const byCity = byDistrict.filter((feature) => propertyNames(feature).has(cityKey));
  if (byCity.length === 1) return { ok: true, geometry: byCity[0]?.geometry };
  return { ok: false, reason: "ambiguous" };
}

/** Plaka sırasıyla 81 il; il adı yazmayan resmî dosyalarda il kodundan ad bulmak için. */
export const PROVINCES_BY_PLATE: readonly string[] = [
  "Adana", "Adıyaman", "Afyonkarahisar", "Ağrı", "Amasya", "Ankara", "Antalya", "Artvin",
  "Aydın", "Balıkesir", "Bilecik", "Bingöl", "Bitlis", "Bolu", "Burdur", "Bursa", "Çanakkale",
  "Çankırı", "Çorum", "Denizli", "Diyarbakır", "Edirne", "Elazığ", "Erzincan", "Erzurum",
  "Eskişehir", "Gaziantep", "Giresun", "Gümüşhane", "Hakkari", "Hatay", "Isparta", "Mersin",
  "İstanbul", "İzmir", "Kars", "Kastamonu", "Kayseri", "Kırklareli", "Kırşehir", "Kocaeli",
  "Konya", "Kütahya", "Malatya", "Manisa", "Kahramanmaraş", "Mardin", "Muğla", "Muş",
  "Nevşehir", "Niğde", "Ordu", "Rize", "Sakarya", "Samsun", "Siirt", "Sinop", "Sivas",
  "Tekirdağ", "Tokat", "Trabzon", "Tunceli", "Şanlıurfa", "Uşak", "Van", "Yozgat", "Zonguldak",
  "Aksaray", "Bayburt", "Karaman", "Kırıkkale", "Batman", "Şırnak", "Bartın", "Ardahan",
  "Iğdır", "Yalova", "Karabük", "Kilis", "Osmaniye", "Düzce",
];

const PLATE_KEYS = new Set(["ilkodu", "ilkod", "ilid", "ilno", "plaka", "plakakodu", "plakano", "ilplaka"]);
const DISTRICT_NAME_KEYS = new Set(["ilce", "ilceadi", "ilcead", "district", "ad", "adi", "name", "text"]);

function keyOf(value: string): string {
  return foldRegionName(value).replace(/[^a-z0-9]/g, "");
}

/** İl adı yoksa il (plaka) kodundan adı bulur; ilçe adı yine dosyadan gelmelidir. */
function regionFromPlateCode(feature: OfficialRegionFeature): RegionArea | null {
  let city = "";
  let district = "";
  for (const [key, value] of Object.entries(feature.properties ?? {})) {
    const name = keyOf(key);
    if (PLATE_KEYS.has(name)) {
      const plate = typeof value === "number" ? value : Number.parseInt(String(value), 10);
      city = PROVINCES_BY_PLATE[plate - 1] ?? city;
    } else if (DISTRICT_NAME_KEYS.has(name) && typeof value === "string" && value.trim()) {
      district = value.trim();
    }
  }
  return city && district ? { city, district } : null;
}

export type DistrictBoundary = { city: string; district: string; geometry: OfficialGeometry };

export type DistrictExtraction = {
  items: DistrictBoundary[];
  /** İl ya da ilçe adı okunamayan sınır sayısı. */
  unnamed: number;
  /** Geometrisi bozuk ya da Türkiye/ilçe ölçüsüne uymayan sınır sayısı. */
  invalid: number;
  swapped: boolean;
};

/** Ülke dosyası sayılacak en az sınır sayısı; eksen sırası buna göre anlaşılır. */
const COUNTRY_FILE_MIN_FEATURES = 50;

/**
 * Bütün Türkiye ilçe sınırı dosyasından (il merkezleri ve diğer ilçeler)
 * her ilçenin adını ve sınırını çıkarır. Türkiye doğu-batı yönünde kuzey-güney
 * yönünden çok daha geniştir; dosyanın tamamı tersini gösteriyorsa koordinatlar
 * [enlem, boylam] sırasındadır ve çevrilir. Aynı ilçenin parçaları birleştirilir.
 */
export function extractDistrictBoundaries(payload: unknown): DistrictExtraction {
  const root = (payload ?? {}) as { features?: unknown };
  const features: OfficialRegionFeature[] = Array.isArray(root.features)
    ? root.features.filter(
        (item): item is OfficialRegionFeature => Boolean(item) && typeof item === "object",
      )
    : [];
  let unnamed = 0;
  let invalid = 0;
  const parsed: DistrictBoundary[] = [];
  const total = { minLng: Infinity, minLat: Infinity, maxLng: -Infinity, maxLat: -Infinity };
  for (const feature of features) {
    const geometry = normalizeBoundaryGeometry(feature.geometry);
    if (!geometry) {
      invalid += 1;
      continue;
    }
    const region = regionFromOfficialFeature(feature) ?? regionFromPlateCode(feature);
    if (!region) {
      unnamed += 1;
      continue;
    }
    const bounds = boundaryBounds(geometry);
    total.minLng = Math.min(total.minLng, bounds.minLng);
    total.maxLng = Math.max(total.maxLng, bounds.maxLng);
    total.minLat = Math.min(total.minLat, bounds.minLat);
    total.maxLat = Math.max(total.maxLat, bounds.maxLat);
    parsed.push({ ...region, geometry });
  }
  const swapped =
    parsed.length >= COUNTRY_FILE_MIN_FEATURES &&
    total.maxLng - total.minLng < total.maxLat - total.minLat;

  const merged = new Map<string, DistrictBoundary>();
  for (const item of parsed) {
    const geometry = swapped ? swapBoundaryAxes(item.geometry) : item.geometry;
    const key = `${foldRegionName(item.city)}|${foldRegionName(item.district)}`;
    const existing = merged.get(key);
    merged.set(
      key,
      existing
        ? {
            ...existing,
            geometry: {
              type: "MultiPolygon",
              coordinates: [...polygonsOf(existing.geometry), ...polygonsOf(geometry)],
            },
          }
        : { ...item, geometry },
    );
  }
  const items: DistrictBoundary[] = [];
  for (const item of merged.values()) {
    if (checkBoundaryGeometry(item.geometry) === null) items.push(item);
    else invalid += 1;
  }
  return { items, unnamed, invalid, swapped };
}

export type BoundaryFileSource = "founder_upload" | "openstreetmap";

/**
 * Dosyanın kendi beyan ettiği kaynak. OpenStreetMap'ten üretilmiş dosya
 * "resmî dosya" diye kaydedilmez; kaynağı ayrı tutulur ve ekranda öyle yazılır.
 */
export function boundaryFileSource(payload: unknown): BoundaryFileSource {
  const root = (payload ?? {}) as Record<string, unknown>;
  const declared = ["source", "attribution", "license"]
    .map((key) => (typeof root[key] === "string" ? (root[key] as string) : ""))
    .join(" ")
    .toLowerCase();
  return /openstreetmap|odbl|\bosm\b/.test(declared) ? "openstreetmap" : "founder_upload";
}

export function boundarySourceLabel(source: "midas_live" | BoundaryFileSource): string {
  if (source === "midas_live") return "MİDAS (resmî)";
  if (source === "openstreetmap") return "© OpenStreetMap katkıcıları";
  return "resmî dosya";
}

/** Yüklemeyi sunucunun kabul ettiği boyutta parçalara böler. */
export function batchDistrictBoundaries(
  items: DistrictBoundary[],
  maxJsonLength: number,
): { city: string; district: string; geometryJson: string }[][] {
  const batches: { city: string; district: string; geometryJson: string }[][] = [];
  let current: { city: string; district: string; geometryJson: string }[] = [];
  let size = 0;
  for (const item of items) {
    const geometryJson = JSON.stringify(item.geometry);
    if (current.length > 0 && size + geometryJson.length > maxJsonLength) {
      batches.push(current);
      current = [];
      size = 0;
    }
    current.push({ city: item.city, district: item.district, geometryJson });
    size += geometryJson.length;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}
