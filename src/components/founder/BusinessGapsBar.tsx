import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight, PackageOpen, PhoneOff } from "lucide-react";
import { getFounderOverview } from "@/lib/founder.functions";
import {
  OverviewDetailDialog,
  type OverviewMetric,
} from "@/components/founder/OverviewDetailDialog";

/**
 * İşletmeler listesinin üstünde işletmelerin eksikleri: vitrini boş olanlar
 * ve cep numarası olmayanlar. Sahibin isteğiyle (10 Aralık 2026) Bugün →
 * Bekleyen işler'den buraya taşındı. Veri Bugün ekranıyla aynı önbellekten
 * ("founder-overview") gelir; dokununca liste açılır.
 */
export function BusinessGapsBar() {
  const fetchOverview = useServerFn(getFounderOverview);
  const { data } = useQuery({
    queryKey: ["founder-overview"],
    queryFn: () => fetchOverview(),
    refetchInterval: 60000,
  });
  const [detail, setDetail] = useState<OverviewMetric | null>(null);
  if (!data) return null;

  const gaps = [
    {
      metric: "emptyCatalog" as const,
      icon: <PackageOpen className="size-4" />,
      title: "Vitrini boş",
      count: data.businesses.emptyCatalog.length,
      hint: "Ürünü yok; müşteri boş sayfa görüyor",
    },
    {
      metric: "withoutWhatsApp" as const,
      icon: <PhoneOff className="size-4" />,
      title: "Cep numarası yok",
      count: data.businesses.withoutWhatsApp.length,
      hint: "Siparişi telefonla alıyor; cep numarası eklenirse WhatsApp siparişi açılır",
    },
  ].filter((gap) => gap.count > 0);
  if (gaps.length === 0) return null;

  return (
    <section data-testid="business-gaps">
      <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        İşletme eksikleri
      </h2>
      <ul className="mt-2 overflow-hidden rounded-2xl border border-border bg-card">
        {gaps.map((gap) => (
          <li key={gap.metric} className="border-b border-border last:border-0">
            <button
              type="button"
              onClick={() => setDetail(gap.metric)}
              className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40"
            >
              <span className="text-muted-foreground">{gap.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">
                  {gap.title}: <span className="tabular-nums">{gap.count}</span> işletme
                </span>
                <span className="block text-xs text-muted-foreground">{gap.hint}</span>
              </span>
              <ChevronRight className="size-4 text-muted-foreground" />
            </button>
          </li>
        ))}
      </ul>
      <OverviewDetailDialog metric={detail} onClose={() => setDetail(null)} />
    </section>
  );
}
