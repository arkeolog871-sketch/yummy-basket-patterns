import { foldRegionName, displayRegionName, type RegionArea } from "./application-region";
import {
  boundaryBounds,
  boundaryPointCount,
  boundaryProblemMessage,
  checkBoundaryGeometry,
  fitBoundaryToKnownPoints,
  normalizeBoundaryGeometry,
  type BoundaryPoint,
} from "./official-boundary";
import {
  findStoredOfficialRegion,
  parseOfficialRegionPayload,
  pointInOfficialGeometry,
  resolveOfficialRegion,
  storedBoundariesCoverAreas,
  type OfficialGeometry,
  type OfficialRegionFeature,
  type OfficialRegionResult,
  type StoredOfficialBoundary,
} from "./official-region";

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

type MidasLookup = { result: OfficialRegionResult; geometry: OfficialGeometry | null };

/**
 * İçişleri Bakanlığı İller İdaresi Genel Müdürlüğü MİDAS "İLÇE SINIRI"
 * açık veri katmanı (canlı). Servis hatası ile bölge dışında olma durumu asla
 * birbirine karıştırılmaz. Bulunan ilçenin sınırı da döner ki kaydedilebilsin.
 */
async function lookupMidasRegion(lat: number, lng: number): Promise<MidasLookup> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(buildMidasDistrictUrl(lat, lng), {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) return { result: { status: "unavailable" }, geometry: null };
    const payload: unknown = await response.json();
    const result = parseOfficialRegionPayload(payload, lat, lng);
    let geometry: OfficialGeometry | null = null;
    if (result.status === "found") {
      const features = (payload as { features?: OfficialRegionFeature[] }).features ?? [];
      for (const feature of features) {
        const candidate = normalizeBoundaryGeometry(feature?.geometry);
        if (candidate && pointInOfficialGeometry(lng, lat, candidate)) {
          geometry = candidate;
          break;
        }
      }
    }
    return { result, geometry };
  } catch {
    return { result: { status: "unavailable" }, geometry: null };
  } finally {
    clearTimeout(timeout);
  }
}

async function activeServiceAreas(): Promise<RegionArea[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("service_areas")
    .select("city, district")
    .eq("is_active", true);
  if (error) throw new Error(error.message);
  return data ?? [];
}

type BoundarySource = "midas_live" | "founder_upload" | "openstreetmap";

async function storeBoundary(input: {
  area: RegionArea;
  geometry: OfficialGeometry;
  source: BoundarySource;
  fileName: string | null;
  userId: string | null;
}): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const bounds = boundaryBounds(input.geometry);
  const { error } = await supabaseAdmin.from("official_region_boundaries").upsert(
    {
      city: displayRegionName(input.area.city),
      district: displayRegionName(input.area.district),
      city_key: foldRegionName(input.area.city),
      district_key: foldRegionName(input.area.district),
      geometry: input.geometry,
      min_lng: bounds.minLng,
      min_lat: bounds.minLat,
      max_lng: bounds.maxLng,
      max_lat: bounds.maxLat,
      point_count: boundaryPointCount(input.geometry),
      source: input.source,
      source_file_name: input.fileName,
      loaded_by: input.userId,
      loaded_at: new Date().toISOString(),
    },
    { onConflict: "city_key,district_key" },
  );
  if (error) throw new Error(error.message);
}

function matchingArea(areas: RegionArea[], region: RegionArea): RegionArea | null {
  const cityKey = foldRegionName(region.city);
  const districtKey = foldRegionName(region.district);
  return (
    areas.find(
      (area) =>
        foldRegionName(area.city) === cityKey && foldRegionName(area.district) === districtKey,
    ) ?? null
  );
}

/**
 * Noktanın resmî ilçesini bulur. Önce veritabanındaki kayıtlı resmî sınıra
 * bakılır (ağ gerektirmez, MİDAS kapalıyken de çalışır); sınırı kayıtlı
 * olmayan bölge varsa canlı MİDAS denenir ve yanıt gelirse sınır kaydedilir.
 */
