import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  MessageCircleOff,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  FileText,
  MessageCircle,
  PackageOpen,
  Phone,
  Plus,
  Star,
  UserMinus,
} from "lucide-react";
import { getFounderOverview } from "@/lib/founder.functions";
import { getContactPressCounts } from "@/lib/contact-events.functions";
import type { ContactPressCount, ContactPressPeriod } from "@/lib/contact-events";
import type { FounderSectionId } from "@/lib/founder-nav";
import { FeaturedBusinessesDialog } from "@/components/founder/FeaturedBusinessesDialog";
import {
  OverviewDetailDialog,
  type OverviewMetric,
} from "@/components/founder/OverviewDetailDialog";

type Open = (next: { section: FounderSectionId; tab?: string | null }) => void;

type Task = {
  key: string;
  icon: ReactNode;
  title: string;
  count: number;
  hint: string;
  action: () => void;
};

function TaskRow({ task }: { task: Task }) {
  return (
    <li className="border-b border-border/60 last:border-0">
      <button
        type="button"
        data-testid={`today-task-${task.key}`}
        onClick={task.action}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-muted/60"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-primary">
          {task.icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">
            {task.count} {task.title}
          </span>
          <span className="block text-xs text-muted-foreground">{task.hint}</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </button>
    </li>
  );
}

/** Hızlı işlem düğmesi: simge üstte, ad altta (üçü bir satıra sığsın). */
function QuickAction({
  testId,
  icon,
  label,
  onClick,
}: {
  testId: string;
  icon: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-card px-2 py-3 text-xs font-medium transition hover:bg-muted/60"
    >
      <span className="text-primary">{icon}</span>
      {label}
    </button>
  );
}

function Figure({ label, value }: { label: string; value: number }) {
  return (
    <div className="px-2 text-center">
      <p className="text-2xl font-semibold">{value}</p>
      <p className="text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}

function PressFigure({ label, count }: { label: string; count: ContactPressCount }) {
  return (
    <div className="px-2 text-center">
      <p className="text-2xl font-semibold tabular-nums">{count.people}</p>
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="text-[11px] text-muted-foreground tabular-nums">{count.presses} basış</p>
    </div>
  );
}

function PressRow({ title, period }: { title: string; period: ContactPressPeriod }) {
  return (
    <div>
      <p className="px-4 pt-3 text-xs font-medium text-muted-foreground">{title}</p>
      <div className="grid grid-cols-3 divide-x divide-border py-2">
        <PressFigure label="kişi aradı" count={period.calls} />
        <PressFigure label="kişi WhatsApp'tan yazdı" count={period.whatsappChats} />
        <PressFigure label="kişi WhatsApp siparişi" count={period.whatsappOrders} />
      </div>
    </div>
  );
}

/**
 * Arama ve WhatsApp düğmelerine basanlar (bugün ve son 7 gün). Ayrıntı:
 * Siparişler → Yönlendirmeler.
 */
function ContactPressesCard({ onOpen }: { onOpen: Open }) {
  const fetchCounts = useServerFn(getContactPressCounts);
  const counts = useQuery({
    queryKey: ["contact-press-counts"],
    queryFn: () => fetchCounts(),
    refetchInterval: 60000,
  });
  return (
    <section data-testid="today-contact-presses">
      <h2 className="flex items-center gap-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <Phone className="size-3.5" /> Arama ve WhatsApp düğmeleri
      </h2>
      <button
        type="button"
        onClick={() => onOpen({ section: "siparisler", tab: "yonlendirmeler" })}
        className="mt-2 block w-full divide-y divide-border rounded-2xl border border-border bg-card text-left transition-colors hover:bg-muted/40"
      >
        {counts.isLoading ? (
          <p className="px-4 py-4 text-sm text-muted-foreground">Yükleniyor…</p>
        ) : !counts.data ? (
          <p className="px-4 py-4 text-sm text-muted-foreground">Sayılar alınamadı.</p>
        ) : (
          <>
            <PressRow title="Bugün" period={counts.data.today} />
            <PressRow title="Son 7 gün" period={counts.data.week} />
            <p className="flex items-center justify-between px-4 py-2.5 text-xs text-muted-foreground">
              Kim, hangi işletme: Yönlendirmeler <ChevronRight className="size-4" />
            </p>
          </>
        )}
      </button>
    </section>
  );
}

/**
 * "Bugün": panelin açılış ekranı. Sahibin yapması gereken işler tek listede,
 * her satır tek dokunuşla ilgili yere gider. Sıfır olan iş gösterilmez;
 * hepsi sıfırsa "bekleyen iş yok" yazar. Veri "Genel durum" özetiyle aynı
 * sorgudan gelir (aynı önbellek), ek istek yapılmaz.
 */
export function TodayPanel({ onOpen }: { onOpen: Open }) {
  const fetchOverview = useServerFn(getFounderOverview);
  const { data, isLoading } = useQuery({
    queryKey: ["founder-overview"],
    queryFn: () => fetchOverview(),
    refetchInterval: 60000,
  });
  const [detail, setDetail] = useState<OverviewMetric | null>(null);
  const [featuredOpen, setFeaturedOpen] = useState(false);
  const navigate = useNavigate();

  if (isLoading) {
    return <p className="mt-6 text-sm text-muted-foreground">Bugünün özeti yükleniyor…</p>;
  }
  // Arka plandaki yenileme başarısız olsa da eldeki son veri gösterilmeye devam eder.
  if (!data) {
    return (
      <p className="mt-6 text-sm text-muted-foreground">
        Özet yüklenemedi. Alttaki menüden bölümlere geçebilirsiniz.
      </p>
    );
  }

  const { queue, businesses, orders, today } = data;
  const tasks: Task[] = [
    {
      key: "basvurular",
      icon: <FileText className="size-4" />,
      title: "işletme başvurusu bekliyor",
      count: queue.applications,
      hint: "Onaylayın veya reddedin",
      action: () => onOpen({ section: "isletmeler", tab: "basvurular" }),
    },
    {
      key: "silme",
      icon: <UserMinus className="size-4" />,
      title: "hesap silme talebi",
      count: queue.deletions,
      hint: "Yasal süre içinde sonuçlandırılmalı",
      action: () => onOpen({ section: "kullanicilar", tab: "silme-talepleri" }),
    },
    {
      key: "siparis",
      icon: <ClipboardList className="size-4" />,
      title: "açık sipariş",
      count: orders.open,
      hint: "Henüz teslim edilmedi veya iptal olmadı",
      action: () => onOpen({ section: "siparisler" }),
    },
    {
      key: "hatalar",
      icon: <AlertTriangle className="size-4" />,
      title: "açık sistem hatası",
      count: queue.errors,
      hint: "İnceleyin, çözüldüyse kapatın",
      action: () => void navigate({ to: "/sistem-hatalari" }),
    },
    {
      key: "bildirimsiz",
      icon: <MessageCircleOff className="size-4" />,
      title: "işletmenin cep numarası yok",
      count: businesses.withoutWhatsApp.length,
      hint: "Siparişi WhatsApp'a gidemez, uygulamadan alınır; cep numarası ekleyin",
      action: () => setDetail("withoutWhatsApp"),
    },
    {
      key: "vitrin",
      icon: <PackageOpen className="size-4" />,
      title: "işletmenin vitrini boş",
      count: businesses.emptyCatalog.length,
      hint: "Müşteri bu işletmelerde boş sayfa görüyor",
      action: () => setDetail("emptyCatalog"),
    },
  ].filter((task) => task.count > 0);

  return (
    <div className="mt-6 space-y-6">
      <section>
        <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Bekleyen işler
        </h2>
        {tasks.length === 0 ? (
          <p className="mt-2 flex items-center gap-2 rounded-2xl border border-border bg-card px-4 py-4 text-sm">
            <CheckCircle2 className="size-4 text-success" /> Bekleyen iş yok.
          </p>
        ) : (
          <ul className="mt-2 overflow-hidden rounded-2xl border border-border bg-card">
            {tasks.map((task) => (
              <TaskRow key={task.key} task={task} />
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Bugün
        </h2>
        <div className="mt-2 grid grid-cols-3 divide-x divide-border rounded-2xl border border-border bg-card py-3">
          <Figure label="yeni kullanıcı" value={today.users} />
          <Figure label="sipariş" value={today.orders} />
          <Figure label="açık sipariş" value={orders.open} />
        </div>
      </section>

      <ContactPressesCard onOpen={onOpen} />

      <section>
        <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Hızlı işlemler
        </h2>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {/* 0850 hattı pasif: kısayol, WhatsApp Business için numara rehberine gider. */}
          <QuickAction
            testId="today-quick-directory"
            icon={<MessageCircle className="size-5" />}
            label="Rehber"
            onClick={() => onOpen({ section: "kullanicilar", tab: "rehber" })}
          />
          <QuickAction
            testId="today-quick-business"
            icon={<Plus className="size-5" />}
            label="İşletme ekle"
            onClick={() =>
              void navigate({
                to: "/kurucu",
                search: { bolum: "isletmeler", sekme: "isletmeler", yeni: "1" },
              })
            }
          />
          <QuickAction
            testId="today-quick-featured"
            icon={<Star className="size-5" />}
            label="Öne çıkanlar"
            onClick={() => setFeaturedOpen(true)}
          />
        </div>
      </section>

      <OverviewDetailDialog metric={detail} onClose={() => setDetail(null)} />
      <FeaturedBusinessesDialog open={featuredOpen} onOpenChange={setFeaturedOpen} />
    </div>
  );
}
