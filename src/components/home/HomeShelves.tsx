import { useEffect, useState } from "react";
import useEmblaCarousel from "embla-carousel-react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, ChevronRight, Clock, Pause, Play } from "lucide-react";
import type { RestaurantSummary } from "@/components/restaurant/RestaurantCard";
import type { AppCategory } from "@/hooks/useTaxonomy";
import { CATEGORY_ICONS, FALLBACK_CATEGORY_ICON } from "@/lib/category-icons";
import { categoryChipText } from "@/lib/category-colors";
import { isWithinHours } from "@/lib/hours";
import { isOnsiteOnlyBusiness, type HomeShelf } from "@/lib/home-shelves";
import { displayRegionName } from "@/lib/application-region";
import { isGuideListing } from "@/lib/founder-business-list";
import { thumbnailUrl } from "@/lib/media-thumbs";
import { advanceCarousel } from "@/lib/carousel-cycle";
import { LazyMount } from "@/components/system/InView";
import { BusinessCover, BusinessMonogram } from "@/components/business/BusinessVisual";

/**
 * Ana sayfa vitrini: kategori yuvarlakları, öne çıkanlar şeridi ve kategori
 * rafları. Filtre ya da arama varken gösterilmez; o zaman eski ızgara açılır.
 */

function CategoryGlyph({ name, className }: { name: string; className: string }) {
  const Icon = CATEGORY_ICONS[name] ?? FALLBACK_CATEGORY_ICON;
  return <Icon className={className} />;
}

/** Kategori renginin koyu temada da okunan tonu; renk yoksa null. */
function tone(color: string | null | undefined, pageBackground: string) {
  return color ? categoryChipText(color, pageBackground) : null;
}

function Cover({
  business,
  className,
}: {
  business: RestaurantSummary;
  color: string | null;
  className: string;
}) {
  return (
    <BusinessCover name={business.name}
      src={business.cover_image_url ? thumbnailUrl(business.cover_image_url, "card") : null}
      className={className} />
  );
}

