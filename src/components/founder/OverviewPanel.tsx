import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BellRing, ChevronRight, ReceiptText, Store, Users } from "lucide-react";
import { getFounderOverview } from "@/lib/founder.functions";
import { formatDateTime } from "@/lib/format";
import {
  OverviewDetailDialog,
  type OverviewMetric,
} from "@/components/founder/OverviewDetailDialog";

type OverviewData = Awaited<ReturnType<typeof getFounderOverview>>;

type Row = {
  metric: OverviewMetric;
  icon: ReactNode;
  label: string;
  value: number;
  hint: string;
};

/** "Bekleyen işler" satırlarıyla aynı biçim: simge, başlık + açıklama, sağda sayı. */
function OverviewRow({ row, onOpen }: { row: Row; onOpen: () => void }) {
  return (
    <li className="border-b border-border/60 last:border-0">
      <button
        type="button"
        data-testid={`overview-row-${row.metric}`}
        onClick={onOpen}
        aria-label={`${row.label} ayrıntısını aç`}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-muted/60"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
          {row.icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{row.label}</span>
          <span className="block text-xs text-muted-foreground">{row.hint}</span>
        </span>
        <span className="shrink-0 text-lg font-semibold tabular-nums">{row.value}</span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </button>
    </li>
  );
}

/** Genel durum satırları; örnek veriyle de çizilebilsin diye ayrı. */
function overviewRows({
  users,
  businesses,
  orders,
}: Pick<OverviewData, "users" | "businesses" | "orders">): Row[] {
  return [
    {
      metric: "users",
      icon: <Users className="size-4" />,
      label: "Kayıtlı kullanıcı",
      value: users.total,
      hint: `son 7 günde +${users.recent}`,
    },
    {
      metric: "devices",
      icon: <BellRing className="size-4" />,
      label: "Bildirim alan cihaz",
      value: users.devices,
      hint: `${users.total} kullanıcıdan`,
    },
    {
      metric: "businesses",
      icon: <Store className="size-4" />,
      label: "Aktif işletme",
      value: businesses.active,
      hint: "Müşteriye görünen işletmeler",
    },
    {
      metric: "orders",
      icon: <ReceiptText className="size-4" />,
      label: "Toplam sipariş",
      value: orders.total,
      hint: orders.lastAt ? `son: ${formatDateTime(orders.lastAt)}` : "henüz sipariş yok",
    },
  ];
}

/**
 * "Genel durum": Bugün ekranında, Bekleyen işler'in altında doğrudan görünür
 * (eskiden bir başlığa dokununca açılan pencerenin içindeydi). Açık sipariş,
 * vitrini boş ve bildirim alamayan işletme burada yok: onlar yapılacak iş
 * olarak zaten Bekleyen işler'de. Satıra dokununca ayrıntı listesi açılır.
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
        <ul className="mt-2 overflow-hidden rounded-2xl border border-border bg-card">
          {overviewRows(data).map((row) => (
            <OverviewRow key={row.metric} row={row} onOpen={() => setDetail(row.metric)} />
          ))}
        </ul>
      )}
      <OverviewDetailDialog metric={detail} onClose={() => setDetail(null)} />
    </section>
  );
}
