import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  FileText,
  MapPin,
  PackageOpen,
  PhoneOff,
  Plus,
  Store,
} from "lucide-react";
import { getRegionOverview } from "@/lib/founder.functions";
import { MANAGER_PERMISSIONS, type FounderSectionId } from "@/lib/founder-nav";
import { titleCaseTr } from "@/lib/title-case";

type Region = { city: string; district: string };
type Open = (next: { section: FounderSectionId; tab?: string | null }) => void;

const headingClass = "px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground";

/** Bölge yöneticisinin özeti; Bugün ekranı ve menü rozetleri aynı önbelleği kullanır. */
export function useRegionOverview(enabled = true) {
  const fetchOverview = useServerFn(getRegionOverview);
  return useQuery({
    queryKey: ["region-overview"],
    queryFn: () => fetchOverview(),
    enabled,
    refetchInterval: 60000,
  });
}

function regionLabel(region: Region): string {
  return `${titleCaseTr(region.district)}, ${titleCaseTr(region.city)}`;
}

function RegionChips({ regions }: { regions: Region[] }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {regions.map((region) => (
        <li
          key={`${region.city}/${region.district}`}
          className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-sm font-medium text-primary"
        >
          <MapPin className="size-3.5" /> {regionLabel(region)}
        </li>
      ))}
    </ul>
  );
}

function Row({
  testId,
  icon,
  title,
  hint,
  onClick,
}: {
  testId: string;
  icon: ReactNode;
  title: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <li className="border-b border-border/60 last:border-0">
      <button
        type="button"
        data-testid={testId}
        onClick={onClick}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-muted/60"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-primary">
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{title}</span>
          <span className="block text-xs text-muted-foreground">{hint}</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </button>
    </li>
  );
}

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
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      <p className="text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}

