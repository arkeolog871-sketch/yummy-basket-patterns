import { createFileRoute, useNavigate, ClientOnly } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useState, Suspense, lazy } from "react";
import { Clock, MapPinned, Search, ShoppingBag } from "lucide-react";
import {
  QUICK_FILTERS,
  matchesQuickFilters,
  type QuickFilterId,
  type QuickFilterState,
} from "@/lib/business-filters";
import { restaurantsQuery, categoriesQuery, type RestoranSearch } from "@/lib/catalog.queries";
import { skipEagerServerFetch } from "@/lib/session-hint-cookie";
import { RestaurantCard } from "@/components/restaurant/RestaurantCard";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useAppCategories } from "@/hooks/useTaxonomy";
import { useRegion } from "@/hooks/useRegion";
import { businessesInRegion } from "@/lib/region-view";
import { RegionNotice } from "@/components/home/RegionNotice";

/** Liste adresi: arama, kategori ve tek dokunuşluk süzgeçler (?adres=true). */
type ListSearch = RestoranSearch & {
  acik?: true | undefined;
  siparis?: true | undefined;
  adres?: true | undefined;
};

const QUICK_FILTER_ICONS: Record<QuickFilterId, typeof Clock> = {
  acik: Clock,
  siparis: ShoppingBag,
  adres: MapPinned,
};

const AllBusinessesMap = lazy(() => import("@/components/business/AllBusinessesMap"));

