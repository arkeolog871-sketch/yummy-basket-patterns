import { useEffect, useSyncExternalStore } from "react";
import {
  detectRegion,
  getRegionState,
  getServerRegionState,
  loadSavedRegion,
  subscribeRegion,
} from "@/lib/region-store";
import { whenRouteTreeHydrated } from "@/lib/route-hydration";
import { visitorRegionAtPoint } from "@/lib/visitor-region.functions";

const lookup = (point: { lat: number; lng: number }) => visitorRegionAtPoint({ data: point });

export const detectVisitorRegion = (force = false) => detectRegion(lookup, force);

/**
 * Seçili bölge. `detect` yalnız işletme listesi olan sayfalarda verilir; konum
 * izni başka sayfada sorulmaz. Saklanan seçim sayfa bağlandıktan sonra okunur
 * (sunucu HTML'iyle ilk çizim aynı kalsın, React #418/#421 olmasın).
 */
export function useRegion({ detect = false }: { detect?: boolean } = {}) {
  const state = useSyncExternalStore(subscribeRegion, getRegionState, getServerRegionState);
  useEffect(
    () =>
      whenRouteTreeHydrated(() => {
        loadSavedRegion();
        if (detect) void detectVisitorRegion();
      }),
    [detect],
  );
  return state;
}
