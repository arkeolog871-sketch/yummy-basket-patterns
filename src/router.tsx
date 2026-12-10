import { MutationCache, QueryClient } from "@tanstack/react-query";
import { createRouter, type AnyRoute, type RouteComponent } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { APP_SCROLL_ID } from "./lib/app-scroll";
import { RouteHydratedMarker } from "./components/system/RouteHydratedMarker";

/**
 * Her sayfa bileşeninin sonuna görünmez bir işaret ekler: sayfa, kök düzenden
 * sonra ayrı bir turda bağlandığı için "sayfa hazır" anını yalnız sayfanın
 * içinden öğrenebiliriz (bkz. lib/route-hydration.ts). Sunucuda da aynı sarma
 * yapılır, çizilen HTML değişmez.
 */
function addHydrationMarkers(routes: AnyRoute[]) {
  for (const route of routes) {
    if (route.isRoot) continue;
    const Original = route.options.component as RouteComponent | undefined;
    if (!Original) continue;
    const Wrapped: RouteComponent = (props) => (
      <>
        <Original {...props} />
        <RouteHydratedMarker />
      </>
    );
    if (Original.preload) Wrapped.preload = Original.preload;
    route.options.component = Wrapped;
  }
}

export const getRouter = () => {
  const queryClient: QueryClient = new QueryClient({
    // Kurucu panelinde herhangi bir işlem bitince "Bugün" rozetleri ve bekleyen
    // işler hemen yenilensin (60 sn'lik önbelleği beklemesin). Sorgu yalnız
    // kurucu panelinde var; başka sayfalarda bu çağrı bir şey yapmaz.
    mutationCache: new MutationCache({
      onSettled: () => {
        void queryClient.invalidateQueries({ queryKey: ["founder-overview"] });
      },
    }),
    defaultOptions: {
      // Menü/kategori/restoran listesi gibi veriler saniyeler içinde değişmiyor;
      // her sayfa geçişinde/yeniden yüklemede ağdan tekrar çekmek yerine bir süre
      // önbellekten anında göster — mutasyonlar zaten ilgili sorguları elle
      // invalidate ediyor, bu yüzden gerçek zamanlı akışlar (sipariş durumu vb.)
      // etkilenmiyor.
      queries: { staleTime: 60_000 },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // iOS kabuğunda belge kaymıyor, içerik alanı kayıyor. Yeni sayfa bu alanın
    // da başından açılsın; geri dönüşte eski konum geri yüklenir.
    scrollToTopSelectors: [`#${APP_SCROLL_ID}`],
    // Bağlantı üzerine gelinir gelinmez (tıklamadan önce) veriyi önceden çekmeye
    // başla — gezinme neredeyse anında hissettirir.
    defaultPreload: "intent",
    defaultPreloadStaleTime: 30_000,
  });

  addHydrationMarkers(Object.values(router.routesById) as AnyRoute[]);

  return router;
};
