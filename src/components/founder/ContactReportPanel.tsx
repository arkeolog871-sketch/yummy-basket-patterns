import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircle, Phone, ShoppingBag } from "lucide-react";
import { formatDateTime, formatPrice } from "@/lib/format";
import { toPublicErrorMessage } from "@/lib/public-error";
import { CONTACT_REPORT_DAYS, type ContactReportDays } from "@/lib/contact-events";
import { getContactEventReport } from "@/lib/contact-events.functions";

const DAY_LABELS: Record<ContactReportDays, string> = {
  1: "Bugün",
  7: "7 gün",
  30: "30 gün",
  90: "90 gün",
};

function Stat({
  icon,
  label,
  value,
  hint,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border bg-card p-4">
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        {icon}
        {label}
      </div>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/**
 * Kurucu → Siparişler → Yönlendirmeler: platformdan işletmelere giden
 * WhatsApp siparişleri ve "Ara" / "WhatsApp'tan yaz" dokunuşları.
 */
export function ContactReportPanel() {
  const [days, setDays] = useState<ContactReportDays>(7);
  const fetchReport = useServerFn(getContactEventReport);
  const report = useQuery({
    queryKey: ["contact-event-report", days],
    queryFn: () => fetchReport({ data: { days } }),
    staleTime: 30_000,
  });

  return (
    <div className="space-y-5" data-testid="contact-report">
      <div className="rounded-2xl border bg-card p-5">
        <h2 className="text-xl">Yönlendirmeler</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Platformdan işletmelere giden WhatsApp siparişleri ve arama / WhatsApp dokunuşları.
          Sayılan, müşterinin düğmeye basmasıdır: WhatsApp'ta <b>Gönder</b>'e basıp basmadığı veya
          aramanın açılıp açılmadığı platformdan görülemez. Aynı cihazdan aynı işletmeye kısa sürede
          yapılan tekrar dokunuşlar bir kez sayılır.
        </p>
        <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Dönem">
          {CONTACT_REPORT_DAYS.map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={days === value}
              onClick={() => setDays(value)}
              className={`rounded-full border px-4 py-1.5 text-sm ${
                days === value
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background"
              }`}
            >
              {DAY_LABELS[value]}
            </button>
          ))}
        </div>
      </div>

      {report.isLoading ? (
        <p className="text-sm text-muted-foreground">Yükleniyor…</p>
      ) : report.isError ? (
        <p className="text-sm text-destructive">{toPublicErrorMessage(report.error)}</p>
      ) : report.data && !report.data.ready ? (
        <p className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground">
          Kayıt tablosu henüz veritabanında kurulmadı (göç 0009). Kurulunca sayılar burada görünür.
        </p>
      ) : report.data?.ready ? (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <Stat
              icon={<ShoppingBag className="size-4" aria-hidden />}
              label="WhatsApp siparişi"
              value={String(report.data.report.totals.whatsappOrders)}
              hint={formatPrice(report.data.report.totals.ordersTotal)}
            />
            <Stat
              icon={<Phone className="size-4" aria-hidden />}
              label="Arama"
              value={String(report.data.report.totals.calls)}
            />
            <Stat
              icon={<MessageCircle className="size-4" aria-hidden />}
              label="WhatsApp'tan yazma"
              value={String(report.data.report.totals.whatsappChats)}
            />
          </div>
          {report.data.report.truncated ? (
            <p className="text-xs text-muted-foreground">
              Kayıt sayısı sınırına ulaşıldı; en eski kayıtlar bu döneme sayılmamış olabilir.
            </p>
          ) : null}

          <div className="rounded-2xl border bg-card p-5">
            <h3 className="text-lg">İşletmelere göre</h3>
            {report.data.report.businesses.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">Bu dönemde kayıt yok.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[480px] text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">İşletme</th>
                      <th className="py-2 pr-3 text-right font-medium">WhatsApp sipariş</th>
                      <th className="py-2 pr-3 text-right font-medium">Tutar</th>
                      <th className="py-2 pr-3 text-right font-medium">Arama</th>
                      <th className="py-2 text-right font-medium">WhatsApp yazma</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.data.report.businesses.map((row) => (
                      <tr key={row.restaurantId} className="border-t">
                        <td className="py-2 pr-3">{row.name}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{row.whatsappOrders}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">
                          {row.whatsappOrders ? formatPrice(row.ordersTotal) : "—"}
                        </td>
                        <td className="py-2 pr-3 text-right tabular-nums">{row.calls}</td>
                        <td className="py-2 text-right tabular-nums">{row.whatsappChats}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-2xl border bg-card p-5">
            <h3 className="text-lg">Son WhatsApp siparişleri</h3>
            {report.data.report.recentOrders.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">
                Bu dönemde WhatsApp siparişi yok.
              </p>
            ) : (
              <ul className="mt-3 divide-y">
                {report.data.report.recentOrders.map((order) => (
                  <li key={order.id} className="py-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-medium">{order.businessName}</span>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(order.createdAt)}
                      </span>
                    </div>
                    {order.items.length ? (
                      <p className="mt-1 text-sm text-muted-foreground">
                        {order.items.map((item) => `${item.quantity} × ${item.name}`).join(", ")}
                      </p>
                    ) : null}
                    <p className="mt-1 text-sm">
                      <span className="tabular-nums">{formatPrice(order.itemsTotal)}</span>
                      <span className="text-muted-foreground"> · {order.itemCount} ürün</span>
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
