import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { listAdminData, setBusinessFeatured } from "@/lib/founder.functions";
import { toPublicErrorMessage } from "@/lib/public-error";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { thumbnailUrl } from "@/lib/media-thumbs";
import { BusinessMonogram } from "@/components/business/BusinessVisual";
import { BusinessListFilters } from "@/components/founder/BusinessListFilters";
import { LoadMore, useIncremental } from "@/components/system/InView";
import { useAppCategories } from "@/hooks/useTaxonomy";
import { displayRegionName } from "@/lib/application-region";
import {
  DEFAULT_BUSINESS_LIST,
  filterBusinesses,
  type ListedBusiness,
} from "@/lib/founder-business-list";

type Business = ListedBusiness & { cover_image_url: string | null };

function Row({
  business,
  pending,
  onToggle,
}: {
  business: Business;
  pending: boolean;
  onToggle: (featured: boolean) => void;
}) {
  return (
    <li className="flex items-center gap-3 border-b border-border/60 px-3 py-2.5 last:border-0">
      {business.cover_image_url ? (
        <img
          src={thumbnailUrl(business.cover_image_url, "card")}
          alt=""
          loading="lazy"
          width={44}
          height={44}
          className="size-11 shrink-0 rounded-lg object-cover"
        />
      ) : (
        <BusinessMonogram name={business.name} className="size-11 rounded-lg text-sm" />
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{business.name}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {[business.category, business.district && displayRegionName(business.district)]
            .filter(Boolean)
            .join(" · ")}
          {business.is_active ? "" : " · gizli (ana sayfada görünmez)"}
          {business.cover_image_url ? "" : " · standart kapak"}
        </span>
      </span>
      <Switch
        aria-label={`${business.name} öne çıksın`}
        checked={Boolean(business.is_featured)}
        disabled={pending}
        onCheckedChange={onToggle}
      />
    </li>
  );
}

/**
 * Bugün > Hızlı işlemler > Öne çıkanlar: ana sayfanın "Öne çıkanlar"
 * şeridini tek yerden yönetir. Öne çıkanlar üstte; altta kalan bütün
 * işletmeler durur (sayı sınırı yok, kaydırdıkça çizilir), il, ilçe ve
 * kategoriyle süzülüp tek dokunuşla eklenir. İşletme listesi panelin genel listesiyle
 * aynı önbellekten gelir (ek istek yok).
 */
export function FeaturedBusinessesDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const fetchAdminData = useServerFn(listAdminData);
  const toggle = useServerFn(setBusinessFeatured);
  const queryClient = useQueryClient();
  const [list, setList] = useState(DEFAULT_BUSINESS_LIST);
  const { categories } = useAppCategories();
  const sectorLabel = useCallback(
    (slug: string) => categories.find((item) => item.slug === slug)?.label ?? slug,
    [categories],
  );
  const data = useQuery({
    queryKey: ["admin-data"],
    queryFn: () => fetchAdminData(),
    enabled: open,
  });
  const businesses = useMemo(
    () => (data.data?.businesses ?? []) as Business[],
    [data.data?.businesses],
  );
  const featured = businesses.filter((business) => business.is_featured);
  const candidates = useMemo(
    () => businesses.filter((business) => !business.is_featured),
    [businesses],
  );
  const others = useMemo(() => filterBusinesses(candidates, list), [candidates, list]);
  const rows = useIncremental(others, 25, JSON.stringify(list));

  const mutation = useMutation({
    mutationFn: (vars: { id: string; featured: boolean }) => toggle({ data: vars }),
    onSuccess: (_result, vars) => {
      toast.success(vars.featured ? "Öne çıkanlara eklendi" : "Öne çıkanlardan çıkarıldı");
      void queryClient.invalidateQueries({ queryKey: ["admin-data"] });
      void queryClient.invalidateQueries({ queryKey: ["home-businesses"] });
      void queryClient.invalidateQueries({ queryKey: ["restaurants"] });
    },
    onError: (error: Error) =>
      toast.error(toPublicErrorMessage(error, "Öne çıkanlar güncellenemedi.")),
  });
  const pendingId = mutation.isPending ? mutation.variables?.id : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] max-w-lg flex-col gap-3 overflow-hidden">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Star className="size-4 text-primary" /> Öne çıkanlar
          </DialogTitle>
          <DialogDescription>
            Ana sayfanın üstündeki şeritte kendiliğinden kayarak gösterilir. 3–5 işletme ve kapak
            görseli olanlar en iyi sonucu verir.
          </DialogDescription>
        </DialogHeader>

        <div data-scroll-root className="min-h-0 flex-1 space-y-4 overflow-y-auto">
          {data.isLoading ? (
            <p className="text-sm text-muted-foreground">İşletmeler yükleniyor…</p>
          ) : data.isError ? (
            <p className="text-sm text-muted-foreground">İşletmeler yüklenemedi.</p>
          ) : (
            <>
              <section>
                <h3 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Şu an öne çıkan ({featured.length})
                </h3>
                {featured.length === 0 ? (
                  <p className="mt-2 rounded-2xl border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
                    Henüz öne çıkan işletme yok; şerit ana sayfada görünmüyor. Aşağıdan ekleyin.
                  </p>
                ) : (
                  <ul
                    className="mt-2 overflow-hidden rounded-2xl border border-border bg-card"
                    data-testid="featured-list"
                  >
                    {featured.map((business) => (
                      <Row
                        key={business.id}
                        business={business}
                        pending={pendingId === business.id}
                        onToggle={(next) => mutation.mutate({ id: business.id, featured: next })}
                      />
                    ))}
                  </ul>
                )}
              </section>

              <section>
                <h3 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  İşletme ekle
                </h3>
                <div className="mt-2">
                  <BusinessListFilters
                    businesses={candidates}
                    state={list}
                    onChange={setList}
                    resultCount={others.length}
                    sectorLabel={sectorLabel}
                    showUsageSorts={false}
                    pickerOnly
                  />
                </div>
                {others.length === 0 ? (
                  <p className="mt-2 px-1 text-sm text-muted-foreground">
                    Bu arama ve filtrelerle eşleşen işletme yok. Bir filtreyi kaldırmayı deneyin.
                  </p>
                ) : (
                  <ul className="mt-2 overflow-hidden rounded-2xl border border-border bg-card">
                    {rows.shown.map((business) => (
                      <Row
                        key={business.id}
                        business={business}
                        pending={pendingId === business.id}
                        onToggle={(next) => mutation.mutate({ id: business.id, featured: next })}
                      />
                    ))}
                  </ul>
                )}
                {rows.hasMore ? <LoadMore step={rows.shown.length} onMore={rows.showMore} /> : null}
              </section>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
