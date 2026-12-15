import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getFounderOverview } from "@/lib/founder.functions";
import {
  OverviewDetailDialog,
  type OverviewMetric,
} from "@/components/founder/OverviewDetailDialog";

type OverviewData = Awaited<ReturnType<typeof getFounderOverview>>;

type Cell = {
  metric: OverviewMetric;
  label: string;
  value: number;
  hint?: string | undefined;
};

/** Gün ve kısa ay (ör. "1 Ara"), İstanbul saatine göre. */
function shortDay(iso: string): string {
  return new Date(iso).toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "short",
    timeZone: "Europe/Istanbul",
  });
}

/** "Bugün" kutusuyla aynı biçim: sayı üstte, ad altta; dokununca ayrıntı açılır. */
function OverviewCell({ cell, onOpen }: { cell: Cell; onOpen: () => void }) {
  return (
    <button
      type="button"
      data-testid={`overview-cell-${cell.metric}`}
      onClick={onOpen}
      aria-label={`${cell.label} ayrıntısını aç`}
      className="flex min-w-0 flex-col items-center justify-start px-1 py-0.5 text-center transition hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <p className="text-xl font-semibold tabular-nums">{cell.value}</p>
      <p className="text-[11px] leading-tight text-muted-foreground">{cell.label}</p>
      {cell.hint ? (
        <p className="mt-0.5 text-[10px] leading-tight text-muted-foreground/80">{cell.hint}</p>
      ) : null}
    </button>
  );
}

function overviewCells({
  users,
  businesses,
  orders,
}: Pick<OverviewData, "users" | "businesses" | "orders">): Cell[] {
  return [
    { metric: "users", label: "kullanıcı", value: users.total, hint: `7 günde +${users.recent}` },
    {
      metric: "whatsapp",
      label: "WhatsApp'tan sipariş alan işletme",
      value: businesses.whatsapp,
    },
    { metric: "businesses", label: "aktif işletme", value: businesses.active },
    {
      metric: "orders",
      label: "toplam sipariş",
      value: orders.total,
      hint: orders.lastAt ? `son: ${shortDay(orders.lastAt)}` : undefined,
    },
  ];
}

/**
 * "Genel durum": Bugün ekranında, Bekleyen işler'in altında doğrudan görünür
 * (eskiden bir başlığa dokununca açılan pencerenin içindeydi); az yer tutsun
 * diye "Bugün" kutusu gibi tek satırda dört sütun. Açık sipariş,
 * vitrini boş ve bildirim alamayan işletme burada yok: onlar yapılacak iş
 * olarak zaten Bekleyen işler'de. Sütuna dokununca ayrıntı listesi açılır.
 * Veri Bugün ekranıyla aynı sorgudan (aynı önbellek) gelir.
 */
export function OverviewPanel() {
  const [detail, setDetail] = useState<OverviewMetric | null>(null);
  const fetchOverview = useServerFn(getFounderOverview);
  const { data, isLoading } = useQuery({
    queryKey: ["founder-overview"],
    queryFn: () => fetchOverview(),
    refetchInterval: 60000,
  });

  // Yüklenirken Bugün ekranı zaten "yükleniyor" yazıyor; ikinci kez yazmıyoruz.
  if (isLoading) return null;

  return (
    <section className="mt-6">
      <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Genel durum
      </h2>
      {!data ? (
        <p className="mt-2 rounded-2xl border border-border bg-card px-4 py-4 text-sm text-muted-foreground">
          Özet yüklenemedi. Panelin geri kalanı çalışmaya devam ediyor.
        </p>
      ) : (
        <div className="mt-2 grid grid-cols-4 divide-x divide-border rounded-2xl border border-border bg-card py-2.5">
          {overviewCells(data).map((cell) => (
            <OverviewCell key={cell.metric} cell={cell} onOpen={() => setDetail(cell.metric)} />
          ))}
        </div>
      )}
      <OverviewDetailDialog metric={detail} onClose={() => setDetail(null)} />
    </section>
  );
}