function OpenBadge({ business }: { business: RestaurantSummary }) {
  const open = isWithinHours(business);
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
        open ? "bg-success text-success-foreground" : "bg-foreground/75 text-background"
      }`}
    >
      {open ? "Açık" : "Kapalı"}
    </span>
  );
}

export function CategoryCircles({
  categories,
  pageBackground,
  onSelect,
}: {
  categories: AppCategory[];
  pageBackground: string;
  onSelect: (slug: string) => void;
}) {
  if (categories.length === 0) return null;
  return (
    <nav
      aria-label="Kategoriler"
      className="no-scrollbar flex scroll-px-4 gap-4 overflow-x-auto px-4 pb-1 pt-5"
    >
      {categories.map((category) => {
        const color = tone(category.color, pageBackground);
        return (
          <button
            key={category.slug}
            type="button"
            data-testid={`home-category-${category.slug}`}
            onClick={() => onSelect(category.slug)}
            className="flex w-16 shrink-0 flex-col items-center gap-1 text-center"
          >
            <span
              className={`flex size-14 items-center justify-center rounded-full border-2 ${
                color ? "" : "border-border bg-muted"
              }`}
              style={
                color
                  ? { backgroundColor: `${color}1f`, borderColor: `${color}66`, color }
                  : undefined
              }
            >
              <CategoryGlyph name={category.icon} className="size-6" />
            </span>
            <span className="line-clamp-2 text-[11px] font-medium leading-tight">
              {category.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}

function SectionTitle({
  title,
  color,
  action,
}: {
  title: string;
  color: string | null;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4">
      <h2 className="flex min-w-0 items-center gap-2 text-lg font-semibold">
        {/* Kategori renginde çizgi: rafın hangi kategoriye ait olduğu bir bakışta. */}
        <span
          aria-hidden
          className={`h-5 w-1 shrink-0 rounded-full ${color ? "" : "bg-primary"}`}
          style={color ? { backgroundColor: color } : undefined}
        />
        <span className="truncate">{title}</span>
      </h2>
      {action ? (
        <button
          type="button"
          onClick={action.onClick}
          className="flex shrink-0 items-center text-xs font-medium text-primary"
        >
          {action.label} <ChevronRight className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}

/** Öne çıkanlar kendiliğinden bu aralıkla kayar (reklamdan biraz yavaş, ikisi aynı anda dönmesin). */
const FEATURED_AUTOPLAY_MS = 5000;

/**
 * Öne çıkanlar: kurucunun panelden seçtiği işletmeler, büyük kartlarla.
 * Reklam gibi kendiliğinden kayar ve sona gelince başa döner; parmakla
 * tutulunca durur, bırakınca devam eder. "Hareketi azalt" açık telefonda kaymaz.
 */
export function FeaturedStrip({ businesses }: { businesses: RestaurantSummary[] }) {
  const count = businesses.length;
  const [emblaRef, emblaApi] = useEmblaCarousel({
    loop: count > 1,
    align: "center",
    containScroll: false,
    duration: 22,
    watchDrag: count > 1,
  });
  const [active, setActive] = useState(0);
  const [holding, setHolding] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (!emblaApi) return;
    const onSelect = () => setActive(emblaApi.selectedScrollSnap());
    emblaApi.on("select", onSelect);
    onSelect();
    return () => {
      emblaApi.off("select", onSelect);
    };
  }, [emblaApi]);

  useEffect(() => {
    emblaApi?.reInit();
  }, [count, emblaApi]);

  // Her kayışta sayaç baştan başlar: elle kaydırılan kart da tam süre görünür.
  useEffect(() => {
    if (paused || holding || count <= 1 || !emblaApi) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => advanceCarousel(emblaApi), FEATURED_AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [paused, holding, count, emblaApi, active]);

  if (count === 0) return null;
  return (
    <section className="pt-6" aria-label="Öne çıkanlar" aria-roledescription="carousel">
      <div className="flex items-center justify-between">
        <SectionTitle title="Öne çıkanlar" color={null} />
        {count > 1 ? (
          <button
            type="button"
            className="mr-4 flex size-8 items-center justify-center rounded-full border border-border bg-background text-foreground"
            aria-label={paused ? "Sponsorlu işletmeleri kaydırmayı başlat" : "Sponsorlu işletmeleri kaydırmayı durdur"}
            onClick={() => setPaused((value) => !value)}
          >
            {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
          </button>
        ) : null}
      </div>
      <div
        className="mt-3 overflow-hidden"
        ref={emblaRef}
        onPointerDown={() => setHolding(true)}
        onPointerUp={() => setHolding(false)}
        onPointerCancel={() => setHolding(false)}
        onPointerLeave={() => setHolding(false)}
      >
        <div className="flex touch-pan-y">
          {businesses.map((business) => (
            <div
              key={business.id}
              className="min-w-0 shrink-0 grow-0 basis-[59%] pl-3 sm:basis-[17.5rem]"
            >
              <Link
                key={business.id}
                to="/restoran/$slug"
                params={{ slug: business.slug }}
                data-testid="home-featured-card"
                className="relative block overflow-hidden rounded-2xl shadow-lifted"
              >
                <Cover business={business} color={null} className="aspect-[16/10] w-full" />
                <span className="absolute right-3 top-3">
                  <OpenBadge business={business} />
                </span>
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-1.5 bg-gradient-to-t from-black/85 to-transparent p-2.5 pt-9">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {business.logo_url ? (
                      <img
                        src={thumbnailUrl(business.logo_url, "logo")}
                        alt=""
                        loading="lazy"
                        width={40}
                        height={40}
                        className="size-7 shrink-0 rounded-full border-2 border-white/80 bg-white object-cover"
                      />
                    ) : <BusinessMonogram name={business.name} className="size-7 rounded-full text-[10px]" />}
                    <div className="min-w-0">
                      {/* Üye olmayan rehber kaydı ödeme yapmadı; "Sponsorlu" denmez. */}
                      {isGuideListing(business) ? null : (
                        <span className="rounded-full border border-border bg-background px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
                          Sponsorlu
                        </span>
                      )}
                      <p className="mt-1 line-clamp-2 text-sm font-semibold leading-tight text-white">
                        {business.name}
                      </p>
                      <p className="truncate text-xs text-white/80">{business.category}</p>
                      {/* Şerit bütün bölgelerde aynı; işletmenin nerede olduğu yazılır. */}
                      {business.district ? (
                        <p className="truncate text-[11px] text-white/80">
                          {[business.district, business.city]
                            .filter(Boolean)
                            .map((name) => displayRegionName(name as string))
                            .join(", ")}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  <span aria-label="İncele" className="shrink-0 rounded-full bg-white p-1.5 text-neutral-900">
                    <ChevronRight className="size-3.5" aria-hidden />
                  </span>
                </div>
              </Link>
            </div>
          ))}
        </div>
      </div>
      {count > 1 ? (
        <div className="mt-2 flex justify-center gap-1.5">
          {businesses.map((business, index) => (
            <button
              key={business.id}
              type="button"
              aria-label={`${index + 1}. öne çıkan işletme`}
              aria-current={index === active}
              onClick={() => {
                setPaused(true);
                emblaApi?.scrollTo(index);
              }}
              className={`h-1.5 rounded-full transition-all ${
                index === active ? "w-5 bg-primary" : "w-1.5 bg-border"
              }`}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}

function ShelfCard({ business, color }: { business: RestaurantSummary; color: string | null }) {
  return (
    <Link
      to="/restoran/$slug"
      params={{ slug: business.slug }}
      className="w-[42%] shrink-0 snap-start overflow-hidden rounded-xl border border-border/70 bg-card shadow-card sm:w-44"
    >
      <div className="relative">
        <Cover business={business} color={color} className="aspect-[5/2] w-full" />
        <span className="absolute right-2 top-2">
          <OpenBadge business={business} />
        </span>
        {business.logo_url ? (
          <img
            src={thumbnailUrl(business.logo_url, "logo")}
            alt=""
            loading="lazy"
            width={36}
            height={36}
            className="absolute -bottom-2.5 left-2 size-6 rounded-full border-2 border-card bg-card object-cover"
          />
        ) : <BusinessMonogram name={business.name} className="absolute -bottom-2.5 left-2 size-6 rounded-full border-2 border-card text-[9px]" />}
      </div>
      <div className="px-2 pb-2 pt-3.5">
        <p className="truncate text-sm font-semibold">{business.name}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1 text-[11px] leading-tight text-muted-foreground">
          <span className="truncate">{business.category}</span>
          {isOnsiteOnlyBusiness(business) ? (
            <span className="shrink-0">· Yerinde hizmet</span>
          ) : (
            <span className="flex shrink-0 items-center gap-1">
              · <Clock className="size-3" />
              {business.delivery_minutes} dk
            </span>
          )}
        </p>
      </div>
    </Link>
  );
}

/** Açılışta hemen çizilen raf sayısı. */
const EAGER_SHELVES = 2;
/** Çizilmemiş rafın tuttuğu yer; sayfa boyu kaymasın diye gerçek yüksekliğe yakın. */
const SHELF_HEIGHT = 188;

/** Kategori rafları; başlıkta kategori renginde çizgi, sonda "tümü" kartı. */
export function CategoryShelves({
  shelves,
  pageBackground,
  onOpenCategory,
}: {
  shelves: HomeShelf<AppCategory>[];
  pageBackground: string;
  onOpenCategory: (slug: string) => void;
}) {
  return (
    <>
      {shelves.map(({ category, items, total }, index) => {
        const color = tone(category.color, pageBackground);
        const openAll = () => onOpenCategory(category.slug);
        const shelf = (
          <section key={category.slug} className="pt-6" data-testid={`home-shelf-${category.slug}`}>
            <SectionTitle
              title={category.label}
              color={color}
              action={{ label: `Tümü (${total})`, onClick: openAll }}
            />
            <div className="no-scrollbar mt-3 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1">
              {items.map((business) => (
                <ShelfCard key={business.id} business={business} color={color} />
              ))}
              {total > items.length ? (
                <button
                  type="button"
                  onClick={openAll}
                  className="flex w-32 shrink-0 snap-start flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-card px-3 text-center text-sm font-medium text-primary"
                >
                  <span className="flex size-10 items-center justify-center rounded-full bg-primary/10">
                    <ArrowRight className="size-5" />
                  </span>
                  {total} işletmenin tümü
                </button>
              ) : null}
            </div>
          </section>
        );
        // İlk ekrandaki raflar hemen, gerisi (fotoğraflarıyla) yaklaşınca çizilir.
        return index < EAGER_SHELVES ? (
          shelf
        ) : (
          <LazyMount key={category.slug} height={SHELF_HEIGHT}>
            {shelf}
          </LazyMount>
        );
      })}
    </>
  );
}
