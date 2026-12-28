import type { ComponentType } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  ChevronRight,
  ClipboardList,
  Home,
  Image as ImageIcon,
  Map as MapIcon,
  MapPin,
  Megaphone,
  Palette,
  PanelBottom,
  Phone,
  Scale,
  ScrollText,
  Settings,
  ShieldCheck,
  Store,
  Tags,
  Type,
  Users,
  BellRing,
} from "lucide-react";
import {
  founderTabLabel,
  visibleSettingsGroups,
  type FounderSection,
  type FounderSectionId,
} from "@/lib/founder-nav";

type IconType = ComponentType<{ className?: string }>;

const SECTION_ICONS: Record<FounderSectionId, IconType> = {
  bugun: Home,
  isletmeler: Store,
  siparisler: ClipboardList,
  kullanicilar: Users,
  ayarlar: Settings,
};

const SETTING_ICONS: Record<string, IconType> = {
  gorunum: Palette,
  tipografi: Type,
  gorseller: ImageIcon,
  anasayfa: PanelBottom,
  iletisim: Phone,
  harita: MapIcon,
  sektorler: Tags,
  bolgeler: MapPin,
  bildirimler: BellRing,
  yetkilerim: BadgeCheck,
  reklamlar: Megaphone,
  guvenlik: ShieldCheck,
  uyum: Scale,
  denetim: ScrollText,
  hatalar: AlertTriangle,
};

/**
 * Ana bölümler. Telefonda ekranın altında sabit (uygulamalardaki gibi),
 * geniş ekranda başlığın altında yatay bir şerit.
 */
export function FounderSectionNav({
  sections,
  active,
  onSelect,
  badges = {},
}: {
  sections: FounderSection[];
  active: FounderSectionId;
  onSelect: (id: FounderSectionId) => void;
  /** Bölümün yanında bekleyen iş sayısı (sıfırsa gösterilmez). */
  badges?: Partial<Record<FounderSectionId, number>>;
}) {
  return (
    <nav
      aria-label="Panel bölümleri"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border/70 bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:static md:mt-8 md:rounded-2xl md:border md:pb-0"
    >
      <ul
        className="mx-auto grid max-w-3xl"
        style={{ gridTemplateColumns: `repeat(${sections.length}, minmax(0, 1fr))` }}
      >
        {sections.map((section) => {
          const Icon = SECTION_ICONS[section.id];
          const selected = section.id === active;
          const badge = badges[section.id] ?? 0;
          return (
            <li key={section.id}>
              <button
                type="button"
                aria-current={selected ? "page" : undefined}
                data-testid={`founder-section-${section.id}`}
                onClick={() => onSelect(section.id)}
                className={`flex w-full flex-col items-center gap-0.5 px-1 py-2 text-[11px] font-medium transition md:flex-row md:justify-center md:gap-2 md:py-3 md:text-sm ${
                  selected ? "text-primary" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <span className="relative">
                  <Icon className="size-5 md:size-4" />
                  {badge > 0 ? (
                    <span
                      aria-label={`${badge} bekleyen iş`}
                      className="absolute -right-2.5 -top-1.5 inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-4 text-primary-foreground"
                    >
                      {badge > 99 ? "99+" : badge}
                    </span>
                  ) : null}
                </span>
                <span className="truncate">{section.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Bölümün kendi sekmeleri (birden fazlaysa). */
export function FounderSectionTabs({
  section,
  active,
  onSelect,
}: {
  section: FounderSection;
  active: string | null;
  onSelect: (tab: string) => void;
}) {
  if (section.tabs.length < 2) return null;
  return (
    <div
      role="tablist"
      aria-label={section.label}
      className="mt-6 flex gap-1.5 overflow-x-auto pb-1"
    >
      {section.tabs.map((item) => {
        const selected = item.id === active;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onSelect(item.id)}
            className={`shrink-0 rounded-full border px-4 py-1.5 text-sm transition ${
              selected
                ? "border-transparent bg-primary text-primary-foreground"
                : "border-border bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

/** Ayarlar: telefon ayarları gibi gruplu liste. */
export function FounderSettingsList({
  isOwner,
  onSelect,
}: {
  isOwner: boolean;
  onSelect: (tab: string) => void;
}) {
  return (
    <div className="mt-6 space-y-6">
      {visibleSettingsGroups(isOwner).map((group) => (
        <section key={group.title}>
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {group.title}
          </h2>
          <ul className="mt-2 overflow-hidden rounded-2xl border border-border bg-card">
            {group.tabs.map((item) => {
              const Icon = SETTING_ICONS[item.id] ?? Settings;
              return (
                <li key={item.id} className="border-b border-border/60 last:border-0">
                  <button
                    type="button"
                    data-testid={`founder-setting-${item.id}`}
                    onClick={() => onSelect(item.id)}
                    className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-muted/60"
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
                      <Icon className="size-4" />
                    </span>
                    <span className="flex-1 font-medium">{item.label}</span>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Ayarlar'da açık bir sayfanın üstündeki "← Ayarlar" başlığı. */
export function FounderSettingsBack({ tab, onBack }: { tab: string; onBack: () => void }) {
  return (
    <div className="mt-6 flex items-center gap-2">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-sm text-muted-foreground transition hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Ayarlar
      </button>
      <h2 className="text-xl">{founderTabLabel(tab)}</h2>
    </div>
  );
}