export const Route = createFileRoute("/restoranlar")({
  validateSearch: (search: Record<string, unknown>): ListSearch => {
    const flag = (key: string) => {
      const value = search[key];
      return value === true || value === "1" || value === 1 ? (true as const) : undefined;
    };
    return {
      q: typeof search["q"] === "string" && search["q"] ? search["q"] : undefined,
      kategori:
        typeof search["kategori"] === "string" && search["kategori"]
          ? search["kategori"]
          : undefined,
      acik: flag("acik"),
      siparis: flag("siparis"),
      adres: flag("adres"),
    };
  },
  // Süzgeçler tarayıcıda uygulanır; liste yalnız arama ve kategoriyle çekilir.
  loaderDeps: ({ search }) => ({ q: search.q, kategori: search.kategori }),
  loader: async ({ context, deps }) => {
    // bkz. index.tsx: anasayfayla aynı gerekçe, oturum ipucu yoksa listeyi
    // sunucu yanıtına gömmeden geç.
    if (skipEagerServerFetch()) return;
    try {
      await Promise.all([
        context.queryClient.ensureQueryData(restaurantsQuery(deps)),
        context.queryClient.ensureQueryData(categoriesQuery),
      ]);
    } catch {
      console.error("[catalog] restoran listesi yüklenemedi");
      context.queryClient.setQueryData(restaurantsQuery(deps).queryKey, []);
      context.queryClient.setQueryData(categoriesQuery.queryKey, []);
    }
  },
  errorComponent: () => (
    <div className="mx-auto max-w-lg px-4 py-20 text-center">
      <p className="font-semibold">İşletmeler şu anda yüklenemedi</p>
      <p className="mt-2 text-sm text-muted-foreground">
        Lütfen sayfayı yenileyin veya birazdan tekrar deneyin.
      </p>
    </div>
  ),
  head: () => ({
    meta: [
      { title: "İşletmeler — SüperCep" },
      {
        name: "description",
        content:
          "Yakınınızdaki işletmeleri arayın; kategoriye, açık olanlara, sipariş alanlara ve adrese gelenlere göre süzün.",
      },
      { property: "og:title", content: "İşletmeler — SüperCep" },
      {
        property: "og:description",
        content: "Yakınınızdaki yerel işletmeleri kategoriye ve ihtiyacınıza göre bulun.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RestaurantsPage,
});

function RestaurantsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { data: allRestaurants } = useSuspenseQuery(
    restaurantsQuery({ q: search.q, kategori: search.kategori }),
  );
  const quick: QuickFilterState = {
    acik: Boolean(search.acik),
    siparis: Boolean(search.siparis),
    adres: Boolean(search.adres),
  };
  const regionState = useRegion({ detect: true });
  const inRegion = businessesInRegion(allRestaurants, regionState.region);
  // Bölge belli olmadan başka bölgelerin işletmeleri gösterilmez.
  const restaurants = regionState.ready
    ? inRegion.filter((restaurant) => matchesQuickFilters(restaurant, quick))
    : [];
  const { data: categories } = useSuspenseQuery(categoriesQuery);
  const { categories: sectors } = useAppCategories();
  const [term, setTerm] = useState(search.q ?? "");

  useEffect(() => setTerm(search.q ?? ""), [search.q]);

  /** Verilen alanları değiştirir, diğerlerini (süzgeçler dahil) korur. */
  function apply(patch: ListSearch) {
    void navigate({ search: (previous) => ({ ...previous, ...patch }) });
  }

  function clearAll() {
    void navigate({ search: {} });
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10">
      <h1 className="text-3xl">İşletmeler</h1>
      <p className="mt-2 text-sm text-muted-foreground" data-testid="business-count">
        {regionState.ready
          ? `${restaurants.length} işletme listeleniyor`
          : "Bölgenizdeki işletmeler bulunuyor…"}
      </p>
      <RegionNotice state={regionState} />

      <form
        className="mt-6 flex max-w-xl gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          apply({ q: term.trim() || undefined });
        }}
      >
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            name="q"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="İşletme, hizmet veya ürün ara"
            aria-label="İşletme ara"
            className="h-11 rounded-full bg-card pl-9"
          />
        </div>
        <Button type="submit" className="h-11 rounded-full px-6">
          Ara
        </Button>
      </form>

      <div className="no-scrollbar mt-5 flex gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => apply({ kategori: undefined })}
          className={`shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
            search.kategori
              ? "border-border bg-card hover:bg-warm hover:text-warm-foreground"
              : "border-transparent bg-primary text-primary-foreground"
          }`}
        >
          Tümü
        </button>
        {categories.map((category) => {
          const active = search.kategori === category.name;
          return (
            <button
              key={category.name}
              type="button"
              onClick={() => apply({ kategori: active ? undefined : category.name })}
              className={`shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
                active
                  ? "border-transparent bg-primary text-primary-foreground"
                  : "border-border bg-card hover:bg-warm hover:text-warm-foreground"
              }`}
            >
              {category.name}
            </button>
          );
        })}
      </div>

      <div
        className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1"
        role="group"
        aria-label="Hızlı süzgeçler"
      >
        {QUICK_FILTERS.map((filter) => {
          const active = Boolean(quick[filter.id]);
          const Icon = QUICK_FILTER_ICONS[filter.id];
          return (
            <button
              key={filter.id}
              type="button"
              aria-pressed={active}
              onClick={() => apply({ [filter.id]: active ? undefined : true })}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
                active
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="size-4" aria-hidden="true" />
              {filter.label}
            </button>
          );
        })}
      </div>

      <div className="mt-8">
        <ClientOnly fallback={<MapSkeleton />}>
          <Suspense fallback={<MapSkeleton />}>
            <AllBusinessesMap businesses={restaurants} />
          </Suspense>
        </ClientOnly>
      </div>

      {!regionState.ready ? null : restaurants.length === 0 ? (
        <div className="mt-12 rounded-3xl border border-dashed border-border bg-card p-10 text-center">
          <p className="font-semibold">Aramanıza uygun işletme bulamadık</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Farklı bir kelime deneyin, süzgeçleri kaldırın veya yukarıdan başka bir bölge seçin.
          </p>
          <Button className="mt-5 rounded-full" onClick={clearAll}>
            Süzgeçleri temizle
          </Button>
        </div>
      ) : (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {restaurants.map((restaurant) => (
            <RestaurantCard
              key={restaurant.id}
              restaurant={restaurant}
              categoryColor={sectors.find((sector) => sector.slug === restaurant.sector)?.color}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function MapSkeleton() {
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
