import { useEffect } from "react";
import { useMatch, useRouterState } from "@tanstack/react-router";
import { markRouteTreeHydrated } from "@/lib/route-hydration";

/**
 * Her sayfa bileşeninin sonuna eklenir (bkz. router.tsx). Hiçbir şey çizmez;
 * en alttaki sayfa bağlandığında "sayfa hazır" işaretini verir.
 */
export function RouteHydratedMarker() {
  const matchId = useMatch({ strict: false, select: (match) => match.id });
  const leafId = useRouterState({
    select: (state) => state.matches[state.matches.length - 1]?.id,
  });
  useEffect(() => {
    if (matchId === leafId) markRouteTreeHydrated();
  }, [matchId, leafId]);
  return null;
}
