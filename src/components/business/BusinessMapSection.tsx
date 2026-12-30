import { Suspense, lazy } from "react";
import { ClientOnly } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { LazyMount } from "@/components/system/InView";
import type { RegionArea } from "@/lib/application-region";
import { businessPinsQuery, type BusinessListFilters } from "@/lib/catalog.queries";

const AllBusinessesMap = lazy(() => import("@/components/business/AllBusinessesMap"));

/** İşletme haritası: harita kodu ve iğneler yalnız ekrana yaklaşınca iner. */
export function BusinessMapSection(props: {
  filters: BusinessListFilters;
  region: RegionArea | null;
}) {
  return (
    <LazyMount height={430}>
      <ClientOnly fallback={<MapSkeleton />}>
        <LoadedMap {...props} />
      </ClientOnly>
    </LazyMount>
  );
}

function LoadedMap({
  filters,
  region,
}: {
  filters: BusinessListFilters;
  region: RegionArea | null;
}) {
  const pins = useQuery(businessPinsQuery(filters, region));
  if (pins.isError && !pins.data) return null;
  if (!pins.data) return <MapSkeleton />;
  return (
    <Suspense fallback={<MapSkeleton />}>
      <AllBusinessesMap businesses={pins.data} />
    </Suspense>
  );
}

export function MapSkeleton() {
  return (
    <div className="rounded-3xl border border-border/70 bg-card p-5 shadow-card">
      <div className="flex items-center gap-2">
        <div className="size-4 rounded-full bg-muted" />
        <div className="h-4 w-32 rounded bg-muted" />
      </div>
      <div className="mt-3 h-[360px] animate-pulse rounded-2xl bg-muted" />
    </div>
  );
}
