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

function SummaryItem({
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
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {icon}
        <span className="min-w-0">{label}</span>
      </dt>
      <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
      {hint ? <dd className="mt-0.5 text-xs text-muted-foreground">{hint}</dd> : null}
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

function MobileLabel({ children }: { children: ReactNode }) {
  return <span className="mb-1 block text-[11px] text-muted-foreground md:hidden">{children}</span>;
}

function ActivityRow({ entry }: { entry: ContactActivityEntry }) {
  const contact = personLine(entry.customer);
  return (
    <tr className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-4 border-b border-border py-4 last:border-b-0 md:table-row">
      <td className="col-span-2 min-w-0 px-4 align-top md:table-cell md:py-4">
        <MobileLabel>Müşteri</MobileLabel>
        <p className="flex min-w-0 items-start gap-1.5 text-sm font-medium">
          <UserRound className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {contactCustomerLabel(entry.customer)}
          </span>
        </p>
        {contact ? (
          <p className="mt-0.5 pl-5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {contact}
          </p>
        ) : null}
      </td>
      <td className="col-span-2 min-w-0 px-4 align-top md:table-cell md:py-4">
        <MobileLabel>İşletme</MobileLabel>
        <p className="text-sm font-medium [overflow-wrap:anywhere]">{entry.businessName}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {CONTACT_EVENT_SOURCE_LABELS[entry.source as ContactEventSource] ?? entry.source}
        </p>
      </td>
      <td className="min-w-0 px-4 align-top md:table-cell md:py-4">
        <MobileLabel>İşlem</MobileLabel>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground">
          {KIND_ICONS[entry.kind]}
          {CONTACT_EVENT_KIND_LABELS[entry.kind]}
        </span>
        {entry.kind === "whatsapp_order" ? (
          <div className="mt-2 text-xs">
            {entry.items.length ? (
              <p className="text-muted-foreground [overflow-wrap:anywhere]">
                {entry.items.map((item) => `${item.quantity} × ${item.name}`).join(", ")}
              </p>
            ) : null}
            <p className="mt-1 font-medium tabular-nums">
              {formatPrice(entry.itemsTotal)}
              <span className="font-normal text-muted-foreground"> · {entry.itemCount} ürün</span>
            </p>
          </div>
        ) : null}
      </td>
      <td className="px-4 text-right align-top md:table-cell md:py-4 md:text-left">
        <MobileLabel>Tarih</MobileLabel>
        <time className="text-xs text-muted-foreground" dateTime={entry.createdAt}>
          {formatDateTime(entry.createdAt)}
        </time>
      </td>
    </tr>
  );
}

function ReportBody({ report }: { report: ContactReport }) {
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const activity =
    filter === "all" ? report.activity : report.activity.filter((entry) => entry.kind === filter);

  return (
    <>
      {report.truncated ? (
        <p className="text-xs text-muted-foreground">
          Kayıt sayısı sınırına ulaşıldı; en eski kayıtlar bu döneme sayılmamış olabilir.
        </p>
      ) : null}

      <section
        className="rounded-2xl border border-border bg-card"
        aria-labelledby="activity-title"
      >
        <div className="grid gap-4 border-b border-border p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end sm:p-5">
          <div className="min-w-0">
            <h3 id="activity-title" className="text-lg">
              Yönlendirme hareketleri
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Her satır bir müşteri dokunuşunu gösterir; en yeni hareket en üsttedir.
            </p>
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="contact-activity-filter" className="text-xs text-muted-foreground">
              İşlem türü
            </label>
            <select
              id="contact-activity-filter"
              value={filter}
              onChange={(event) => setFilter(event.target.value as ActivityFilter)}
              className="h-9 rounded-md border border-border bg-background px-3 text-sm"
            >
              <option value="all">Tüm işlemler</option>
              <option value="whatsapp_order">WhatsApp siparişi</option>
              <option value="call">Arama</option>
              <option value="whatsapp_chat">WhatsApp'tan yazma</option>
            </select>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-5 border-b border-border p-4 md:grid-cols-4 md:p-5">
          <SummaryItem
            icon={<ShoppingBag className="size-4 shrink-0" aria-hidden />}
            label="WhatsApp siparişi"
            value={String(report.totals.whatsappOrders)}
            hint={`${report.totals.whatsappOrderPeople} kişi · ${formatPrice(report.totals.ordersTotal)}`}
          />
          <SummaryItem
            icon={<Phone className="size-4 shrink-0" aria-hidden />}
            label="Arama"
            value={String(report.totals.calls)}
            hint={`${report.totals.callPeople} farklı kişi`}
          />
          <SummaryItem
            icon={<MessageCircle className="size-4 shrink-0" aria-hidden />}
            label="WhatsApp'tan yazma"
            value={String(report.totals.whatsappChats)}
            hint={`${report.totals.whatsappChatPeople} farklı kişi`}
          />
          <SummaryItem
            icon={<Users className="size-4 shrink-0" aria-hidden />}
            label="Farklı müşteri"
            value={String(report.totals.customers)}
            hint={report.totals.anonymous ? `${report.totals.anonymous} kayıt hesapsız` : undefined}
          />
        </dl>

        <table className="w-full border-collapse md:table-fixed" data-testid="contact-report-table">
          <thead className="hidden md:table-header-group">
            <tr className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
              <th className="w-[30%] px-4 py-3 font-medium" scope="col">
                Müşteri
              </th>
              <th className="w-[24%] px-4 py-3 font-medium" scope="col">
                İşletme
              </th>
              <th className="w-[28%] px-4 py-3 font-medium" scope="col">
                İşlem
              </th>
              <th className="w-[18%] px-4 py-3 font-medium" scope="col">
                Tarih
              </th>
            </tr>
          </thead>
          <tbody className="md:divide-y md:divide-border">
            {activity.length === 0 ? (
              <tr className="block md:table-row">
                <td
                  colSpan={4}
                  className="block py-8 text-center text-sm text-muted-foreground md:table-cell"
                >
                  Bu dönemde kayıt yok.
                </td>
              </tr>
            ) : (
              activity.map((entry) => <ActivityRow key={entry.id} entry={entry} />)
            )}
          </tbody>
        </table>
      </section>
    </>
  );
}