export async function lookupOfficialRegion(lat: number, lng: number): Promise<OfficialRegionResult> {
  let storedMatch: { city: string; district: string } | null = null;
  let allAreasStored = false;
  let areas: RegionArea[] = [];
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [areaRows, summary, near] = await Promise.all([
      activeServiceAreas(),
      supabaseAdmin.from("official_region_boundaries").select("city, district").limit(2000),
      // Geometri yalnız nokta sınır kutusunun içindeyse indirilir.
      supabaseAdmin
        .from("official_region_boundaries")
        .select("city, district, geometry")
        .lte("min_lng", lng)
        .gte("max_lng", lng)
        .lte("min_lat", lat)
        .gte("max_lat", lat),
    ]);
    if (summary.error) throw new Error(summary.error.message);
    if (near.error) throw new Error(near.error.message);
    areas = areaRows;
    allAreasStored = storedBoundariesCoverAreas(areas, summary.data ?? []);
    const boundaries: StoredOfficialBoundary[] = [];
    for (const row of near.data ?? []) {
      const geometry = normalizeBoundaryGeometry(row.geometry);
      if (geometry) boundaries.push({ city: row.city, district: row.district, geometry });
    }
    storedMatch = findStoredOfficialRegion(boundaries, lat, lng);
  } catch (error) {
    console.error("[official-region] kayıtlı sınır okunamadı", error);
  }

  if (storedMatch || allAreasStored) {
    return resolveOfficialRegion({ storedMatch, live: null, allAreasStored });
  }

  const live = await lookupMidasRegion(lat, lng);
  if (live.result.status === "found" && live.geometry) {
    const area = matchingArea(areas, live.result);
    if (area && checkBoundaryGeometry(live.geometry) === null) {
      try {
        await storeBoundary({
          area,
          geometry: live.geometry,
          source: "midas_live",
          fileName: null,
          userId: null,
        });
      } catch (error) {
        console.error("[official-region] sınır kaydedilemedi", error);
      }
    }
  }
  return resolveOfficialRegion({ storedMatch, live: live.result, allAreasStored });
}

export type OfficialBoundaryStatus = {
  city: string;
  district: string;
  source: BoundarySource;
  fileName: string | null;
  pointCount: number;
  loadedAt: string;
};

export async function listOfficialBoundaryStatuses(): Promise<OfficialBoundaryStatus[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("official_region_boundaries")
    .select("city, district, source, source_file_name, point_count, loaded_at")
    .order("city_key")
    .order("district_key")
    .limit(2000);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    city: row.city,
    district: row.district,
    source:
      row.source === "midas_live" || row.source === "openstreetmap" ? row.source : "founder_upload",
    fileName: row.source_file_name,
    pointCount: row.point_count,
    loadedAt: row.loaded_at,
  }));
}

/** Bölgedeki işletmelerin bilinen konumları; yüklenen sınırı sınamak için. */
async function knownBusinessPoints(area: RegionArea): Promise<BoundaryPoint[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("restaurants")
    .select("city, district, latitude, longitude")
    .not("latitude", "is", null)
    .not("longitude", "is", null)
    .limit(2000);
  if (error) throw new Error(error.message);
  const cityKey = foldRegionName(area.city);
  const districtKey = foldRegionName(area.district);
  const points: BoundaryPoint[] = [];
  for (const row of data ?? []) {
    if (foldRegionName(row.city) !== cityKey || foldRegionName(row.district) !== districtKey) continue;
    if (typeof row.latitude !== "number" || typeof row.longitude !== "number") continue;
    points.push({ lat: row.latitude, lng: row.longitude });
  }
  return points;
}

async function serviceAreaById(id: string): Promise<RegionArea> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("service_areas")
    .select("city, district")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Bölge bulunamadı.");
  return data;
}

export type BoundarySaveResult = { pointCount: number; inside: number; total: number };

/** Yöneticinin resmî kaynaktan indirdiği ilçe sınırını denetleyip kaydeder. */
export async function saveUploadedBoundary(input: {
  areaId: string;
  geometry: unknown;
  fileName: string | null;
  userId: string;
}): Promise<BoundarySaveResult> {
  const area = await serviceAreaById(input.areaId);
  const geometry = normalizeBoundaryGeometry(input.geometry);
  if (!geometry) throw new Error(boundaryProblemMessage("invalid_geometry"));
  const problem = checkBoundaryGeometry(geometry);
  const fit = fitBoundaryToKnownPoints(geometry, await knownBusinessPoints(area));
  if (!fit) {
    throw new Error(
      problem
        ? boundaryProblemMessage(problem)
        : `Bu sınır ${displayRegionName(area.district)} ilçesindeki işletmelerin konumlarıyla uyuşmuyor. Doğru ilçenin dosyasını seçtiğinizi kontrol edin.`,
    );
  }
  const finalProblem = checkBoundaryGeometry(fit.geometry);
  if (finalProblem) throw new Error(boundaryProblemMessage(finalProblem));
  await storeBoundary({
    area,
    geometry: fit.geometry,
    source: "founder_upload",
    fileName: input.fileName,
    userId: input.userId,
  });
  return { pointCount: boundaryPointCount(fit.geometry), inside: fit.inside, total: fit.total };
}

