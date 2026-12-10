import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircle, Phone, ShoppingBag, UserRound, Users } from "lucide-react";
import { formatDateTime, formatPrice } from "@/lib/format";
import { toPublicErrorMessage } from "@/lib/public-error";
import {
  CONTACT_EVENT_KIND_LABELS,
  CONTACT_EVENT_SOURCE_LABELS,
  CONTACT_COUNT_START,
  CONTACT_REPORT_DAYS,
  contactCustomerLabel,
  type ContactActivityEntry,
  type ContactEventKind,
  type ContactEventSource,
  type ContactReport,
  type ContactReportDays,
} from "@/lib/contact-events";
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
  hint?: string | undefined;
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
        <p className="mt-2 text-xs text-muted-foreground" data-testid="contact-count-start">
          Sayım {formatDateTime(CONTACT_COUNT_START)} itibarıyla sıfırdan başladı; önceki kayıtlar
          (denemeler dahil) sayılmıyor.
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
        <ReportBody report={report.data.report} />
      ) : null}
    </div>
  );
}

const KIND_ICONS: Record<ContactEventKind, ReactNode> = {
  whatsapp_order: <ShoppingBag className="size-4" aria-hidden />,
  call: <Phone className="size-4" aria-hidden />,
  whatsapp_chat: <MessageCircle className="size-4" aria-hidden />,
};

type ActivityFilter = "all" | ContactEventKind;

function personLine(person: { phone: string | null; email: string | null } | null) {
  if (!person) return null;
  const parts = [person.phone, person.email].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

function ActivityItem({ entry }: { entry: ContactActivityEntry }) {
  const contact = personLine(entry.customer);
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="flex items-center gap-1.5 font-medium">
          {KIND_ICONS[entry.kind]}
          {CONTACT_EVENT_KIND_LABELS[entry.kind]} · {entry.businessName}
        </span>
        <span className="text-xs text-muted-foreground">{formatDateTime(entry.createdAt)}</span>
      </div>
      <p className="mt-1 text-sm">
        <UserRound className="mr-1 inline size-3.5 align-[-2px]" aria-hidden />
        {contactCustomerLabel(entry.customer)}
        {contact ? <span className="text-muted-foreground"> · {contact}</span> : null}
      </p>
      {entry.kind === "whatsapp_order" ? (
        <>
          {entry.items.length ? (
            <p className="mt-1 text-sm text-muted-foreground">
              {entry.items.map((item) => `${item.quantity} × ${item.name}`).join(", ")}
            </p>
          ) : null}
          <p className="mt-1 text-sm">
            <span className="tabular-nums">{formatPrice(entry.itemsTotal)}</span>
            <span className="text-muted-foreground"> · {entry.itemCount} ürün</span>
          </p>
        </>
      ) : null}
      <p className="mt-0.5 text-xs text-muted-foreground">
        {CONTACT_EVENT_SOURCE_LABELS[entry.source as ContactEventSource] ?? entry.source}
      </p>
    </li>
  );
}

function ReportBody({ report }: { report: ContactReport }) {
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const activity =
    filter === "all" ? report.activity : report.activity.filter((entry) => entry.kind === filter);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat
          icon={<ShoppingBag className="size-4" aria-hidden />}
          label="WhatsApp siparişi"
          value={String(report.totals.whatsappOrders)}
          hint={`${report.totals.whatsappOrderPeople} kişi · ${formatPrice(report.totals.ordersTotal)}`}
        />
        <Stat
          icon={<Phone className="size-4" aria-hidden />}
          label="Arama"
          value={String(report.totals.calls)}
          hint={`${report.totals.callPeople} farklı kişi`}
        />
        <Stat
          icon={<MessageCircle className="size-4" aria-hidden />}
          label="WhatsApp'tan yazma"
          value={String(report.totals.whatsappChats)}
          hint={`${report.totals.whatsappChatPeople} farklı kişi`}
        />
        <Stat
          icon={<Users className="size-4" aria-hidden />}
          label="Farklı müşteri"
          value={String(report.totals.customers)}
          hint={report.totals.anonymous ? `${report.totals.anonymous} kayıt hesapsız` : undefined}
        />
      </div>
      {report.truncated ? (
        <p className="text-xs text-muted-foreground">
          Kayıt sayısı sınırına ulaşıldı; en eski kayıtlar bu döneme sayılmamış olabilir.
        </p>
      ) : null}

      <div className="rounded-2xl border bg-card p-5">
        <h3 className="text-lg">İşletmelere göre</h3>
        {report.businesses.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Bu dönemde kayıt yok.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">İşletme</th>
                  <th className="py-2 pr-3 text-right font-medium">WhatsApp sipariş</th>
                  <th className="py-2 pr-3 text-right font-medium">Tutar</th>
                  <th className="py-2 pr-3 text-right font-medium">Arama</th>
                  <th className="py-2 pr-3 text-right font-medium">WhatsApp yazma</th>
                  <th className="py-2 text-right font-medium">Farklı müşteri</th>
                </tr>
              </thead>
              <tbody>
                {report.businesses.map((row) => (
                  <tr key={row.restaurantId} className="border-t">
                    <td className="py-2 pr-3">{row.name}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.whatsappOrders}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {row.whatsappOrders ? formatPrice(row.ordersTotal) : "—"}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.calls}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.whatsappChats}</td>
                    <td className="py-2 text-right tabular-nums">{row.customers}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-2xl border bg-card p-5">
        <h3 className="text-lg">Müşterilere göre</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Kimin kaç kez sipariş verdiği, aradığı veya yazdığı; kaç farklı işletmeyle temas ettiği.
        </p>
        {report.customers.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Bu dönemde hesabı bilinen kayıt yok.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Müşteri</th>
                  <th className="py-2 pr-3 text-right font-medium">WhatsApp sipariş</th>
                  <th className="py-2 pr-3 text-right font-medium">Tutar</th>
                  <th className="py-2 pr-3 text-right font-medium">Arama</th>
                  <th className="py-2 pr-3 text-right font-medium">WhatsApp yazma</th>
                  <th className="py-2 pr-3 text-right font-medium">İşletme</th>
                  <th className="py-2 text-right font-medium">Son</th>
                </tr>
              </thead>
              <tbody>
                {report.customers.map((row) => (
                  <tr key={row.userId} className="border-t align-top">
                    <td className="py-2 pr-3">
                      <span className="block">{contactCustomerLabel(row)}</span>
                      {personLine(row) ? (
                        <span className="block text-xs text-muted-foreground">
                          {personLine(row)}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.whatsappOrders}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {row.whatsappOrders ? formatPrice(row.ordersTotal) : "—"}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.calls}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.whatsappChats}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.businesses}</td>
                    <td className="py-2 text-right text-xs text-muted-foreground">
                      {formatDateTime(row.lastAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-2xl border bg-card p-5">
        <h3 className="text-lg">Son hareketler</h3>
        <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Tür">
          {(["all", "whatsapp_order", "call", "whatsapp_chat"] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={filter === value}
              onClick={() => setFilter(value)}
              className={`rounded-full border px-3 py-1 text-xs ${
                filter === value
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background"
              }`}
            >
              {value === "all" ? "Hepsi" : CONTACT_EVENT_KIND_LABELS[value]}
            </button>
          ))}
        </div>
        {activity.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Bu dönemde kayıt yok.</p>
        ) : (
          <ul className="mt-2 divide-y">
            {activity.map((entry) => (
              <ActivityItem key={entry.id} entry={entry} />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
