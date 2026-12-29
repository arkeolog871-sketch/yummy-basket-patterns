import { MapPin } from "lucide-react";
import { displayRegionName } from "@/lib/application-region";
import { isCentralDistrict } from "@/lib/region-view";
import type { RegionState } from "@/lib/region-store";

/** Listenin hangi bölgeye ait olduğunu söyler. */
export function RegionNotice({ state }: { state: RegionState }) {
  if (!state.ready) return null;
  const { region, place } = state;
  const text = !region
    ? "Konumunuz alınamadı, bütün bölgeler gösteriliyor. Yukarıdan bölgenizi seçin."
    : place
      ? `${displayRegionName(place.district)} bölgesinde henüz işletme yok. Size en yakın bölge gösteriliyor: ${displayRegionName(region.district)}.`
      : isCentralDistrict(region)
        ? `${displayRegionName(region.district)} ve ${displayRegionName(region.city)} merkez ilçelerindeki işletmeler`
        : `${displayRegionName(region.district)} işletmeleri`;
  return (
    <p
      className="flex items-start gap-1.5 text-sm text-muted-foreground"
      data-testid="region-notice"
    >
      <MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
      {text}
    </p>
  );
}
