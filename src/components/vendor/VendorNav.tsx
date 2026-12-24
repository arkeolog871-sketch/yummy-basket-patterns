import type { ComponentType, ReactNode } from "react";
import {
  ArrowLeft,
  BellRing,
  ChevronRight,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  Home,
  Image as ImageIcon,
  KeyRound,
  Package,
  ScrollText,
  Store,
  UserRound,
} from "lucide-react";
import type { VendorPage, VendorPageId, VendorSection, VendorSectionId } from "@/lib/vendor-panel";

type IconType = ComponentType<{ className?: string }>;

const SECTION_ICONS: Record<VendorSectionId, IconType> = {
  ozet: Home,
  siparisler: ClipboardList,
  urunler: Package,
  isletmem: Store,
  hesap: UserRound,
};

const PAGE_ICONS: Record<VendorPageId, IconType> = {
  toplu: FileSpreadsheet,
  gorseller: ImageIcon,
  bilgiler: FileText,
  kimlik: ScrollText,
  bildirim: BellRing,
  sifre: KeyRound,
  sozlesme: ScrollText,
};

/**
 * Ana bölümler: telefonda ekranın altında sabit (sayfa yöneticisi panelindeki
 * gibi), geniş ekranda başlığın altında yatay şerit.
 */
export function VendorSectionNav({
  sections,
  active,
  onSelect,
  badges = {},
}: {
  sections: VendorSection[];
  active: VendorSectionId;
  onSelect: (id: VendorSectionId) => void;
  badges?: Partial<Record<VendorSectionId, number>>;
}) {
  return (
    <nav
      aria-label="Panel bölümleri"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border/70 bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:static md:rounded-2xl md:border md:pb-0"
    >
      <ul
        className="mx-auto grid max-w-3xl"
        style={{ gridTemplateColumns: `repeat(${sections.length}, minmax(0, 1fr))` }}
      >
        {sections.map((section) => (
          <li key={section.id}>
            <VendorNavButton
              label={section.label}
              icon={SECTION_ICONS[section.id]}
              selected={section.id === active}
              badge={badges[section.id] ?? 0}
              testId={`vendor-section-${section.id}`}
              onClick={() => onSelect(section.id)}
            />
          </li>
        ))}
      </ul>
    </nav>
  );
}

function VendorNavButton({
  label,
  icon: Icon,
  selected,
  badge,
  testId,
  onClick,
}: {
  label: string;
  icon: IconType;
  selected: boolean;
  badge: number;
  testId: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-current={selected ? "page" : undefined}
      data-testid={testId}
      onClick={onClick}
      className={`flex w-full flex-col items-center gap-0.5 px-1 py-2 text-[11px] font-medium transition md:flex-row md:justify-center md:gap-2 md:py-3 md:text-sm ${
        selected ? "text-primary" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      <span className="relative">
        <Icon className="size-5 md:size-4" />
        {badge > 0 ? (
          <span
            aria-label={`${badge} yeni`}
            className="absolute -right-2.5 -top-1.5 inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-4 text-primary-foreground"
          >
            {badge > 99 ? "99+" : badge}
          </span>
        ) : null}
      </span>
      <span className="truncate">{label}</span>
    </button>
  );
}

/** Dokununca bir sayfa açan satır (telefon ayarlarındaki gibi). */
export function VendorListRow({
  icon,
  title,
  hint,
  testId,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  hint?: string;
  testId?: string;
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
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted text-primary">
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium [overflow-wrap:anywhere]">{title}</span>
          {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </button>
    </li>
  );
}

export function VendorList({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section>
      {title ? (
        <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {title}
        </h2>
      ) : null}
      <ul
        className={`overflow-hidden rounded-2xl border border-border bg-card ${title ? "mt-2" : ""}`}
      >
        {children}
      </ul>
    </section>
  );
}

/** Bir bölümün alt sayfaları. */
export function VendorPageList({
  title,
  pages,
  onSelect,
}: {
  title?: string;
  pages: VendorPage[];
  onSelect: (page: VendorPageId) => void;
}) {
  if (pages.length === 0) return null;
  return (
    <VendorList {...(title ? { title } : {})}>
      {pages.map((page) => {
        const Icon = PAGE_ICONS[page.id];
        return (
          <VendorListRow
            key={page.id}
            icon={<Icon className="size-4" />}
            title={page.label}
            hint={page.hint}
            testId={`vendor-page-${page.id}`}
            onClick={() => onSelect(page.id)}
          />
        );
      })}
    </VendorList>
  );
}

/** Açık alt sayfanın üstündeki "← Bölüm" başlığı. */
export function VendorPageBack({
  sectionLabel,
  title,
  onBack,
}: {
  sectionLabel: string;
  title: string;
  onBack: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-sm text-muted-foreground transition hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> {sectionLabel}
      </button>
      <h2 className="text-xl">{title}</h2>
    </div>
  );
}