/** Bölgedeki işletmelerin orta noktasıyla MİDAS'tan sınırı almayı dener. */
export async function fetchBoundaryFromMidas(areaId: string): Promise<BoundarySaveResult | null> {
  const area = await serviceAreaById(areaId);
  const points = await knownBusinessPoints(area);
  if (points.length === 0) {
    throw new Error("Bu bölgede konumu kayıtlı işletme yok; sınırı dosyadan yükleyin.");
  }
  const sorted = (values: number[]) => [...values].sort((a, b) => a - b);
  const lats = sorted(points.map((point) => point.lat));
  const lngs = sorted(points.map((point) => point.lng));
  const lat = lats[Math.floor(lats.length / 2)];
  const lng = lngs[Math.floor(lngs.length / 2)];
  if (lat === undefined || lng === undefined) return null;
  const live = await lookupMidasRegion(lat, lng);
  if (live.result.status !== "found" || !live.geometry) return null;
  if (!matchingArea([area], live.result)) return null;
  if (checkBoundaryGeometry(live.geometry) !== null) return null;
  await storeBoundary({
    area,
    geometry: live.geometry,
    source: "midas_live",
    fileName: null,
    userId: null,
  });
  const inside = points.filter((point) =>
    live.geometry ? pointInOfficialGeometry(point.lng, point.lat, live.geometry) : false,
  ).length;
  return { pointCount: boundaryPointCount(live.geometry), inside, total: points.length };
}

export type BoundaryBatchItem = { city: string; district: string; geometry: unknown };

/**
 * Bütün Türkiye ilçe sınırı dosyasının bir parçasını kaydeder. Her sınır ayrı
 * denetlenir; hizmet bölgesi olan ilçelerin sınırı ayrıca bölgedeki
 * işletmelerin konumlarıyla sınanır ve uyuşmazsa parça hiç kaydedilmez.
 */
export async function saveBoundaryBatch(input: {
  items: BoundaryBatchItem[];
  fileName: string | null;
  userId: string | null;
  source?: "founder_upload" | "openstreetmap";
}): Promise<{ saved: number; skipped: number }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: areaRows, error: areaError } = await supabaseAdmin
    .from("service_areas")
    .select("city, district");
  if (areaError) throw new Error(areaError.message);
  const areas: RegionArea[] = areaRows ?? [];

  const rows = new Map<string, {
    city: string; district: string; city_key: string; district_key: string;
    geometry: OfficialGeometry; min_lng: number; min_lat: number; max_lng: number; max_lat: number;
    point_count: number; source: BoundarySource; source_file_name: string | null;
    loaded_by: string | null; loaded_at: string;
  }>();
  let skipped = 0;
  const loadedAt = new Date().toISOString();
  for (const item of input.items) {
    const geometry = normalizeBoundaryGeometry(item.geometry);
    const cityKey = foldRegionName(item.city);
    const districtKey = foldRegionName(item.district);
    if (!geometry || !cityKey || !districtKey || checkBoundaryGeometry(geometry) !== null) {
      skipped += 1;
      continue;
    }
    const area = matchingArea(areas, item);
    if (area) {
      const points = await knownBusinessPoints(area);
      const inside = points.filter((point) =>
        pointInOfficialGeometry(point.lng, point.lat, geometry),
      ).length;
      if (points.length >= 3 && inside * 2 < points.length) {
        throw new Error(
          `Dosyadaki ${displayRegionName(item.district)} sınırı, bu ilçedeki işletmelerin konumlarıyla uyuşmuyor. Yükleme durduruldu; dosyanın ilçe sınırı katmanı olduğunu kontrol edin.`,
        );
      }
    }
    const bounds = boundaryBounds(geometry);
    rows.set(`${cityKey}|${districtKey}`, {
      city: displayRegionName(item.city),
      district: displayRegionName(item.district),
      city_key: cityKey,
      district_key: districtKey,
      geometry,
      min_lng: bounds.minLng,
      min_lat: bounds.minLat,
      max_lng: bounds.maxLng,
      max_lat: bounds.maxLat,
      point_count: boundaryPointCount(geometry),
      source: input.source ?? "founder_upload",
      source_file_name: input.fileName,
      loaded_by: input.userId,
      loaded_at: loadedAt,
    });
  }
  if (rows.size > 0) {
    const { error } = await supabaseAdmin
      .from("official_region_boundaries")
      .upsert([...rows.values()], { onConflict: "city_key,district_key" });
    if (error) throw new Error(error.message);
  }
  return { saved: rows.size, skipped };
}