/** Eksiği olan işletmeler: dokununca adlar açılır, ada dokununca işletmenin sayfası. */
function GapGroup({
  icon,
  title,
  hint,
  businesses,
  onOpenBusiness,
}: {
  icon: ReactNode;
  title: string;
  hint: string;
  businesses: Array<{ id: string; name: string }>;
  onOpenBusiness: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li className="border-b border-border last:border-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40"
      >
        <span className="text-muted-foreground">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">
            {title}: <span className="tabular-nums">{businesses.length}</span> işletme
          </span>
          <span className="block text-xs text-muted-foreground">{hint}</span>
        </span>
        <ChevronDown
          className={`size-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open ? (
        <ul className="border-t border-border/60 bg-muted/30">
          {businesses.map((business) => (
            <li key={business.id}>
              <button
                type="button"
                onClick={() => onOpenBusiness(business.id)}
                className="flex w-full items-center gap-2 py-2.5 pl-11 pr-4 text-left text-sm transition hover:bg-muted/60"
              >
                <span className="min-w-0 flex-1 truncate">{business.name}</span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/**
 * Bölge yöneticisinin "Bugün" ekranı: kurucununkiyle aynı düzen, ama bütün
 * sayılar yalnız yetkili olduğu bölgeden (sunucu bölgeyi oturumdan okur).
 */
export function RegionTodayPanel({
  regions,
  onOpen,
  onOpenBusiness,
  onCreateBusiness,
}: {
  regions: Region[];
  onOpen: Open;
  onOpenBusiness: (id: string) => void;
  onCreateBusiness: () => void;
}) {
  const { data, isLoading } = useRegionOverview();

  const tasks = data
    ? [
        {
          key: "basvurular",
          icon: <FileText className="size-4" />,
          count: data.queue.applications,
          title: "işletme başvurusu bekliyor",
          hint: "Onaylayın veya reddedin",
          action: () => onOpen({ section: "isletmeler", tab: "basvurular" }),
        },
        {
          key: "siparis",
          icon: <ClipboardList className="size-4" />,
          count: data.orders.open,
          title: "açık sipariş",
          hint: "Henüz teslim edilmedi veya iptal olmadı",
          action: () => onOpen({ section: "siparisler" }),
        },
      ].filter((task) => task.count > 0)
    : [];

  const gaps = data
    ? [
        {
          key: "vitrin",
          icon: <PackageOpen className="size-4" />,
          title: "Vitrini boş",
          hint: "Ürünü yok; müşteri boş sayfa görüyor",
          businesses: data.businesses.emptyCatalog,
        },
        {
          key: "cep",
          icon: <PhoneOff className="size-4" />,
          title: "Cep numarası yok",
          hint: "Cep numarası eklenirse WhatsApp siparişi açılır",
          businesses: data.businesses.withoutMobile,
        },
      ].filter((gap) => gap.businesses.length > 0)
    : [];

  return (
    <div className="mt-6 space-y-6" data-testid="region-today">
      <section>
        <h2 className={headingClass}>Yetkili bölgeniz</h2>
        <div className="mt-2 rounded-2xl border border-border bg-card p-4">
          <RegionChips regions={regions} />
          <button
            type="button"
            onClick={() => onOpen({ section: "ayarlar", tab: "yetkilerim" })}
            className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary"
          >
            Yetkilerimi gör <ChevronRight className="size-4" />
          </button>
        </div>
      </section>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Bugünün özeti yükleniyor…</p>
      ) : !data ? (
        <p className="text-sm text-muted-foreground">
          Özet yüklenemedi. Menüden bölümlere geçebilirsiniz.
        </p>
      ) : (
        <>
          <section>
            <h2 className={headingClass}>Bekleyen işler</h2>
            {tasks.length === 0 ? (
              <p className="mt-2 flex items-center gap-2 rounded-2xl border border-border bg-card px-4 py-4 text-sm">
                <CheckCircle2 className="size-4 text-success" /> Bekleyen iş yok.
              </p>
            ) : (
              <ul className="mt-2 overflow-hidden rounded-2xl border border-border bg-card">
                {tasks.map((task) => (
                  <Row
                    key={task.key}
                    testId={`region-task-${task.key}`}
                    icon={task.icon}
                    title={`${task.count} ${task.title}`}
                    hint={task.hint}
                    onClick={task.action}
                  />
                ))}
              </ul>
            )}
          </section>

          <section>
            <h2 className={headingClass}>Bölgenizde bugün</h2>
            <div className="mt-2 grid grid-cols-3 divide-x divide-border rounded-2xl border border-border bg-card py-3">
              <Figure label="yayındaki işletme" value={data.businesses.active} />
              <Figure label="bugünkü sipariş" value={data.orders.today} />
              <Figure label="açık sipariş" value={data.orders.open} />
            </div>
          </section>
        </>
      )}

      <section>
        <h2 className={headingClass}>Hızlı işlemler</h2>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <QuickAction
            testId="region-quick-create"
            icon={<Plus className="size-5" />}
            label="İşletme ekle"
            onClick={onCreateBusiness}
          />
          <QuickAction
            testId="region-quick-list"
            icon={<Store className="size-5" />}
            label="İşletmeler"
            onClick={() => onOpen({ section: "isletmeler", tab: "isletmeler" })}
          />
          <QuickAction
            testId="region-quick-push"
            icon={<BellRing className="size-5" />}
            label="Bildirimler"
            onClick={() => onOpen({ section: "ayarlar", tab: "bildirimler" })}
          />
        </div>
      </section>

      {gaps.length > 0 ? (
        <section>
          <h2 className={headingClass}>İşletme eksikleri</h2>
          <ul className="mt-2 overflow-hidden rounded-2xl border border-border bg-card">
            {gaps.map((gap) => (
              <GapGroup
                key={gap.key}
                icon={gap.icon}
                title={gap.title}
                hint={gap.hint}
                businesses={gap.businesses}
                onOpenBusiness={onOpenBusiness}
              />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** Ayarlar → Yetkilerim: hangi bölgede neyi yapabildiği ve neyin kurucuda kaldığı. */
export function MyPermissionsPanel({ regions }: { regions: Region[] }) {
  return (
    <div className="space-y-6">
      <section>
        <h3 className={headingClass}>Yetkili bölgeniz</h3>
        <div className="mt-2 rounded-2xl border border-border bg-card p-4">
          <RegionChips regions={regions} />
        </div>
      </section>
      <section>
        <h3 className={headingClass}>Yapabildikleriniz</h3>
        <ul className="mt-2 divide-y divide-border/60 overflow-hidden rounded-2xl border border-border bg-card">
          {MANAGER_PERMISSIONS.map((item) => (
            <li key={item.title} className="flex items-start gap-3 px-4 py-3.5">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{item.title}</span>
                <span className="block text-xs text-muted-foreground">{item.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <p className="px-1 text-xs text-muted-foreground">
        Kullanıcılar, reklamlar, site görünümü ve güvenlik ayarları kurucuya aittir. Bölgenizin
        değişmesi gerekiyorsa kurucuyla iletişime geçin.
      </p>
    </div>
  );
}
