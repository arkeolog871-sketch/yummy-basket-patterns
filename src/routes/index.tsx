import { createFileRoute, useNavigate, ClientOnly } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState, Suspense, lazy } from "react";
import { Search, Rows3, Columns2, Columns3 } from "lucide-react";
import {
  BUSINESS_COLUMNS_KEY,
  DEFAULT_BUSINESS_COLUMNS,
  parseBusinessColumns,
  type BusinessColumns,
} from "@/lib/business-grid";
import { RestaurantCard } from "@/components/restaurant/RestaurantCard";
import { homeQuery, type HomeSearch } from "@/lib/catalog.queries";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { categoryChipText } from "@/lib/category-colors";
import { seedFromHex, themeBackgroundHex } from "@/lib/theme-palette";
import { fetchPublicBanners } from "@/lib/advertisements";
import {
  HeroBannerPlaceholder,
  HeroBannerSlider,
  legacySlidesToBanners,
} from "@/components/home/HeroBannerSlider";
import { BusinessApplyCta } from "@/components/home/BusinessApplyCta";
import { CategoryShelves, FeaturedStrip } from "@/components/home/HomeShelves";
import { buildHomeShelves, featuredBusinesses } from "@/lib/home-shelves";
import { skipEagerServerFetch } from "@/lib/session-hint-cookie";
import { useAppCategories } from "@/hooks/useTaxonomy";
import { useRegion } from "@/hooks/useRegion";
import { businessesInRegion } from "@/lib/region-view";
import { RegionNotice } from "@/components/home/RegionNotice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const AllBusinessesMap = lazy(() => import("@/components/business/AllBusinessesMap"));

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): HomeSearch => ({
    kategori:
      typeof search["kategori"] === "string" && /^[a-z0-9-]{2,40}$/.test(search["kategori"])
        ? search["kategori"]
        : undefined,
    q: typeof search["q"] === "string" && search["q"] ? search["q"] : undefined,
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    // Anasayfa artık kayıt duvarının arkasında (HomeAuthGate): oturum ipucu
    // yoksa (anonim ziyaretçi/crawler) tüm işletme listesini sunucu
    // yanıtına gömmeden geç — yalnızca kayıt tamamlandıktan sonra, istemci
    // tarafında yüklenir. Gerçek oturumlu bir tarayıcıda bu hiç devreye
    // girmez (bkz. session-hint-cookie.ts).
    if (skipEagerServerFetch()) return { businesses: undefined, loadedAt: 0 };
    try {
      // Sonuç DÖNDÜRÜLÜR: yükleyici verisi sunucudan istemciye taşınır, sorgu
      // önbelleği taşınmaz. Döndürülmezse istemci hidrasyonda listeyi
      // "yükleniyor" sanıyor, sunucu "N işletme listeleniyor" basmış oluyor:
      // React #418 (ölçüldü, canlı: ana sayfada her açılışta).
      const businesses = await context.queryClient.ensureQueryData(homeQuery(deps));
      return { businesses, loadedAt: Date.now() };
    } catch {
      // Hatada boş liste yazma: istemci "boş ama taze" sanıp yeniden denemez.
      // Önbelleği boş bırak, bileşen hata kartını gösterip yeniden dener.
      console.error("[catalog] ana sayfa yüklenemedi");
      return { businesses: undefined, loadedAt: 0 };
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
  notFoundComponent: () => (
    <div className="mx-auto max-w-lg px-4 py-20 text-center">
      <p className="font-semibold">Sayfa bulunamadı</p>
    </div>
  ),
  head: () => ({
    meta: [
      { title: "SüperCep — Şehrin cebinde" },
      {
        name: "description",
        content:
          "Şehrinizdeki işletmeleri tek yerde bulun: yemek, market, giyim, usta, taksi ve daha fazlası. İşletmeyi arayın, WhatsApp'tan yazın veya sipariş verin.",
      },
      { property: "og:title", content: "SüperCep — Şehrin cebinde" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      {
        property: "og:description",
        content:
          "Şehrinizdeki işletmeleri tek yerde bulun; arayın, WhatsApp'tan yazın veya sipariş verin.",
      },
    ],
  }),
  component: Index,
});

function Index() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { settings, isDark } = useSiteSettings();
  const pageBackground = themeBackgroundHex(
    seedFromHex(settings.primary_color),
    isDark ? "dark" : "light",
  );
  const { categories } = useAppCategories();
  const loaderData = Route.useLoaderData();
  const homeQueryResult = useQuery({
    ...homeQuery(search),
    // Sunucunun yüklediği liste hidrasyonda hazır olsun (bkz. loader).
    initialData: () => loaderData?.businesses,
    initialDataUpdatedAt: () => loaderData?.loadedAt,
    // Yükleme başarısızsa sessizce boş liste gösterme: birkaç kez otomatik dene,
    // olmazsa kullanıcıya hata kartı + "Tekrar dene" göster.
    retry: 2,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
  });
  // Liste her zaman tek bölgenindir: konumdaki ilçe ya da başlıktan seçilen.
  const regionState = useRegion({ detect: true });
  const { region } = regionState;
  const results = useMemo(
    () => businessesInRegion(homeQueryResult.data ?? [], region),
    [homeQueryResult.data, region],
  );
  // Bölge belli olmadan liste çizilmez: önce bütün bölgeler görünüp sonra
  // tek bölgeye düşmesin.
  const loadingFirst = homeQueryResult.isPending || !regionState.ready;
  const loadFailed = homeQueryResult.isError && results.length === 0;
  const bannersQuery = useQuery({
    queryKey: ["public-banners"],
    queryFn: fetchPublicBanners,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  const [term, setTerm] = useState(search.q ?? "");
  const [columns, setColumns] = useState<BusinessColumns>(DEFAULT_BUSINESS_COLUMNS);
  const activeSector = search.kategori;
  // Filtre ve arama yokken vitrin (öne çıkanlar + kategori rafları); biri
  // seçilince tek listelik ızgara (sütun seçimi o görünümde).
  const browsing = !activeSector && !search.q;
  const shelves = useMemo(() => buildHomeShelves(results, categories), [results, categories]);
  const featured = useMemo(() => featuredBusinesses(results), [results]);
  const liveBanners = bannersQuery.data && bannersQuery.data.length > 0 ? bannersQuery.data : [];
  // Eski tek banner yalnız reklam listesi GELDİKTEN sonra ve boşsa yedek.
  // Yüklenirken yedeğe düşülüyordu: 2 MB'lık eski banner her açılışta
  // indirilip hemen reklamlarla değiştiriliyordu (ölçüldü, canlı).
  const bannerSlides = liveBanners.length
    ? liveBanners
    : !bannersQuery.isPending && settings.banner_url
      ? legacySlidesToBanners([
          { id: "banner", title: "", imageUrl: settings.banner_url, href: "/" },
        ])
      : [];

  useEffect(() => setTerm(search.q ?? ""), [search.q]);

  useEffect(() => {
    try {
      setColumns(parseBusinessColumns(localStorage.getItem(BUSINESS_COLUMNS_KEY)));
    } catch {
      // Depolama kapalı olsa da görünüm seçimi çalışır.
    }
  }, []);

  function selectColumns(next: BusinessColumns) {
    setColumns(next);
    try {
      localStorage.setItem(BUSINESS_COLUMNS_KEY, String(next));
    } catch {
      // Tercih bu oturumda korunur.
    }
  }

  const gridClass = `mt-7 grid items-start gap-2 sm:gap-4 ${
    columns === 1 ? "grid-cols-1" : columns === 2 ? "grid-cols-2" : "grid-cols-3"
  }`;

  function apply(next: HomeSearch) {
    navigate({ to: "/", search: next });
  }

  function runSearch() {
    const raw = term.trim();
    if (!raw) {
      apply({ kategori: activeSector });
      return;
    }
    apply({ kategori: activeSector, q: raw });
  }

  return (
    <div>
      {/*
        Üstte arama, hemen altında reklam: reklam ilk ekranda ve başka bir
        kaydırmalı alanla yan yana değil (rafların arasında kayboluyordu).
      */}
      <section className="bg-gradient-hero">
        <div className="mx-auto w-full max-w-6xl px-4 pb-5 pt-4 lg:pb-8 lg:pt-6">
          <form
            className="max-w-xl"
            onSubmit={(event) => {
              event.preventDefault();
              runSearch();
            }}
          >
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={term}
                  name="q"
                  onChange={(event) => setTerm(event.target.value)}
                  placeholder="Ne arıyorsun?"
                  aria-label="İşletme ara"
                  className="h-12 rounded-full bg-card pl-9"
                />
              </div>
              <Button type="submit" size="lg" className="h-12 rounded-full px-6">
                Ara
              </Button>
            </div>
          </form>

          {/* Reklam listesi gelene kadar aynı ölçüde boş yer tutulur: afiş
              sonradan belirince altındaki her şey aşağı itiliyordu (CLS). */}
          {bannerSlides.length > 0 ? (
            <div className="mt-4 lg:max-w-4xl">
              <HeroBannerSlider banners={bannerSlides} />
            </div>
          ) : bannersQuery.isPending ? (
            <div className="mt-4 lg:max-w-4xl">
              <HeroBannerPlaceholder />
            </div>
          ) : null}
        </div>
      </section>

      {browsing ? (
        <div className="mx-auto w-full max-w-6xl pb-12">
          {loadingFirst ? (
            <div className="space-y-6 px-4 pt-6" aria-label="İşletmeler yükleniyor">
              {[0, 1].map((i) => (
                <div key={i} className="h-56 animate-pulse rounded-3xl bg-muted" />
              ))}
            </div>
          ) : loadFailed ? (
            <div className="mx-4 mt-8 rounded-3xl border border-destructive/30 bg-card p-10 text-center">
              <p className="font-semibold">İşletmeler yüklenemedi</p>
              <p className="mt-2 text-sm text-muted-foreground">
                Bağlantı sorunu nedeniyle işletme listesi alınamadı. Birkaç kez otomatik olarak
                yeniden denedik; isterseniz şimdi tekrar deneyin.
              </p>
              <Button
                className="mt-5 rounded-full"
                onClick={() => void homeQueryResult.refetch()}
                disabled={homeQueryResult.isFetching}
              >
                {homeQueryResult.isFetching ? "Yeniden deneniyor…" : "Tekrar dene"}
              </Button>
            </div>
          ) : results.length === 0 ? (
            <p className="mx-4 mt-8 rounded-3xl border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
              {region ? "Bu bölgede henüz işletme yok." : "Henüz listelenen işletme yok."}
            </p>
          ) : (
            <>
              <div className="px-4 pt-5">
                <RegionNotice state={regionState} />
              </div>
              <FeaturedStrip businesses={featured} />
              <CategoryShelves
                shelves={shelves}
                pageBackground={pageBackground}
                onOpenCategory={(slug) => apply({ kategori: slug })}
              />
            </>
          )}
        </div>
      ) : null}

      {browsing ? null : (
        <section className="mx-auto w-full max-w-6xl px-4 py-12">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl">
                {activeSector
                  ? (categories.find((sector) => sector.slug === activeSector)?.label ??
                    activeSector)
                  : "Tüm işletmeler"}
              </h2>
              {!loadFailed && !loadingFirst ? (
                <p className="mt-1 text-sm text-muted-foreground">
                  {results.length} işletme listeleniyor
                  {search.q ? ` · “${search.q}” için` : ""}
                </p>
              ) : null}
              {!loadFailed && !loadingFirst ? <RegionNotice state={regionState} /> : null}
            </div>
            <div
              role="group"
              aria-label="İşletme görünümü"
              className="flex shrink-0 items-center gap-1 rounded-lg border border-border bg-card p-1"
            >
              {(
                [
                  { value: 1, Icon: Rows3 },
                  { value: 2, Icon: Columns2 },
                  { value: 3, Icon: Columns3 },
                ] as const
              ).map(({ value, Icon }) => (
                <Button
                  key={value}
                  type="button"
                  variant={columns === value ? "default" : "ghost"}
                  size="icon"
                  aria-label={`${value} sütun`}
                  title={`${value} sütun`}
                  aria-pressed={columns === value}
                  onClick={() => selectColumns(value)}
                >
                  <Icon className="size-4" />
                </Button>
              ))}
            </div>
          </div>

          <div className="no-scrollbar mt-5 flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => apply({ q: search.q })}
              className={`shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
                activeSector
                  ? "border-border bg-card hover:bg-warm hover:text-warm-foreground"
                  : "border-transparent bg-primary text-primary-foreground"
              }`}
            >
              Tümü
            </button>
            {categories.map((sector) => {
              const active = activeSector === sector.slug;
              const color = sector.color;
              // Koyu temada kategori rengi koyu zeminde okunmaz; aynı ton açılır.
              const text = color ? categoryChipText(color, pageBackground) : undefined;
              return (
                <button
                  key={sector.slug}
                  type="button"
                  onClick={() => apply({ q: search.q, kategori: active ? undefined : sector.slug })}
                  className={`shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
                    color
                      ? ""
                      : active
                        ? "border-transparent bg-primary text-primary-foreground"
                        : "border-border bg-card hover:bg-warm hover:text-warm-foreground"
                  }`}
                  style={
                    color
                      ? active
                        ? { backgroundColor: color, borderColor: color, color: "#fff" }
                        : { backgroundColor: `${color}1a`, borderColor: `${text}55`, color: text }
                      : undefined
                  }
                >
                  {sector.label}
                </button>
              );
            })}
          </div>

          {loadingFirst ? (
            <div className={gridClass}>
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-56 animate-pulse rounded-3xl bg-muted" />
              ))}
            </div>
          ) : loadFailed ? (
            <div className="mt-10 rounded-3xl border border-destructive/30 bg-card p-10 text-center">
              <p className="font-semibold">İşletmeler yüklenemedi</p>
              <p className="mt-2 text-sm text-muted-foreground">
                Bağlantı sorunu nedeniyle işletme listesi alınamadı. Birkaç kez otomatik olarak
                yeniden denedik; isterseniz şimdi tekrar deneyin.
              </p>
              <Button
                className="mt-5 rounded-full"
                onClick={() => void homeQueryResult.refetch()}
                disabled={homeQueryResult.isFetching}
              >
                {homeQueryResult.isFetching ? "Yeniden deneniyor…" : "Tekrar dene"}
              </Button>
            </div>
          ) : results.length === 0 ? (
            <div className="mt-10 rounded-3xl border border-dashed border-border bg-card p-10 text-center">
              <p className="font-semibold">Aramanıza uygun işletme bulamadık</p>
              <p className="mt-2 text-sm text-muted-foreground">
                Farklı bir kelime deneyin, kategori filtresini kaldırın veya yukarıdan başka bir
                bölge seçin.
              </p>
              <Button
                className="mt-5 rounded-full"
                onClick={() => {
                  setTerm("");
                  apply({});
                }}
              >
                Filtreleri temizle
              </Button>
            </div>
          ) : (
            <>
              {homeQueryResult.isError ? (
                <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-destructive/30 bg-card px-4 py-3 text-sm">
                  <span className="text-muted-foreground">
                    Liste güncellenemedi, eski liste gösteriliyor.
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-full"
                    onClick={() => void homeQueryResult.refetch()}
                    disabled={homeQueryResult.isFetching}
                  >
                    {homeQueryResult.isFetching ? "Deneniyor…" : "Tekrar dene"}
                  </Button>
                </div>
              ) : null}
              <div className={gridClass}>
                {results.map((business) => (
                  <RestaurantCard
                    key={business.id}
                    restaurant={business}
                    compact={columns !== 1}
                    categoryColor={
                      categories.find((sector) => sector.slug === business.sector)?.color
                    }
                  />
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {!loadingFirst && results.length > 0 ? (
        <section className="mx-auto w-full max-w-6xl px-4 pb-16">
          <ClientOnly fallback={<MapSkeleton />}>
            <Suspense fallback={<MapSkeleton />}>
              <AllBusinessesMap businesses={results} />
            </Suspense>
          </ClientOnly>
        </section>
      ) : null}

      <BusinessApplyCta />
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
