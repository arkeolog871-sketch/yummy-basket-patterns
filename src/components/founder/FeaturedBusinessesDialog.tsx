import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Search, Star, Store } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { thumbnailUrl } from "@/lib/media-thumbs";

type Business = {
  id: string;
  name: string;
  category: string;
  slug: string;
  is_active: boolean;
  is_featured?: boolean | null;
  cover_image_url: string | null;
};

function matches(business: Business, needle: string) {
  if (!needle) return true;
  const value = needle.toLocaleLowerCase("tr");
  return (
    business.name.toLocaleLowerCase("tr").includes(value) ||
    business.category.toLocaleLowerCase("tr").includes(value) ||
    business.slug.toLocaleLowerCase("tr").includes(value)
  );
}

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
        <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <Store className="size-5" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{business.name}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {business.category}
          {business.is_active ? "" : " · gizli (ana sayfada görünmez)"}
          {business.cover_image_url ? "" : " · kapak görseli yok"}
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
 * şeridini tek yerden yönetir. Öne çıkanlar üstte; arama ile başka işletme
 * bulunup tek dokunuşla eklenir. İşletme listesi panelin genel listesiyle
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
  const [term, setTerm] = useState("");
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
  const needle = term.trim();
  const others = businesses.filter(
    (business) => !business.is_featured && matches(business, needle),
  );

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

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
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
                <div className="relative mt-2">
                  <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={term}
                    onChange={(event) => setTerm(event.target.value)}
                    placeholder="İşletme adı veya kategori ara"
                    aria-label="İşletme ara"
                    className="pl-9"
                  />
                </div>
                {others.length === 0 ? (
                  <p className="mt-2 px-1 text-sm text-muted-foreground">Eşleşen işletme yok.</p>
                ) : (
                  <ul className="mt-2 overflow-hidden rounded-2xl border border-border bg-card">
                    {others.slice(0, 50).map((business) => (
                      <Row
                        key={business.id}
                        business={business}
                        pending={pendingId === business.id}
                        onToggle={(next) => mutation.mutate({ id: business.id, featured: next })}
                      />
                    ))}
                  </ul>
                )}
                {others.length > 50 ? (
                  <p className="mt-2 px-1 text-xs text-muted-foreground">
                    İlk 50 işletme gösteriliyor; aradığınızı bulmak için adını yazın.
                  </p>
                ) : null}
              </section>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
