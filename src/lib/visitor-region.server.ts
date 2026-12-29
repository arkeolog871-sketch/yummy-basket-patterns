import { normalizeBoundaryGeometry } from "./official-boundary";
import { findStoredOfficialRegion, type StoredOfficialBoundary } from "./official-region";
import { fetchAllPages } from "./paged-fetch";
import { pickVisitorRegion } from "./region-view";
import type { VisitorRegion } from "./visitor-region.functions";

/**
 * Müşterinin konumundan ilçe: yalnız kayıtlı ilçe sınırlarına bakılır (canlı
 * MİDAS çağrılmaz). Konum hiçbir yere yazılmaz.
 */
export async function lookupVisitorRegion(lat: number, lng: number): Promise<VisitorRegion> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [near, businesses] = await Promise.all([
    supabaseAdmin
      .from("official_region_boundaries")
      .select("city, district, geometry")
      .lte("min_lng", lng)
      .gte("max_lng", lng)
      .lte("min_lat", lat)
      .gte("max_lat", lat),
    fetchAllPages(async (from, to) => {
      const { data, error } = await supabaseAdmin
        .from("restaurants")
        .select("city, district, latitude, longitude")
        .eq("is_active", true)
        .order("id", { ascending: true })
        .range(from, to);
      if (error) throw new Error(error.message);
      return data ?? [];
    }),
  ]);
  if (near.error) throw new Error(near.error.message);
  const boundaries: StoredOfficialBoundary[] = [];
  for (const row of near.data ?? []) {
    const geometry = normalizeBoundaryGeometry(row.geometry);
    if (geometry) boundaries.push({ city: row.city, district: row.district, geometry });
  }
  const place = findStoredOfficialRegion(boundaries, lat, lng);
  return { place, region: pickVisitorRegion(place, { lat, lng }, businesses) };
}
