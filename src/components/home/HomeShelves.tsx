import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, ChevronRight, Clock, Store } from "lucide-react";
import type { RestaurantSummary } from "@/components/restaurant/RestaurantCard";
import type { AppCategory } from "@/hooks/useTaxonomy";
import { CATEGORY_ICONS, FALLBACK_CATEGORY_ICON } from "@/lib/category-icons";
import { categoryChipText } from "@/lib/category-colors";
import { isWithinHours } from "@/lib/hours";
import { isOnsiteOnlyBusiness, type HomeShelf } from "@/lib/home-shelves";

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
  color,
  className,
}: {
  business: RestaurantSummary;
  color: string | null;
  className: string;
}) {
  if (business.cover_image_url) {
    return (
      <img
        src={business.cover_image_url}
        alt=""
        loading="lazy"
        width={640}
        height={360}
        className={`${className} object-cover`}
      />
    );
  }
  return (
    <div
      className={`${className} flex items-center justify-center ${color ? "" : "bg-warm text-warm-foreground"}`}
      style={color ? { backgroundColor: `${color}26`, color } : undefined}
    >
      <Store className="size-7 opacity-70" />
    </div>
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

/** Öne çıkanlar: kurucunun panelden seçtiği işletmeler, büyük kartlarla. */
export function FeaturedStrip({ businesses }: { businesses: RestaurantSummary[] }) {
  const [active, setActive] = useState(0);
  if (businesses.length === 0) return null;
  return (
    <section className="pt-6" aria-label="Öne çıkanlar">
      <SectionTitle title="Öne çıkanlar" color={null} />
      <div
        className="no-scrollbar mt-3 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4"
        onScroll={(event) => {
          const el = event.currentTarget;
          const card = el.firstElementChild as HTMLElement | null;
          if (!card) return;
          const step = card.offsetWidth + 12;
          setActive(Math.min(businesses.length - 1, Math.round(el.scrollLeft / step)));
        }}
      >
        {businesses.map((business) => (
          <Link
            key={business.id}
            to="/restoran/$slug"
            params={{ slug: business.slug }}
            data-testid="home-featured-card"
            className="relative w-[88%] shrink-0 snap-center overflow-hidden rounded-3xl shadow-lifted sm:w-[26rem]"
          >
            <Cover business={business} color={null} className="aspect-[16/10] w-full" />
            <span className="absolute right-3 top-3">
              <OpenBadge business={business} />
            </span>
            <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/85 to-transparent p-4 pt-14">
              <div className="flex min-w-0 items-center gap-2.5">
                {business.logo_url ? (
                  <img
                    src={business.logo_url}
                    alt=""
                    loading="lazy"
                    width={40}
                    height={40}
                    className="size-10 shrink-0 rounded-full border-2 border-white/80 bg-white object-cover"
                  />
                ) : null}
                <div className="min-w-0">
                  <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                    Öne çıkan
                  </span>
                  <p className="mt-1 truncate text-lg font-semibold text-white">{business.name}</p>
                  <p className="truncate text-xs text-white/80">{business.category}</p>
                </div>
              </div>
              <span className="shrink-0 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-neutral-900">
                İncele
              </span>
            </div>
          </Link>
        ))}
      </div>
      {businesses.length > 1 ? (
        <div className="mt-2 flex justify-center gap-1.5" aria-hidden>
          {businesses.map((business, index) => (
            <span
              key={business.id}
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
      className="w-[62%] shrink-0 snap-start overflow-hidden rounded-2xl border border-border/70 bg-card shadow-card sm:w-64"
    >
      <div className="relative">
        <Cover business={business} color={color} className="aspect-video w-full" />
        <span className="absolute right-2 top-2">
          <OpenBadge business={business} />
        </span>
        {business.logo_url ? (
          <img
            src={business.logo_url}
            alt=""
            loading="lazy"
            width={36}
            height={36}
            className="absolute -bottom-4 left-3 size-9 rounded-full border-2 border-card bg-card object-cover"
          />
        ) : null}
      </div>
      <div className={`px-3 pb-3 ${business.logo_url ? "pt-5" : "pt-2.5"}`}>
        <p className="truncate text-sm font-semibold">{business.name}</p>
        <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground">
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
      {shelves.map(({ category, items, total }) => {
        const color = tone(category.color, pageBackground);
        const openAll = () => onOpenCategory(category.slug);
        return (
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
      })}
    </>
  );
}
