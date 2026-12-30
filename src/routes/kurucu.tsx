import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useCallback, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { toPublicErrorMessage } from "@/lib/public-error";
import { LATITUDE_FIELD_PLACEHOLDER, LONGITUDE_FIELD_PLACEHOLDER } from "@/lib/location";
import { parseDecimalInput } from "@/lib/decimal-input";
import {
  Plus,
  Trash2,
  Pencil,
  ShieldCheck,
  LogOut,
  ExternalLink,
  Eye,
  UserPlus,
  Search,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  GripVertical,
  ImagePlus,
  X,
} from "lucide-react";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useAccess } from "@/hooks/useAccess";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { readTwoFactorState, clearTwoFactorFlag } from "@/lib/two-factor";
import { CategoryAccordion } from "@/components/menu/CategoryAccordion";
import { groupByCategory } from "@/lib/menu-groups";
import { OverviewPanel } from "@/components/founder/OverviewPanel";
import { BusinessCover } from "@/components/business/BusinessVisual";
import { TodayPanel } from "@/components/founder/TodayPanel";
import { founderSectionBadges, regionSectionBadges } from "@/lib/founder-today";
import { titleCaseTr } from "@/lib/title-case";
import { getFounderOverview } from "@/lib/founder.functions";
import { SecurityPanel } from "@/components/founder/SecurityPanel";
import { AppearancePanel } from "@/components/founder/AppearancePanel";
import { TypographyPanel } from "@/components/founder/TypographyPanel";
import { BrandingPanel } from "@/components/founder/BrandingPanel";
import { MediaCleanupPanel } from "@/components/founder/MediaCleanupPanel";
import {
  ThumbnailBackfillCard,
  useAutoThumbnailBackfill,
} from "@/components/founder/ThumbnailBackfill";
import { FooterContentPanel } from "@/components/founder/FooterContentPanel";
import { ContactPanel } from "@/components/founder/ContactPanel";
import { AdsPanel } from "@/components/founder/AdsPanel";
import { MapsPanel } from "@/components/founder/MapsPanel";
import { CategoryPanel } from "@/components/founder/CategoryPanel";
import { ServiceAreaPanel } from "@/components/founder/ServiceAreaPanel";
import { ApplicationsPanel } from "@/components/founder/ApplicationsPanel";
import {
  StaffNotificationsCard,
  StaffPushRefresher,
} from "@/components/founder/StaffNotificationsCard";
import { PageManagerPanel } from "@/components/founder/PageManagerPanel";
import {
  MyPermissionsPanel,
  RegionTodayPanel,
  useRegionOverview,
} from "@/components/founder/RegionTodayPanel";
import {
  BusinessDeleteDialog,
  type BusinessDeleteTarget,
} from "@/components/founder/BusinessDeleteDialog";
import { useAppCategories, useBusinessCategoryCatalog } from "@/hooks/useTaxonomy";
import { resolveCatalogSector } from "@/lib/business-category-catalog";
import { CategorySearchField } from "@/components/business/CategorySearchField";
import { formatPrice, formatDateTime, ORDER_STATUS_LABELS, slugify } from "@/lib/format";
import {
  listAdminData,
  listAdminOrders,
  listBusinessCatalog,
  listUsers,
  saveBusiness,
  deleteBusiness,
  publishBusiness,
  getBusinessUsageCounts,
  moveRestaurant,
  saveMenuCategory,
  deleteMenuCategory,
  saveMenuItem,
  deleteMenuItem,
  setUserRole,
  deleteUser,
  createStaffUser,
  updateOrderStatus,
  setVendorAssignment,
} from "@/lib/founder.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PLATFORM_WHATSAPP_ACTIVE } from "@/lib/whatsapp";
import { optimisticUpdate, patchRow, removeRow } from "@/lib/optimistic";
import { ContactDirectoryPanel } from "@/components/founder/ContactDirectoryPanel";
import { ContactReportPanel } from "@/components/founder/ContactReportPanel";
import { LoadMore, useIncremental } from "@/components/system/InView";
import { foldRegionName } from "@/lib/application-region";
import { BusinessListFilters } from "@/components/founder/BusinessListFilters";
import {
  BUSINESS_SORTS,
  DEFAULT_BUSINESS_LIST,
  filterBusinesses,
  isFullShowcaseOrder,
  sortBusinesses,
  type BusinessListState,
} from "@/lib/founder-business-list";
import { BusinessGapsBar } from "@/components/founder/BusinessGapsBar";
import { WhatsAppInboxPanel } from "@/components/founder/WhatsAppInboxPanel";
import { BusinessPhoneVerificationRow } from "@/components/founder/PhoneVerificationPanel";
import { SellerIdentityCard } from "@/components/business/SellerIdentityCard";
import {
  PHONE_FORMAT_MESSAGE,
  WHATSAPP_MOBILE_MESSAGE,
  formatPhoneDisplay,
  isTurkishMobile,
  normalizePhone,
} from "@/lib/phone";
import {
  FounderSectionNav,
  FounderSectionTabs,
  FounderSettingsBack,
  FounderSettingsList,
} from "@/components/founder/FounderNav";
import {
  FOUNDER_BUSINESS_TABS,
  resolveBusinessTab,
  resolveFounderView,
  visibleFounderSections,
  type FounderBusinessTab,
  type FounderSectionId,
} from "@/lib/founder-nav";
import { ProductImportPanel } from "@/components/products/ProductImportPanel";
import { SyncTokenPanel } from "@/components/products/SyncTokenPanel";
import { VendorPairingPanel } from "@/components/founder/VendorPairingPanel";
import { AuditLogPanel } from "@/components/founder/AuditLogPanel";
import { CompliancePanel } from "@/components/founder/CompliancePanel";
import { DeletionRequestsPanel } from "@/components/founder/DeletionRequestsPanel";
import { shrinkFileForUse, type MediaUse } from "@/lib/image-resize";
import { ManualRefreshButton } from "@/components/panel/ManualRefreshButton";
import { refreshActivePanelQueries } from "@/lib/manual-panel-refresh";

type FounderSearch = {
  bolum?: string;
  sekme?: string;
  /** Açık işletme sayfasının kimliği (İşletmeler bölümü). */
  isletme?: string;
  /** İşletme sayfasındaki alt sekme (bilgiler, menu, urunler, toplu, bildirim). */
  alt?: string;
  /** "1" ise yeni işletme formu açık. */
  yeni?: string;
  /** Yetkiler sekmesinde önceden seçili kullanıcı (Kullanıcılar listesinden). */
  kisi?: string;
};

export const Route = createFileRoute("/kurucu")({
  // Açık bölüm/sekme adreste tutulur: telefonun geri tuşu bir önceki
  // bölüme döner, sayfa yenilenince aynı yer açılır.
  validateSearch: (search: Record<string, unknown>): FounderSearch => {
    const next: FounderSearch = {};
    if (typeof search["bolum"] === "string" && search["bolum"]) next.bolum = search["bolum"];
    if (typeof search["sekme"] === "string" && search["sekme"]) next.sekme = search["sekme"];
    for (const key of ["isletme", "alt", "yeni", "kisi"] as const) {
      const value = search[key];
      if (typeof value === "string" && value) next[key] = value;
      else if (typeof value === "number") next[key] = String(value);
    }
    return next;
  },
  head: () => ({
    meta: [
      { title: "Sayfa Yöneticisi Paneli — SüperCep" },
      {
        name: "description",
        content:
          "Sayfa yöneticisi profili: tema ve renk ayarları, işletme, kategori, ürün, kullanıcı ve sipariş yönetimi.",
      },
      { property: "og:title", content: "Sayfa Yöneticisi Paneli — SüperCep" },
      {
        property: "og:description",
        content: "Tüm işletme, ürün, kullanıcı ve tasarım ayarlarını tek panelden yönetin.",
      },
      { name: "robots", content: "noindex" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: FounderRoute,
});

function FounderRoute() {
  const { user, loading } = useAuth();
  const { isPageManager } = useAccess();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  async function handleSignOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    clearTwoFactorFlag();
    await supabase.auth.signOut();
    // Bölge yöneticisi Google/Apple ile girer; kurucu girişi onu kabul etmez.
    navigate({ to: isPageManager ? "/auth" : "/kurucu-giris", replace: true });
  }

  return (
    <TwoFactorGate>
      <FounderShell
        onSignOut={handleSignOut}
        loading={loading}
        email={user?.email ?? null}
        hasUser={Boolean(user)}
        isPageManager={isPageManager}
      />
    </TwoFactorGate>
  );
}

/** 2FA etkinse, ikinci adımı geçmemiş oturumlara paneli göstermez. */
function TwoFactorGate({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const [blocked, setBlocked] = useState<boolean | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      setBlocked(false);
      return;
    }
    let active = true;
    void readTwoFactorState(user.id)
      .then((state) => {
        if (active) setBlocked(state.enrolled && !state.satisfied);
      })
      .catch(() => active && setBlocked(true));
    return () => {
      active = false;
    };
  }, [user, loading]);

  if (blocked === null && user) {
    return (
      <div className="px-4 py-24 text-center text-sm text-muted-foreground">Doğrulanıyor…</div>
    );
  }

  if (blocked) {
    return (
      <div className="mx-auto max-w-lg px-4 py-24 text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-3xl bg-warm text-warm-foreground">
          <ShieldCheck className="size-6" />
        </span>
        <h1 className="mt-5 text-3xl">İki adımlı doğrulama gerekli</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Bu oturum ikinci adımı geçmedi. Sayfa yöneticisi girişinden doğrulama kodunuzu veya bir
          yedek kodu girin.
        </p>
        <Button asChild className="mt-6 rounded-full">
          <Link to="/kurucu-giris">Doğrulamaya git</Link>
        </Button>
      </div>
    );
  }

  return <>{children}</>;
}

function FounderShell({
  onSignOut,
  loading,
  email,
  hasUser,
  isPageManager,
}: {
  onSignOut: () => Promise<void>;
  loading: boolean;
  email: string | null;
  hasUser: boolean;
  isPageManager: boolean;
}) {
  if (loading) {
    return <div className="px-4 py-24 text-center text-sm text-muted-foreground">Yükleniyor…</div>;
  }

  if (!hasUser) {
    return (
      <div className="mx-auto max-w-lg px-4 py-24 text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-full border-2 border-primary bg-background shadow-sm">
          <img src="/logo-mark-transparent.png" alt="" className="size-12 object-contain" />
        </span>
        <h1 className="mt-5 text-3xl">Sayfa yöneticisi girişi gerekli</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Bu çalışma alanı yalnızca sayfa yöneticisi portalından erişilebilir.
        </p>
        <Button asChild className="mt-6 rounded-full">
          <Link to="/kurucu-giris">Sayfa yöneticisi girişine git</Link>
        </Button>
        <p className="mt-6 text-sm text-muted-foreground">
          Bölge yöneticisiyseniz{" "}
          <Link to="/auth" className="font-medium text-primary underline underline-offset-4">
            Google veya Apple hesabınızla girin
          </Link>
          .
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-muted/30">
      <header className="border-b border-border/70 bg-card/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full border-2 border-primary bg-background shadow-sm">
              <img src="/logo-mark-transparent.png" alt="" className="size-10 object-contain" />
            </span>
            <div className="leading-tight">
              <p className="font-display text-sm font-semibold">
                {isPageManager ? "Yönetici çalışma alanı" : "Sayfa yöneticisi çalışma alanı"}
              </p>
              <p className="text-xs text-muted-foreground">{email}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm" className="rounded-full">
              <Link to="/">
                <ExternalLink className="size-4" /> Siteyi gör
              </Link>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={() => void onSignOut()}
            >
              <LogOut className="size-4" /> Çıkış
            </Button>
          </div>
        </div>
      </header>
      <FounderPage />
    </div>
  );
}

function FounderPage() {
  const access = useAccess();

  if (access.loading) {
    return <div className="px-4 py-24 text-center text-sm text-muted-foreground">Yükleniyor…</div>;
  }

  // İşletme hesapları sayfa yöneticisi URL'ine elle girse bile 403 alır ve kendi paneline döner.
  if (!access.canManagePage && access.isVendor) {
    return (
      <AccessDenied message="Sayfa yöneticisi paneli işletme hesaplarına kapalıdır. İşletme panelinize yönlendiriliyorsunuz." />
    );
  }

  if (!access.canManagePage) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-full border-2 border-primary bg-background shadow-sm">
          <img src="/logo-mark-transparent.png" alt="" className="size-12 object-contain" />
        </span>
        <h1 className="mt-5 text-3xl">Sayfa yöneticisi profili</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Bu panel yalnızca ana hesap sahibine ve sahibin bölge yetkisi verdiği kişilere açıktır.
          Yetki almak için sayfa sahibiyle iletişime geçin.
        </p>
        <div className="mt-4">
          <Button asChild variant="ghost" className="rounded-full">
            <Link to="/">Ana sayfaya dön</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <FounderDashboard
      isOwner={access.isFounder}
      regions={access.regions as Array<{ city: string; district: string }>}
    />
  );
}

function FounderDashboard({
  isOwner,
  regions,
}: {
  isOwner: boolean;
  regions: Array<{ city: string; district: string }>;
}) {
  const queryClient = useQueryClient();
  // Yeni kapak/logoların kart kopyaları (yalnız sahip; sunucu da kurucu ister).
  useAutoThumbnailBackfill(isOwner);
  const fetchAdminData = useServerFn(listAdminData);
  const fetchOrders = useServerFn(listAdminOrders);
  const fetchUsers = useServerFn(listUsers);
  const fetchOverview = useServerFn(getFounderOverview);
  // Bekleyen iş rozetleri; Bugün ekranı ve Genel durum aynı önbelleği kullanır.
  const overview = useQuery({
    queryKey: ["founder-overview"],
    queryFn: () => fetchOverview(),
    enabled: isOwner,
    refetchInterval: 60000,
  });
  const regionOverview = useRegionOverview(!isOwner);
  const search = Route.useSearch();
  const navigate = useNavigate();
  const sections = visibleFounderSections(isOwner);
  const view = resolveFounderView(search, isOwner);
  const activeSection = sections.find((section) => section.id === view.section) ?? sections[0]!;

  function openView(next: { section: FounderSectionId; tab?: string | null }) {
    void navigate({
      to: "/kurucu",
      search: { bolum: next.section, ...(next.tab ? { sekme: next.tab } : {}) },
    });
    window.scrollTo({ top: 0 });
  }

  /** İşletme sayfasını (veya yeni işletme formunu) açar; adres geri tuşuyla uyumlu. */
  function openBusiness(next: { id: string; alt?: FounderBusinessTab } | { create: true }) {
    void navigate({
      to: "/kurucu",
      search:
        "create" in next
          ? { bolum: "isletmeler", sekme: "isletmeler", yeni: "1" }
          : {
              bolum: "isletmeler",
              sekme: "isletmeler",
              isletme: next.id,
              ...(next.alt && next.alt !== "bilgiler" ? { alt: next.alt } : {}),
            },
    });
    window.scrollTo({ top: 0 });
  }

  // Her bölüm yalnız kendi gösterdiği veriyi ister. YAŞANDI (30 Aralık 2026):
  // "Yenile", Bugün ekranındaki birkaç sayı için bütün işletmeleri ve bütün
  // kullanıcıları da yeniden indiriyor, 5-10 saniye bekletiyordu.
  const data = useQuery({
    queryKey: ["admin-data"],
    queryFn: () => fetchAdminData(),
    enabled: ["isletmeler", "kullanicilar", "sektorler"].includes(view.tab ?? ""),
  });
  const orders = useQuery({
    queryKey: ["admin-orders"],
    queryFn: () => fetchOrders(),
    enabled: view.tab === "siparisler",
  });
  const businessesList = data.data?.businesses ?? [];
  const openBusinessId = view.tab === "isletmeler" ? (search.isletme ?? null) : null;
  const creatingBusiness = view.tab === "isletmeler" && !openBusinessId && search.yeni === "1";
  // Kullanıcı listesi yalnızca sahibe açıktır (sunucu tarafında da founder zorunlu).
  const users = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => fetchUsers(),
    enabled: isOwner && (view.tab === "kullanicilar" || view.tab === "yetkiler"),
  });

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ["admin-data"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-users"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
    void queryClient.invalidateQueries({ queryKey: ["restaurants"] });
    void queryClient.invalidateQueries({ queryKey: ["categories"] });
    void queryClient.invalidateQueries({ queryKey: ["business-catalog"] });
  }

  async function refreshPanel() {
    await refreshActivePanelQueries(queryClient);
  }

  return (
    // Alt boşluk: telefonda altta sabit duran bölüm menüsü içeriği örtmesin.
    <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-10 md:pb-10">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-16 shrink-0 items-center justify-center rounded-full border-2 border-primary bg-background shadow-sm">
            <img src="/logo-mark-transparent.png" alt="" className="size-14 object-contain" />
          </span>
          <div className="min-w-0">
            <h1 className="text-3xl">{isOwner ? "Sayfa yöneticisi paneli" : "Yönetici paneli"}</h1>
            <p className="text-sm text-muted-foreground">
              {isOwner
                ? "Tema, tipografi, işletme, kategori, ürün, kullanıcı ve sipariş yönetimi"
                : "Bölgenizin işletme, başvuru ve sipariş yönetimi"}
            </p>
          </div>
        </div>
        <ManualRefreshButton onRefresh={refreshPanel} />
      </div>

      {data.isError ? (
        <p className="mt-4 text-sm text-muted-foreground">
          Yönetim verileri yüklenemedi. Sayfayı yenileyip tekrar deneyin.
        </p>
      ) : null}

      <FounderSectionNav
        sections={sections}
        active={activeSection.id}
        onSelect={(id) => openView({ section: id })}
        badges={
          isOwner
            ? founderSectionBadges(overview.data?.queue)
            : regionSectionBadges(regionOverview.data?.queue)
        }
      />

      {/*
        Bugün: bekleyen işler, bugünün sayıları, hızlı işlemler ve genel durum.
        Bölge yöneticisi aynı düzeni yalnız kendi bölgesinin sayılarıyla görür
        (toplam kullanıcı ve cihaz sayısı hesap geneli bilgi, ona gösterilmez).
      */}
      {activeSection.id === "bugun" && isOwner ? (
        <>
          <TodayPanel onOpen={openView} />
          <OverviewPanel />
        </>
      ) : null}
      {activeSection.id === "bugun" && !isOwner ? (
        <RegionTodayPanel
          regions={regions}
          onOpen={openView}
          onOpenBusiness={(id) => openBusiness({ id })}
          onCreateBusiness={() => openBusiness({ create: true })}
        />
      ) : null}

      {activeSection.id === "ayarlar" && !view.tab ? (
        <FounderSettingsList
          isOwner={isOwner}
          onSelect={(tab) => openView({ section: "ayarlar", tab })}
        />
      ) : null}
      {activeSection.id === "ayarlar" && view.tab ? (
        <FounderSettingsBack tab={view.tab} onBack={() => openView({ section: "ayarlar" })} />
      ) : null}
      {activeSection.id !== "ayarlar" && !openBusinessId && !creatingBusiness ? (
        <FounderSectionTabs
          section={activeSection}
          active={view.tab}
          onSelect={(tab) => openView({ section: activeSection.id, tab })}
        />
      ) : null}

      {/* Bildirimi açık cihazın jetonunu sessizce tazeler (izin istemez). */}
      <StaffPushRefresher />

      <Tabs value={view.tab ?? ""} className={view.tab ? "" : "hidden"}>
        {isOwner ? (
          <TabsContent value="gorunum" className="mt-6">
            <AppearancePanel />
          </TabsContent>
        ) : null}

        {isOwner ? (
          <TabsContent value="tipografi" className="mt-6">
            <TypographyPanel />
          </TabsContent>
        ) : null}

        {isOwner ? (
          <TabsContent value="gorseller" className="mt-6 space-y-6">
            <BrandingPanel />
            <ThumbnailBackfillCard />
            <MediaCleanupPanel />
          </TabsContent>
        ) : null}

        {isOwner ? (
          <TabsContent value="anasayfa" className="mt-6">
            <FooterContentPanel />
          </TabsContent>
        ) : null}

        {isOwner ? (
          <TabsContent value="iletisim" className="mt-6">
            <ContactPanel />
          </TabsContent>
        ) : null}

        {isOwner ? (
          <TabsContent value="reklamlar" className="mt-6">
            <AdsPanel />
          </TabsContent>
        ) : null}

        {isOwner ? (
          <TabsContent value="harita" className="mt-6">
            <MapsPanel />
          </TabsContent>
        ) : null}

        {isOwner ? (
          <TabsContent value="sektorler" className="mt-6">
            <CategoryPanel businesses={data.data?.businesses ?? []} />
          </TabsContent>
        ) : null}

        {isOwner ? (
          <TabsContent value="bolgeler" className="mt-6">
            <ServiceAreaPanel />
          </TabsContent>
        ) : null}

        <TabsContent value="isletmeler" className="mt-6 space-y-6">
          {openBusinessId ? (
            <BusinessDetail
              businessId={openBusinessId}
              tab={resolveBusinessTab(search.alt)}
              businesses={businessesList}
              loading={data.isLoading}
              onTab={(alt) => openBusiness({ id: openBusinessId, alt })}
              onBack={() => openView({ section: "isletmeler", tab: "isletmeler" })}
            >
              {(tab) =>
                tab === "bilgiler" ? (
                  <BusinessPanel
                    businesses={businessesList}
                    onDone={invalidate}
                    isOwner={isOwner}
                    regions={regions}
                    view={{ kind: "edit", id: openBusinessId }}
                    onOpen={(id) => openBusiness({ id })}
                    onCreate={() => openBusiness({ create: true })}
                    onCloseForm={() => openView({ section: "isletmeler", tab: "isletmeler" })}
                  />
                ) : tab === "menu" ? (
                  <MenuCategoryPanel restaurantId={openBusinessId} onDone={invalidate} />
                ) : tab === "urunler" ? (
                  <MenuItemPanel restaurantId={openBusinessId} onDone={invalidate} />
                ) : tab === "toplu" ? (
                  <BulkProductPanel restaurantId={openBusinessId} />
                ) : (
                  <VendorAccountLinkPanel restaurantId={openBusinessId} />
                )
              }
            </BusinessDetail>
          ) : (
            <>
              {isOwner && !creatingBusiness ? <BusinessGapsBar /> : null}
              <BusinessPanel
                businesses={businessesList}
                loading={data.isLoading}
                onDone={invalidate}
                isOwner={isOwner}
                regions={regions}
                view={creatingBusiness ? { kind: "create" } : { kind: "list" }}
                onOpen={(id) => openBusiness({ id })}
                onCreate={() => openBusiness({ create: true })}
                onCloseForm={() => openView({ section: "isletmeler", tab: "isletmeler" })}
              />
            </>
          )}
        </TabsContent>

        <TabsContent value="basvurular" className="mt-6">
          <ApplicationsPanel onApproved={invalidate} />
        </TabsContent>

        <TabsContent value="bildirimler" className="mt-6">
          <StaffNotificationsCard isOwner={isOwner} />
        </TabsContent>

        {!isOwner ? (
          <TabsContent value="yetkilerim" className="mt-6">
            <MyPermissionsPanel regions={regions} />
          </TabsContent>
        ) : null}

        {isOwner ? (
          <TabsContent value="kullanicilar" className="mt-6">
            {users.isError ? (
              <p className="mb-3 text-sm text-muted-foreground">Kullanıcı listesi yüklenemedi.</p>
            ) : null}
            <UserPanel
              users={users.data ?? []}
              loading={users.isLoading}
              businesses={data.data?.businesses ?? []}
              onDone={invalidate}
              onGrantRegion={(userId) => {
                void navigate({
                  to: "/kurucu",
                  search: { bolum: "kullanicilar", sekme: "yetkiler", kisi: userId },
                });
                window.scrollTo({ top: 0 });
              }}
            />
          </TabsContent>
        ) : null}
        {isOwner ? (
          <TabsContent value="yetkiler" className="mt-6">
            <PageManagerPanel
              key={search.kisi ?? ""}
              users={users.data ?? []}
              initialUserId={search.kisi ?? ""}
            />
          </TabsContent>
        ) : null}

        {isOwner ? (
          <TabsContent value="silme-talepleri" className="mt-6">
            <DeletionRequestsPanel />
          </TabsContent>
        ) : null}

        {isOwner ? (
          <TabsContent value="rehber" className="mt-6">
            <ContactDirectoryPanel />
          </TabsContent>
        ) : null}

        {isOwner ? (
          <TabsContent value="guvenlik" className="mt-6">
            <SecurityPanel />
          </TabsContent>
        ) : null}

        <TabsContent value="siparisler" className="mt-6">
          <OrderPanel
            orders={orders.data ?? []}
            loading={orders.isFetching}
            error={orders.isError && !orders.data}
            onDone={() => void queryClient.invalidateQueries({ queryKey: ["admin-orders"] })}
          />
        </TabsContent>

        {isOwner ? (
          <TabsContent value="yonlendirmeler" className="mt-6">
            <ContactReportPanel />
          </TabsContent>
        ) : null}

        {isOwner ? (
          <TabsContent value="whatsapp" className="mt-6">
            <WhatsAppInboxPanel />
          </TabsContent>
        ) : null}

        {isOwner ? (
          <TabsContent value="uyum" className="mt-6">
            <CompliancePanel />
          </TabsContent>
        ) : null}

        {isOwner ? (
          <TabsContent value="denetim" className="mt-6">
            <AuditLogPanel />
          </TabsContent>
        ) : null}

        {isOwner ? (
          <TabsContent value="hatalar" className="mt-6">
            <div className="rounded-2xl border bg-card p-5">
              <h2 className="text-xl">Sistem hataları</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Uygulamada oluşan çalışma zamanı hataları ayrı bir sayfada listelenir.
              </p>
              <Button asChild className="mt-4 rounded-full">
                <Link to="/sistem-hatalari">
                  Sistem hataları sayfasını aç
                  <ExternalLink className="ml-2 size-4" />
                </Link>
              </Button>
            </div>
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
}

type OrderRow = {
  id: string;
  status: string;
  payment_status?: string;
  total: number | string;
  recipient_name: string;
  phone?: string;
  street?: string;
  district?: string;
  city: string;
  created_at: string;
  restaurants?: { name: string } | null;
};

const ORDER_STATUS_OPTIONS = [
  "pending",
  "confirmed",
  "preparing",
  "on_the_way",
  "delivered",
  "cancelled",
] as const;

/** Gelen siparişlerin durumunu anlık olarak değiştirir. */
function OrderPanel({
  orders,
  loading,
  error,
  onDone,
}: {
  orders: OrderRow[];
  loading: boolean;
  error?: boolean;
  onDone: () => void;
}) {
  const update = useServerFn(updateOrderStatus);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (input: { id: string; status: (typeof ORDER_STATUS_OPTIONS)[number] }) =>
      update({ data: input }),
    onSuccess: () => {
      toast.success("Sipariş durumu güncellendi");
      setPendingId(null);
      onDone();
    },
    onError: (error: Error) => {
      setPendingId(null);
      toast.error(toPublicErrorMessage(error));
    },
  });

  if (error) {
    return (
      <div className="rounded-3xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Siparişler yüklenemedi. Sayfayı yenileyip tekrar deneyin.
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div className="rounded-3xl border border-border bg-card p-6 text-sm text-muted-foreground">
        {loading ? "Yükleniyor…" : "Henüz sipariş yok."}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {orders.map((order) => (
        <div key={order.id} className="rounded-3xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium">
                {order.restaurants?.name ?? "İşletme"} · {order.recipient_name}
              </p>
              <p className="text-xs text-muted-foreground">
                {formatDateTime(order.created_at)} · {order.street ? `${order.street}, ` : ""}
                {order.district ? `${order.district}/` : ""}
                {order.city}
                {order.phone ? ` · ${order.phone}` : ""}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="rounded-full bg-warm px-3 py-1 text-xs font-semibold text-warm-foreground">
                {ORDER_STATUS_LABELS[order.status] ?? order.status}
              </span>
              <span className="font-semibold">{formatPrice(Number(order.total))}</span>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {ORDER_STATUS_OPTIONS.map((status) => {
              const active = order.status === status;
              return (
                <Button
                  key={status}
                  type="button"
                  size="sm"
                  variant={active ? "default" : "outline"}
                  className="rounded-full"
                  disabled={active || (mutation.isPending && pendingId === order.id)}
                  onClick={() => {
                    setPendingId(order.id);
                    mutation.mutate({ id: order.id, status });
                  }}
                >
                  {ORDER_STATUS_LABELS[status] ?? status}
                </Button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

type BusinessRow = {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  category: string;
  sector: string | null;
  cuisines: string[];
  delivery_minutes: number;
  delivery_fee: number | string;
  min_order: number | string;
  cover_image_url: string | null;
  address?: string | null;
  district?: string | null;
  city?: string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
  maps_url?: string | null;
  mobile_service?: boolean | null;
  onsite_only?: boolean | null;
  is_featured?: boolean | null;
  whatsapp_order_alerts?: boolean | null;
  contact_email?: string | null;
  contact_phone?: string | null;
  contact_person?: string | null;
  is_active: boolean;
  opens_at?: string | null;
  closes_at?: string | null;
  is_open_manual?: boolean | null;
  phone_verified_number?: string | null;
  created_at?: string | null;
};

/** Bölge yöneticisinin yetkili olduğu şehir/ilçe çifti (sunucudaki PanelRegion ile aynı). */
type PanelRegion = { city: string; district: string };

const normalizeRegionPart = (value: string | null | undefined) =>
  (value ?? "").trim().toLocaleLowerCase("tr");

/**
 * Formdaki ilçe/şehir hangi yetkili bölgeye denk geliyor? Sunucu karşılaştırmayı
 * büyük/küçük harf ve boşluk duyarsız yaptığı için burada da aynısı yapılır;
 * aksi halde "Silvan" ile "silvan" farklı görünüp seçim boş kalırdı.
 * Eşleşme yoksa 0 döner: düzenlenebilen her işletme zaten yetki alanındadır.
 */
function findRegionIndex(regions: PanelRegion[], district: string, city: string): number {
  const index = regions.findIndex(
    (region) =>
      normalizeRegionPart(region.district) === normalizeRegionPart(district) &&
      normalizeRegionPart(region.city) === normalizeRegionPart(city),
  );
  return index >= 0 ? index : 0;
}

const emptyBusiness = {
  slug: "",
  name: "",
  tagline: "",
  category: "",
  sector: "" as string,
  cuisines: "",
  delivery_minutes: 30,
  delivery_fee: 0,
  min_order: 0,
  /** Yerinde hizmet: dışarıya sipariş/teslimat yok (teslimat ücreti/min. sepet pasif). */
  onsite_only: false,
  is_featured: false,
  whatsapp_order_alerts: false,
  cover_image_url: "",
  address: "",
  district: "",
  city: "",
  latitude: "",
  longitude: "",
  maps_url: "",
  /** İş yeri yok: adrese giderek hizmet (konum alanları kaydedilmez). */
  mobile_service: false,
  contact_email: "",
  contact_phone: "",
  contact_person: "",
  is_active: true,
  opens_at: "",
  closes_at: "",
  is_open_manual: true,
};

/**
 * Listedeki arama, süzgeç ve sıralama. İşletme sayfası açılınca liste ekrandan
 * kalkar; geri dönünce aynı süzgeçle devam edilsin diye oturum boyunca tutulur.
 */
let lastBusinessList: BusinessListState = DEFAULT_BUSINESS_LIST;

type BusinessPanelView = { kind: "list" } | { kind: "create" } | { kind: "edit"; id: string };

/** İşletme satırından düzenleme formunun başlangıç değerleri. */
function businessToForm(business: BusinessRow) {
  return {
    slug: business.slug,
    name: business.name,
    tagline: business.tagline ?? "",
    category: business.category,
    sector: business.sector ?? "",
    cuisines: (business.cuisines ?? []).join(", "),
    delivery_minutes: business.delivery_minutes,
    delivery_fee: Number(business.delivery_fee),
    min_order: Number(business.min_order),
    onsite_only: Boolean(business.onsite_only),
    is_featured: Boolean(business.is_featured),
    whatsapp_order_alerts: Boolean(business.whatsapp_order_alerts),
    cover_image_url: business.cover_image_url ?? "",
    address: business.address ?? "",
    district: business.district ?? "",
    city: business.city ?? "",
    latitude:
      business.latitude === null || business.latitude === undefined
        ? ""
        : String(business.latitude),
    longitude:
      business.longitude === null || business.longitude === undefined
        ? ""
        : String(business.longitude),
    maps_url: business.maps_url ?? "",
    mobile_service: Boolean(business.mobile_service),
    contact_email: business.contact_email ?? "",
    contact_phone: business.contact_phone ?? "",
    contact_person: business.contact_person ?? "",
    is_active: business.is_active,
    opens_at: (business.opens_at ?? "").slice(0, 5),
    closes_at: (business.closes_at ?? "").slice(0, 5),
    is_open_manual: business.is_open_manual !== false,
  };
}

/**
 * İşletmeler: üç görünüm.
 * - list: tam genişlikte liste; satıra dokununca işletmenin sayfası açılır.
 * - create: yalnız "Yeni işletme" formu (listedeki düğmeyle açılır).
 * - edit: işletme sayfasının "Bilgiler" sekmesi; form seçili işletmeyle dolu.
 * Eskiden form ve liste aynı ekranda yan yanaydı; uzun form listeyi aşağı itiyordu.
 */
function BusinessPanel({
  businesses,
  loading = false,
  onDone,
  isOwner,
  regions,
  view,
  onOpen,
  onCreate,
  onCloseForm,
}: {
  businesses: BusinessRow[];
  loading?: boolean;
  onDone: () => void;
  isOwner: boolean;
  /** Bölge yöneticisinin yetkili olduğu şehir/ilçe çiftleri; sahip için boştur. */
  regions: PanelRegion[];
  view: BusinessPanelView;
  onOpen: (id: string) => void;
  onCreate: () => void;
  onCloseForm: () => void;
}) {
  // Sunucu (assertRegionAllowed) işletmeyi yalnızca yetkili bölgeye kaydettirir.
  // Bölge yöneticisine ilçe/şehir'i serbest metin olarak sormak, alan boş
  // bırakıldığında ya da başka türlü yazıldığında kaydı sessizce "Forbidden"
  // ile reddettiriyordu; bu yüzden onlara yetkili bölgelerinden seçim sunulur
  // ve yeni kayıt ilk bölgeyle önceden doldurulur.
  const defaultRegion = isOwner ? null : (regions[0] ?? null);
  const blankBusiness = useCallback(
    () =>
      defaultRegion
        ? {
            ...emptyBusiness,
            city: titleCaseTr(defaultRegion.city),
            district: titleCaseTr(defaultRegion.district),
          }
        : emptyBusiness,
    [defaultRegion],
  );
  const save = useServerFn(saveBusiness);
  const remove = useServerFn(deleteBusiness);
  const move = useServerFn(moveRestaurant);
  const { categories } = useAppCategories();
  const { catalog } = useBusinessCategoryCatalog();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(blankBusiness);
  const businessQueryClient = useQueryClient();
  const [pickedCover, setPickedCover] = useState<PickedImage | null>(null);
  const [list, setList] = useState<BusinessListState>(() => lastBusinessList);
  const search = list.search;
  function changeList(next: BusinessListState) {
    lastBusinessList = next;
    setList(next);
  }
  // Kullanım sayıları (arama, WhatsApp, sipariş) yalnız kurucuya açıktır.
  const fetchUsage = useServerFn(getBusinessUsageCounts);
  const usageSort = isOwner && BUSINESS_SORTS.some((sort) => sort.id === list.sort && sort.usage);
  const usage = useQuery({
    queryKey: ["founder-business-usage"],
    queryFn: () => fetchUsage(),
    enabled: usageSort && view.kind === "list",
    staleTime: 60_000,
  });
  const sectorLabel = useCallback(
    (slug: string) => categories.find((item) => item.slug === slug)?.label ?? slug,
    [categories],
  );
  const editTarget =
    view.kind === "edit" ? (businesses.find((business) => business.id === view.id) ?? null) : null;
  const editTargetId = editTarget?.id ?? null;
  // Form görünüme göre doldurulur: düzenlemede seçili işletme, yenide boş form.
  // Yalnız açılan işletme değişince yeniden doldurulur; liste arka planda
  // tazelendiğinde (ör. fotoğraf seçip uygulamaya dönünce) yazılanlar silinmez.
  useEffect(() => {
    if (view.kind === "edit") {
      if (!editTarget) return;
      setEditingId(editTarget.id);
      setForm(businessToForm(editTarget));
      setPickedCover(null);
    } else if (view.kind === "create") {
      setEditingId(null);
      setForm(blankBusiness());
      setPickedCover(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.kind, editTargetId, blankBusiness]);
  const activeSector = form.sector;
  const visibleBusinessesBase = useMemo(
    () => sortBusinesses(filterBusinesses(businesses, list), list.sort, usage.data),
    [businesses, list, usage.data],
  );
  // Elle taşıma yalnızca arama, süzgeç ve başka sıralama YOKKEN anlamlı:
  // filtrelenmiş listede "bir üste" taşımak, ekranda görünmeyen işletmelerin
  // arasına düşerdi. O durumda oklar/sürükleme gizlenir; liste, sunucunun döndüğü etkin
  // sırayı yansıtır.
  const canReorder = search.trim().length === 0 && isFullShowcaseOrder(list);
  // Sürükleyip bıraktıktan sonra, sunucu kaydedip liste tazelenene kadar
  // sırayı burada gösteriyoruz; aksi hâlde eski sıraya kısa bir "geri sıçrama"
  // olurdu. `businesses` prop'u tazelenince (invalidate sonrası) temizlenir.
  const [dragOrder, setDragOrder] = useState<string[] | null>(null);
  useEffect(() => setDragOrder(null), [businesses]);
  const visibleBusinesses =
    dragOrder && canReorder
      ? (dragOrder
          .map((id) => visibleBusinessesBase.find((business) => business.id === id))
          .filter((business): business is BusinessRow => Boolean(business)) as BusinessRow[])
      : visibleBusinessesBase;
  // Bütün işletmeler değil, ekrana gelen kadarı çizilir; kaydırdıkça uzar.
  const businessRows = useIncremental(visibleBusinesses, 25, JSON.stringify(list));
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );
  const moveMutation = useMutation({
    mutationFn: (
      vars: { id: string; direction: "up" | "down" } | { id: string; toIndex: number },
    ) => move({ data: vars }),
    onSuccess: () => onDone(),
    onError: (error: Error) => {
      setDragOrder(null);
      toast.error(toPublicErrorMessage(error, "Sıra değiştirilemedi."));
    },
  });

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const order = dragOrder ?? visibleBusinesses.map((business) => business.id);
    const oldIndex = order.indexOf(String(active.id));
    const newIndex = order.indexOf(String(over.id));
    if (oldIndex === -1 || newIndex === -1) return;
    setDragOrder(arrayMove(order, oldIndex, newIndex));
    moveMutation.mutate({ id: String(active.id), toIndex: newIndex });
  }

  const saveMutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          ...(editingId ? { id: editingId } : {}),
          slug: form.slug,
          name: form.name,
          tagline: form.tagline || null,
          category: form.category || "Genel",
          sector: form.sector,
          cuisines: form.cuisines
            .split(",")
            .map((value) => value.trim())
            .filter(Boolean),
          delivery_minutes: Number(form.delivery_minutes),
          // Yerinde hizmette teslimat ücreti/min. sepet anlamsız; 0'a sabitlenir.
          delivery_fee: form.onsite_only ? 0 : Number(form.delivery_fee),
          min_order: form.onsite_only ? 0 : Number(form.min_order),
          onsite_only: form.onsite_only,
          // Bölge yöneticisi göndermez; sunucu da yalnız kurucudan kabul eder.
          ...(isOwner
            ? { is_featured: form.is_featured, whatsapp_order_alerts: form.whatsapp_order_alerts }
            : {}),
          cover_image_url: form.cover_image_url || null,
          coverImage: pickedCover
            ? {
                fileName: pickedCover.fileName,
                contentType: pickedCover.contentType,
                base64: pickedCover.base64,
              }
            : null,
          mobile_service: form.mobile_service,
          // İş yeri yoksa konum gönderilmez; sunucu da ayrıca temizler.
          address: form.mobile_service ? null : form.address.trim() || null,
          district: form.district.trim() || null,
          city: form.city.trim() || null,
          // Virgüllü yazılan koordinat burada NaN olmuyordu ama sessizce
          // atılıyordu: işletme konumsuz kaydediliyor, haritada çıkmıyordu.
          latitude: form.mobile_service ? null : parseDecimalInput(form.latitude),
          longitude: form.mobile_service ? null : parseDecimalInput(form.longitude),
          maps_url: form.mobile_service ? null : form.maps_url.trim() || null,
          contact_email: form.contact_email.trim(),
          contact_phone: form.contact_phone.trim(),
          contact_person: form.contact_person.trim(),
          is_active: form.is_active,
          opens_at: /^\d{2}:\d{2}$/.test(form.opens_at) ? form.opens_at : null,
          closes_at: /^\d{2}:\d{2}$/.test(form.closes_at) ? form.closes_at : null,
          is_open_manual: form.is_open_manual,
        },
      }),
    onSuccess: (result: { verificationSent?: boolean; emailVerified?: boolean }) => {
      toast.success(
        editingId
          ? result?.verificationSent
            ? "İşletme güncellendi, doğrulama kodu e-postaya gönderildi"
            : "İşletme ve giriş hesabı güncellendi"
          : result?.verificationSent
            ? "İşletme oluşturuldu, doğrulama kodu e-postaya gönderildi"
            : "İşletme ve giriş hesabı oluşturuldu",
      );
      setPickedCover(null);
      onDone();
      // Yeni işletme kaydedilince listeye dönülür; düzenlemede sayfada kalınır
      // (form, liste tazelenince kaydedilen değerlerle yeniden dolar).
      if (!editingId) {
        setForm(blankBusiness());
        onCloseForm();
      }
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  const publish = useServerFn(publishBusiness);
  const publishMutation = useMutation({
    mutationFn: (id: string) => publish({ data: { id } }),
    onMutate: async (id) => ({
      rollback: await optimisticUpdate(
        businessQueryClient,
        ["admin-data"],
        (
          current: { businesses?: Array<{ id: string; is_active?: boolean | null }> } | undefined,
        ) =>
          current?.businesses
            ? {
                ...current,
                businesses: patchRow(current.businesses, id, { is_active: true }) ?? [],
              }
            : current,
      ),
    }),
    onSuccess: () => {
      toast.success("İşletme yeniden yayında. Müşteriler görebilir.");
      onDone();
    },
    onError: (error: Error, _id, context) => {
      context?.rollback();
      toast.error(toPublicErrorMessage(error, "İşletme yayına alınamadı."));
    },
  });

  const [deleteTarget, setDeleteTarget] = useState<BusinessDeleteTarget | null>(null);
  const deleteMutation = useMutation({
    mutationFn: (input: { id: string; mode: "hide" | "permanent"; confirmName?: string }) =>
      remove({ data: input }),
    // Silinen işletme listeden hemen düşer (gizlenen pasif görünür); hata
    // olursa geri gelir.
    onMutate: async (input) => ({
      rollback: await optimisticUpdate(
        businessQueryClient,
        ["admin-data"],
        (
          current: { businesses?: Array<{ id: string; is_active?: boolean | null }> } | undefined,
        ) =>
          current?.businesses
            ? {
                ...current,
                businesses:
                  (input.mode === "permanent"
                    ? removeRow(current.businesses, input.id)
                    : patchRow(current.businesses, input.id, { is_active: false })) ?? [],
              }
            : current,
      ),
    }),
    onSuccess: (result: { softHidden?: boolean }) => {
      toast.success(
        result?.softHidden
          ? "İşletme yayından kaldırıldı. Müşteriler artık göremez; düzenle ekranından geri açabilirsiniz."
          : "İşletme kalıcı olarak silindi",
      );
      setDeleteTarget(null);
      onDone();
      if (view.kind === "edit") {
        // Kalıcı silindiyse sayfası kalmadı: listeye dön. Gizlendiyse formdaki
        // "Yayında" da kapansın; yoksa sonraki "Kaydet" işletmeyi yeniden açardı.
        if (result?.softHidden) setForm((prev) => ({ ...prev, is_active: false }));
        else onCloseForm();
      }
    },
    onError: (error: Error, _input, context) => {
      context?.rollback();
      toast.error(toPublicErrorMessage(error));
    },
  });

  return (
    <div className="space-y-4">
      <BusinessDeleteDialog
        target={deleteTarget}
        pending={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onHide={(id) => deleteMutation.mutate({ id, mode: "hide" })}
        onDeletePermanently={(id, confirmName) =>
          deleteMutation.mutate({ id, mode: "permanent", confirmName })
        }
      />
      {view.kind === "list" ? null : (
        <form
          className="mx-auto max-w-2xl space-y-3 rounded-3xl border border-border bg-card p-6"
          onSubmit={(event) => {
            event.preventDefault();
            if (!form.category.trim()) {
              toast.error("Kategori seçin. Yazıp listeden seçebilirsiniz.");
              return;
            }
            // "Kategori" alanı serbest metin: yazıp öneriye dokunulmazsa ana
            // kategori (sector) hiç belirlenmiyordu ve kayıt sessizce ilk
            // kategoriye (o an "Kafe") düşüyordu. Düzenlemede mevcut işletmenin
            // sector'ü zaten dolu geldiği için bu yalnız yeni kayıtları etkiler.
            if (!form.sector) {
              toast.error(
                "Ana kategori belirlenemedi: kategori alanında listeden bir öneri seçin.",
              );
              return;
            }
            saveMutation.mutate();
          }}
        >
          <p className="text-sm font-semibold">
            {editingId ? "İşletmeyi düzenle" : "Yeni işletme ekle"}
          </p>
          <Input
            placeholder="Ad"
            value={form.name}
            onChange={(event) => {
              const name = event.target.value;
              setForm((current) => ({
                ...current,
                name,
                slug:
                  editingId || current.slug !== slugify(current.name)
                    ? current.slug
                    : slugify(name),
              }));
            }}
            required
          />
          <Input
            placeholder="URL adı (ornek-isletme)"
            value={form.slug}
            onChange={(event) => setForm({ ...form, slug: slugify(event.target.value) })}
            required
          />
          <Textarea
            placeholder="Kısa tanıtım"
            value={form.tagline}
            onChange={(event) => setForm({ ...form, tagline: event.target.value })}
          />
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">
              Kategori (zorunlu) — yazın, listeden seçin
            </p>
            <CategorySearchField
              catalog={catalog}
              value={form.category}
              suggestSector={activeSector}
              required
              placeholder="Kategori ara: kasap, kuaför, oto yıkama…"
              onChange={(category) => setForm((current) => ({ ...current, category }))}
              onPick={(entry) =>
                setForm((current) => ({
                  ...current,
                  category: entry.name,
                  // Eşleşen ana kategori varsa o da seçilir; yoksa seçim aynen kalır.
                  sector:
                    resolveCatalogSector(
                      entry,
                      categories.map((item) => item.slug),
                    ) ?? current.sector,
                }))
              }
              sectorLabel={(entry) => {
                const slug = resolveCatalogSector(
                  entry,
                  categories.map((item) => item.slug),
                );
                return categories.find((item) => item.slug === slug)?.label ?? null;
              }}
            />
          </div>
          <Input
            placeholder="Etiketler (virgülle)"
            value={form.cuisines}
            onChange={(event) => setForm({ ...form, cuisines: event.target.value })}
          />
          <div className="flex items-center justify-between rounded-2xl border border-border p-3">
            <span className="text-sm">
              <span className="font-medium">Yerinde hizmet</span>
              <span className="block text-xs text-muted-foreground">
                Dışarıya sipariş/teslimat yapmıyor (oto yıkama, kuaför, usta vb.). Müşteriler bu
                işletmeden sipariş veremez.
              </span>
            </span>
            <Switch
              checked={form.onsite_only}
              onCheckedChange={(checked) =>
                setForm({
                  ...form,
                  onsite_only: checked,
                  ...(checked ? { delivery_fee: 0, min_order: 0 } : {}),
                })
              }
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Input
              type="number"
              min={0}
              placeholder="Süre (dk)"
              value={form.delivery_minutes}
              onChange={(event) =>
                setForm({ ...form, delivery_minutes: Number(event.target.value) })
              }
            />
            <Input
              type="number"
              min={0}
              step="0.01"
              placeholder="Teslimat"
              value={form.delivery_fee}
              onChange={(event) => setForm({ ...form, delivery_fee: Number(event.target.value) })}
              disabled={form.onsite_only}
            />
            <Input
              type="number"
              min={0}
              step="0.01"
              placeholder="Min. sepet"
              value={form.min_order}
              onChange={(event) => setForm({ ...form, min_order: Number(event.target.value) })}
              disabled={form.onsite_only}
            />
          </div>
          {/* İşletme kapak görseli: esnaf URL üretemediği için kurucu telefondan/
            galeriden doğrudan yükler. Seçilen görsel kaydetmede depoya yüklenir
            ve cover_image_url onunla değişir. Metin URL alanı gelişmiş seçenek. */}
          <div className="space-y-2 rounded-2xl border border-border p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium">İşletme kapak görseli</span>
              {(pickedCover || form.cover_image_url) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="rounded-full text-destructive"
                  onClick={() => {
                    setPickedCover(null);
                    setForm((current) => ({ ...current, cover_image_url: "" }));
                  }}
                >
                  <X className="size-4" /> Görseli kaldır
                </Button>
              )}
            </div>
            <BusinessCover
              name={form.name || "İşletme adı"}
              src={pickedCover?.previewUrl || form.cover_image_url}
              className="h-32 w-full rounded-xl border border-border"
            />
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border px-3 py-3 text-sm text-muted-foreground hover:bg-muted/40">
              <ImagePlus className="size-4" />
              {pickedCover ? "Farklı görsel seç" : "Telefondan/galeriden kapak görseli yükle"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/avif"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  readUploadImageFile(file, "cover")
                    .then((picked) => setPickedCover(picked))
                    .catch((error: Error) => toast.error(error.message));
                }}
              />
            </label>
            <Input
              placeholder="veya görsel adresi (https://…)"
              value={form.cover_image_url}
              onChange={(event) => setForm({ ...form, cover_image_url: event.target.value })}
              disabled={Boolean(pickedCover)}
            />
          </div>
          <div className="space-y-2 rounded-2xl border border-border p-3">
            <p className="text-xs font-medium text-muted-foreground">
              {isOwner
                ? "Konum (isteğe bağlı) — WhatsApp konum linki yol tarifinde Google Haritalar ile açılır"
                : "Konum — bölge zorunludur, diğer alanlar isteğe bağlı. WhatsApp konum linki yol tarifinde Google Haritalar ile açılır"}
            </p>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-muted/40 px-3 py-2.5">
              <input
                type="checkbox"
                className="mt-0.5 size-4 shrink-0 accent-primary"
                checked={form.mobile_service}
                onChange={(event) =>
                  setForm((current) => ({ ...current, mobile_service: event.target.checked }))
                }
              />
              <span className="text-sm">
                <span className="font-medium">İş yeri yok</span>
                <span className="block text-xs text-muted-foreground">
                  Adrese giderek hizmet veriyor (tesisatçı, usta, nakliye vb.). Konum ve açık adres
                  kaydedilmez; müşterilere “Adrese gelir” ve ilçe-şehir gösterilir, yol tarifi
                  çıkmaz.
                </span>
              </span>
            </label>
            {form.mobile_service ? null : (
              <Input
                placeholder="Açık adres (Mahalle, sokak, no)"
                value={form.address}
                onChange={(event) => setForm({ ...form, address: event.target.value })}
              />
            )}
            {isOwner ? (
              <div className="grid grid-cols-2 gap-2">
                <Input
                  placeholder="İlçe"
                  value={form.district}
                  onChange={(event) => setForm({ ...form, district: event.target.value })}
                />
                <Input
                  placeholder="İl"
                  value={form.city}
                  onChange={(event) => setForm({ ...form, city: event.target.value })}
                />
              </div>
            ) : (
              <div className="space-y-1">
                <select
                  value={String(findRegionIndex(regions, form.district, form.city))}
                  onChange={(event) => {
                    const region = regions[Number(event.target.value)];
                    if (!region) return;
                    setForm({
                      ...form,
                      district: titleCaseTr(region.district),
                      city: titleCaseTr(region.city),
                    });
                  }}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  aria-label="İşletmenin bölgesi"
                >
                  {regions.map((region, index) => (
                    <option key={`${region.district}-${region.city}`} value={String(index)}>
                      {titleCaseTr(region.district)}, {titleCaseTr(region.city)}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">
                  İşletme yalnızca yetkili olduğunuz bölgeye eklenebilir.
                </p>
              </div>
            )}
            {form.mobile_service ? null : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    placeholder={LATITUDE_FIELD_PLACEHOLDER}
                    value={form.latitude}
                    onChange={(event) => setForm({ ...form, latitude: event.target.value })}
                  />
                  <Input
                    placeholder={LONGITUDE_FIELD_PLACEHOLDER}
                    value={form.longitude}
                    onChange={(event) => setForm({ ...form, longitude: event.target.value })}
                  />
                </div>
                <Input
                  placeholder="WhatsApp konum veya Google Maps bağlantısı (https://maps…)"
                  value={form.maps_url}
                  onChange={(event) => setForm({ ...form, maps_url: event.target.value })}
                />
              </>
            )}
          </div>
          <div className="space-y-2 rounded-2xl border border-border p-3">
            <p className="text-xs font-medium text-muted-foreground">
              İletişim — kayıtta bu e-postaya 6 haneli doğrulama kodu gönderilir; kod doğrulanmadan
              işletme vitrinde aktif olmaz
            </p>
            <Input
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="İşletme e-postası (ornek@isletme.com)"
              value={form.contact_email}
              onChange={(event) => setForm({ ...form, contact_email: event.target.value })}
              required
            />
            <Input
              type="tel"
              inputMode="tel"
              placeholder="İşletme telefonu (05xx xxx xx xx)"
              value={form.contact_phone}
              onChange={(event) => setForm({ ...form, contact_phone: event.target.value })}
              aria-invalid={form.contact_phone.trim() !== "" && !normalizePhone(form.contact_phone)}
              required
            />
            {form.contact_phone.trim() !== "" && !normalizePhone(form.contact_phone) ? (
              <p className="px-1 text-xs text-destructive" data-testid="business-phone-error">
                {PHONE_FORMAT_MESSAGE}
              </p>
            ) : null}
            <Input
              placeholder="Yetkili ad soyad (kişisel isim)"
              autoComplete="name"
              value={form.contact_person}
              onChange={(event) => setForm({ ...form, contact_person: event.target.value })}
              required
            />
            <p className="text-xs text-muted-foreground">
              İşletme adı ayrı bir alandır; buraya işletmeyi yöneten kişinin ad soyadını yazın.
            </p>
          </div>
          <div className="flex items-center justify-between rounded-2xl border border-border p-3">
            <span className="text-sm">Yayında</span>
            <Switch
              checked={form.is_active}
              onCheckedChange={(checked) => setForm({ ...form, is_active: checked })}
            />
          </div>
          {isOwner ? (
            <div className="flex items-center justify-between rounded-2xl border border-border p-3">
              <span className="text-sm">
                <span className="font-medium">Öne çıkar</span>
                <span className="block text-xs text-muted-foreground">
                  Ana sayfanın üstündeki "Öne çıkanlar" şeridinde gösterilir. Kapak görseli olan
                  işletmede iyi görünür.
                </span>
              </span>
              <Switch
                data-testid="business-featured-switch"
                checked={form.is_featured}
                onCheckedChange={(checked) => setForm({ ...form, is_featured: checked })}
              />
            </div>
          ) : null}
          {/* 0850 hattı pasifken (PLATFORM_WHATSAPP_ACTIVE) bildirim ayarı gösterilmez. */}
          {isOwner && PLATFORM_WHATSAPP_ACTIVE ? (
            <div className="flex items-center justify-between rounded-2xl border border-border p-3">
              <span className="text-sm">
                <span className="font-medium">0850'den sipariş bildirimi</span>
                <span className="block text-xs text-muted-foreground">
                  Siparişler artık müşterinin WhatsApp'ından doğrudan işletmenin cep numarasına
                  gidiyor; bunun için bu ayar gerekmez. Ayar yalnız uygulamada oluşan siparişlerde
                  (eski uygulama sürümü) SüperCep hesabından bildirim gönderir.
                </span>
              </span>
              <Switch
                data-testid="business-whatsapp-switch"
                checked={form.whatsapp_order_alerts}
                onCheckedChange={(checked) => setForm({ ...form, whatsapp_order_alerts: checked })}
              />
            </div>
          ) : null}
          {isOwner &&
          PLATFORM_WHATSAPP_ACTIVE &&
          form.whatsapp_order_alerts &&
          !isTurkishMobile(form.contact_phone) ? (
            <p
              className="-mt-2 px-1 text-xs text-destructive"
              data-testid="business-whatsapp-mobile"
            >
              {WHATSAPP_MOBILE_MESSAGE}
            </p>
          ) : null}
          {isOwner && editTarget ? (
            <BusinessPhoneVerificationRow
              restaurantId={editTarget.id}
              contactPhone={editTarget.contact_phone ?? ""}
              verifiedNumber={editTarget.phone_verified_number ?? null}
              onChanged={() =>
                void businessQueryClient.invalidateQueries({ queryKey: ["admin-data"] })
              }
            />
          ) : null}
          {editTarget ? (
            <SellerIdentityCard variant="founder" restaurantId={editTarget.id} />
          ) : null}
          <div className="space-y-3 rounded-2xl border border-border p-3">
            <p className="text-xs font-medium text-muted-foreground">
              Çalışma saatleri — boş bırakılırsa 24 saat açık kabul edilir
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Açılış</Label>
                <Input
                  type="time"
                  value={form.opens_at}
                  onChange={(event) => setForm({ ...form, opens_at: event.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Kapanış</Label>
                <Input
                  type="time"
                  value={form.closes_at}
                  onChange={(event) => setForm({ ...form, closes_at: event.target.value })}
                />
              </div>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm">Şu an sipariş alıyor</span>
              <Switch
                checked={form.is_open_manual}
                onCheckedChange={(checked) => setForm({ ...form, is_open_manual: checked })}
              />
            </div>
          </div>
          <div className="flex gap-2">
            <Button type="submit" className="rounded-full" disabled={saveMutation.isPending}>
              <Plus className="size-4" /> {editingId ? "Kaydet" : "Ekle"}
            </Button>
            {view.kind === "create" ? (
              <Button type="button" variant="ghost" className="rounded-full" onClick={onCloseForm}>
                Vazgeç
              </Button>
            ) : null}
          </div>
          {/*
            Silme işletme sayfasında da var. YAŞANDI: işletmeye dokununca kendi
            sayfası açılır oldu (Bilgiler sekmesi), çöp kutusu yalnız listede
            kaldı; "işletme silinemiyor" sanıldı.
          */}
          {view.kind === "edit" && editTarget ? (
            <div
              className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/30 p-3"
              data-testid="business-danger-zone"
            >
              <span className="text-sm">
                <span className="font-medium">
                  {editTarget.is_active ? "Yayından kaldır" : "Kalıcı olarak sil"}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {editTarget.is_active
                    ? "Müşteriler artık göremez; her şey yerinde kalır, geri açılabilir."
                    : "İşletme gizli. Kalıcı silme geri alınamaz; adını yazarak onaylanır."}
                </span>
              </span>
              <Button
                type="button"
                variant="outline"
                className="rounded-full border-destructive/40 text-destructive"
                onClick={() =>
                  setDeleteTarget({
                    id: editTarget.id,
                    name: editTarget.name,
                    is_active: editTarget.is_active,
                  })
                }
              >
                <Trash2 className="size-4" />
                {editTarget.is_active ? "Yayından kaldır" : "Kalıcı olarak sil"}
              </Button>
            </div>
          ) : null}
        </form>
      )}

      {view.kind !== "list" ? null : (
        <div className="flex flex-col gap-3">
          <Button type="button" className="self-start rounded-full" onClick={onCreate}>
            <Plus className="size-4" /> Yeni işletme
          </Button>
          <BusinessListFilters
            businesses={businesses}
            state={list}
            onChange={changeList}
            resultCount={visibleBusinesses.length}
            sectorLabel={sectorLabel}
            showUsageSorts={isOwner}
          />
          {usageSort ? (
            <p className="text-xs text-muted-foreground">
              {usage.isError
                ? "Kullanım sayıları yüklenemedi; liste ada göre dizildi."
                : usage.isLoading
                  ? "Kullanım sayıları yükleniyor…"
                  : "Kullanım: Ara ve WhatsApp dokunuşları ile iptal edilmeyen siparişler (11 Aralık 2026'dan beri)."}
            </p>
          ) : null}
          <div className="overflow-hidden rounded-3xl border border-border bg-card">
            {businesses.length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">
                {loading ? "İşletmeler yükleniyor…" : "Kayıtlı işletme yok."}
              </p>
            ) : visibleBusinesses.length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">
                Bu arama ve filtrelerle eşleşen işletme yok. Bir filtreyi kaldırmayı deneyin.
              </p>
            ) : (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <SortableContext
                  items={businessRows.shown.map((business) => business.id)}
                  strategy={verticalListSortingStrategy}
                >
                  {businessRows.shown.map((business, index) => (
                    <SortableBusinessRow key={business.id} id={business.id} disabled={!canReorder}>
                      {({ attributes, listeners }) => (
                        <>
                          <div className="flex min-w-0 items-center gap-2">
                            {canReorder ? (
                              <>
                                <button
                                  type="button"
                                  className="touch-none cursor-grab rounded-full p-1 text-muted-foreground active:cursor-grabbing"
                                  aria-label="Basılı tutup sürükleyerek sırala"
                                  {...attributes}
                                  {...listeners}
                                >
                                  <GripVertical className="size-4" />
                                </button>
                                <div className="flex flex-col">
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="size-6 rounded-full"
                                    aria-label="Yukarı taşı"
                                    disabled={index === 0 || moveMutation.isPending}
                                    onClick={() =>
                                      moveMutation.mutate({ id: business.id, direction: "up" })
                                    }
                                  >
                                    <ArrowUp className="size-4" />
                                  </Button>
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="size-6 rounded-full"
                                    aria-label="Aşağı taşı"
                                    disabled={
                                      index === visibleBusinesses.length - 1 ||
                                      moveMutation.isPending
                                    }
                                    onClick={() =>
                                      moveMutation.mutate({ id: business.id, direction: "down" })
                                    }
                                  >
                                    <ArrowDown className="size-4" />
                                  </Button>
                                </div>
                              </>
                            ) : null}
                            <button
                              type="button"
                              className="min-w-0 text-left"
                              onClick={() => onOpen(business.id)}
                            >
                              <p className="truncate font-medium">
                                {business.name}
                                {business.is_active ? null : (
                                  <span className="ml-2 text-xs text-muted-foreground">
                                    (gizli)
                                  </span>
                                )}
                                {business.is_featured ? (
                                  <span className="ml-2 rounded-full bg-accent/20 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                                    Öne çıkan
                                  </span>
                                ) : null}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {business.category} · /{business.slug}
                                {business.mobile_service ? " · Adrese gelir (iş yeri yok)" : ""}
                                {business.onsite_only ? " · Yerinde hizmet (sipariş yok)" : ""}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {[business.district, business.city]
                                  .filter((part): part is string => Boolean(part?.trim()))
                                  .map(titleCaseTr)
                                  .join(", ")}
                                {(list.sort === "en-yeni" || list.sort === "en-eski") &&
                                business.created_at
                                  ? ` · Eklendi: ${formatDateTime(business.created_at)}`
                                  : ""}
                                {usageSort && usage.data
                                  ? ` · ${usage.data[business.id] ?? 0} kullanım`
                                  : ""}
                              </p>
                            </button>
                          </div>
                          <div className="flex gap-1">
                            {business.is_active ? null : (
                              <Button
                                variant="outline"
                                className="rounded-full"
                                aria-label={`${business.name} işletmesini yayına al`}
                                disabled={publishMutation.isPending}
                                onClick={() => publishMutation.mutate(business.id)}
                              >
                                <Eye className="size-4" /> Yayına al
                              </Button>
                            )}
                            <Button
                              size="icon"
                              variant="outline"
                              className="rounded-full"
                              aria-label={`${business.name} sayfasını aç`}
                              onClick={() => onOpen(business.id)}
                            >
                              <Pencil className="size-4" />
                            </Button>
                            <Button
                              size="icon"
                              variant="outline"
                              className="rounded-full"
                              aria-label={
                                business.is_active ? "Yayından kaldır" : "Kalıcı olarak sil"
                              }
                              onClick={() =>
                                setDeleteTarget({
                                  id: business.id,
                                  name: business.name,
                                  is_active: business.is_active,
                                })
                              }
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                        </>
                      )}
                    </SortableBusinessRow>
                  ))}
                </SortableContext>
              </DndContext>
            )}
          </div>
          {businessRows.hasMore ? (
            <LoadMore step={businessRows.shown.length} onMore={businessRows.showMore} />
          ) : null}
        </div>
      )}
    </div>
  );
}

/**
 * İşletme satırını sürüklenebilir yapar. Basılı tutma gecikmesi (bkz.
 * `sensors` — 250ms) sayesinde normal dokunma/kaydırma ile çakışmaz; sadece
 * tutamaç (`GripVertical`) basılı tutulunca sürükleme başlar.
 */
function SortableBusinessRow({
  id,
  disabled,
  children,
}: {
  id: string;
  disabled: boolean;
  children: (handle: {
    attributes: ReturnType<typeof useSortable>["attributes"];
    listeners: ReturnType<typeof useSortable>["listeners"];
  }) => ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled,
  });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex flex-wrap items-center justify-between gap-3 border-b border-border/60 p-4 last:border-0 ${
        isDragging ? "relative z-10 bg-card shadow-lifted" : ""
      }`}
    >
      {children({ attributes, listeners })}
    </div>
  );
}

/**
 * İşletme sayfası: listede bir işletmeye dokununca açılır. Bilgiler, menü,
 * ürünler, toplu ürün ve bildirim bağlantısı aynı işletme için alt sekmelerde;
 * eskiden her sekmede işletmeyi yeniden seçmek gerekiyordu. Bölge yöneticisi
 * yalnız kendi bölgesindeki işletmeleri listede görür; başka bir işletmenin
 * kimliği adrese yazılsa da "bulunamadı" çıkar, sunucu da ayrıca denetler.
 */
function BusinessDetail({
  businessId,
  tab,
  businesses,
  loading,
  onTab,
  onBack,
  children,
}: {
  businessId: string;
  tab: FounderBusinessTab;
  businesses: BusinessRow[];
  loading: boolean;
  onTab: (tab: FounderBusinessTab) => void;
  onBack: () => void;
  children: (tab: FounderBusinessTab) => ReactNode;
}) {
  const business = businesses.find((item) => item.id === businessId) ?? null;
  const back = (
    <button
      type="button"
      onClick={onBack}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-sm text-muted-foreground transition hover:text-foreground"
    >
      <ArrowLeft className="size-4" /> İşletmeler
    </button>
  );
  if (!business) {
    return (
      <div className="space-y-3">
        {back}
        <p className="text-sm text-muted-foreground">
          {loading
            ? "İşletme yükleniyor…"
            : "İşletme bulunamadı. Silinmiş ya da yetkiniz dışında olabilir."}
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-4" data-testid="founder-business-detail">
      <div className="flex flex-wrap items-center gap-2">
        {back}
        <h2 className="min-w-0 flex-1 truncate text-xl">
          {business.name}
          {business.is_active ? null : (
            <span className="ml-2 text-sm font-normal text-muted-foreground">(gizli)</span>
          )}
        </h2>
        <Link
          to="/restoran/$slug"
          params={{ slug: business.slug }}
          target="_blank"
          className="inline-flex items-center gap-1 text-sm text-primary underline-offset-4 hover:underline"
        >
          Sayfayı gör <ExternalLink className="size-3.5" />
        </Link>
      </div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="tablist">
        {FOUNDER_BUSINESS_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            data-testid={`founder-business-tab-${item.id}`}
            onClick={() => onTab(item.id)}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm transition ${
              tab === item.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
      {/* Alt sekme değişince içerik yeniden kurulur; başka işletmeye geçişte form karışmaz. */}
      <div key={`${business.id}:${tab}`}>{children(tab)}</div>
    </div>
  );
}

/**
 * Panel hesabı: işletme paneline hangi hesapların bağlı olduğu ve sahibin
 * hesabını bağlayacak kod. Sipariş bildirimi buradan değil, Bilgiler
 * sekmesindeki "WhatsApp'tan sipariş bildirimi" ayarından yönetilir.
 */
function VendorAccountLinkPanel({ restaurantId }: { restaurantId: string }) {
  return (
    <div className="space-y-4 rounded-3xl border border-border bg-card p-5">
      <div>
        <p className="font-semibold">Panel hesabı</p>
        <p className="mt-1 text-sm text-muted-foreground">
          İşletme paneline erişen hesapları görün; sahibin uygulamada kullandığı hesabı bir kodla
          işletmeye bağlayın.
        </p>
      </div>
      <VendorPairingPanel restaurantId={restaurantId} />
    </div>
  );
}

/** İşletme sayfasının "Toplu ürün" sekmesi: market listesi aktarımı ve eşitleme anahtarı. */
function BulkProductPanel({ restaurantId }: { restaurantId: string }) {
  return (
    <div className="space-y-4">
      <ProductImportPanel restaurantId={restaurantId} />
      <SyncTokenPanel restaurantId={restaurantId} />
    </div>
  );
}

/** Seçilen işletmenin menü kategori + ürün kataloğunu çeker (tüm katalog değil). */
function useBusinessCatalog(restaurantId: string) {
  const fetchCatalog = useServerFn(listBusinessCatalog);
  return useQuery({
    queryKey: ["business-catalog", restaurantId],
    queryFn: () => fetchCatalog({ data: { restaurantId } }),
    enabled: Boolean(restaurantId),
  });
}

function MenuCategoryPanel({ restaurantId, onDone }: { restaurantId: string; onDone: () => void }) {
  const save = useServerFn(saveMenuCategory);
  const remove = useServerFn(deleteMenuCategory);
  const [form, setForm] = useState({ restaurant_id: restaurantId, name: "", position: 0 });
  useEffect(() => {
    setForm((current) => ({ ...current, restaurant_id: restaurantId }));
  }, [restaurantId]);
  const catalog = useBusinessCatalog(form.restaurant_id);
  const categories = catalog.data?.categories ?? [];

  const saveMutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          restaurant_id: form.restaurant_id,
          name: form.name,
          position: Number(form.position),
        },
      }),
    onSuccess: () => {
      toast.success("Kategori kaydedildi");
      setForm({ restaurant_id: form.restaurant_id, name: "", position: 0 });
      onDone();
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => {
      toast.success("Kategori silindi");
      onDone();
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
      <form
        className="space-y-3 rounded-3xl border border-border bg-card p-6"
        onSubmit={(event) => {
          event.preventDefault();
          saveMutation.mutate();
        }}
      >
        <p className="text-sm font-semibold">Yeni menü kategorisi</p>
        <Input
          placeholder="Kategori adı"
          value={form.name}
          onChange={(event) => setForm({ ...form, name: event.target.value })}
          required
        />
        <Input
          type="number"
          min={0}
          placeholder="Sıra"
          value={form.position}
          onChange={(event) => setForm({ ...form, position: Number(event.target.value) })}
        />
        <Button type="submit" className="rounded-full" disabled={saveMutation.isPending}>
          <Plus className="size-4" /> Ekle
        </Button>
      </form>

      <div className="overflow-hidden rounded-3xl border border-border bg-card">
        {!form.restaurant_id ? (
          <p className="p-6 text-sm text-muted-foreground">
            Kategorileri görmek için önce bir işletme seçin.
          </p>
        ) : catalog.isError ? (
          <p className="p-6 text-sm text-muted-foreground">Kategoriler yüklenemedi.</p>
        ) : catalog.isLoading ? (
          <p className="p-6 text-sm text-muted-foreground">Yükleniyor…</p>
        ) : categories.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">Bu işletmenin kategorisi yok.</p>
        ) : (
          categories.map((category) => (
            <div
              key={category.id}
              className="flex items-center justify-between gap-3 border-b border-border/60 p-4 last:border-0"
            >
              <div>
                <p className="font-medium">{category.name}</p>
                <p className="text-xs text-muted-foreground">sıra {category.position}</p>
              </div>
              <Button
                size="icon"
                variant="outline"
                className="rounded-full"
                aria-label="Sil"
                onClick={() => deleteMutation.mutate(category.id)}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

const emptyItem = {
  restaurant_id: "",
  category_id: "",
  name: "",
  description: "",
  price: 0,
  image_url: "",
  is_popular: false,
  is_available: true,
  stock_quantity: 100,
};

// Kurucunun işletme adına yüklediği görsel (ürün fotoğrafı veya işletme kapak
// görseli); sunucudaki uploadedImageSchema ile aynı türler ve boyut sınırı (~4MB).
const UPLOAD_IMAGE_TYPES = ["image/png", "image/jpeg", "image/jpg", "image/webp", "image/avif"];
const UPLOAD_IMAGE_MAX_BYTES = 4 * 1024 * 1024;

type PickedImage = { fileName: string; contentType: string; base64: string; previewUrl: string };

/** Görsel gösterileceği yere göre küçültülüp okunur (kapak 1200, ürün 1000
 * piksel; bkz. MEDIA_MAX_DIMENSION). Boyut sınırı küçültmeden SONRA
 * denetlenir: telefonun büyük fotoğrafı da küçülünce sığar. */
async function readUploadImageFile(picked: File, use: MediaUse): Promise<PickedImage> {
  if (!UPLOAD_IMAGE_TYPES.includes(picked.type)) {
    throw new Error("Yalnızca PNG, JPG, WEBP veya AVIF yükleyebilirsiniz.");
  }
  const file = await shrinkFileForUse(picked, use);
  if (file.size > UPLOAD_IMAGE_MAX_BYTES) {
    throw new Error("Görsel 4 MB'tan küçük olmalı.");
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      const base64 = result.includes(",") ? result.slice(result.indexOf(",") + 1) : "";
      if (!base64) {
        reject(new Error("Görsel okunamadı, tekrar deneyin."));
        return;
      }
      resolve({ fileName: file.name, contentType: file.type, base64, previewUrl: result });
    };
    reader.onerror = () => reject(new Error("Görsel okunamadı, tekrar deneyin."));
    reader.readAsDataURL(file);
  });
}

function MenuItemPanel({ restaurantId, onDone }: { restaurantId: string; onDone: () => void }) {
  const save = useServerFn(saveMenuItem);
  const remove = useServerFn(deleteMenuItem);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pickedImage, setPickedImage] = useState<PickedImage | null>(null);
  const [form, setForm] = useState({ ...emptyItem, restaurant_id: restaurantId });
  useEffect(() => {
    setEditingId(null);
    setForm({ ...emptyItem, restaurant_id: restaurantId });
  }, [restaurantId]);
  const catalog = useBusinessCatalog(form.restaurant_id);
  const categories = catalog.data?.categories ?? [];
  const items = catalog.data?.items ?? [];
  // Formdaki her tuş vuruşunda yeniden gruplamamak için: 5.000 ürünlü bir
  // markette bu döngü her karakterde dönerse yazma hissediliyor şekilde takılır.
  const productGroups = useMemo(
    () => groupByCategory(catalog.data?.items ?? [], catalog.data?.categories ?? []),
    [catalog.data],
  );

  const saveMutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          ...(editingId ? { id: editingId } : {}),
          restaurant_id: form.restaurant_id,
          category_id: form.category_id || null,
          name: form.name,
          description: form.description || null,
          price: Number(form.price),
          image_url: form.image_url || null,
          image: pickedImage
            ? {
                fileName: pickedImage.fileName,
                contentType: pickedImage.contentType,
                base64: pickedImage.base64,
              }
            : null,
          is_popular: form.is_popular,
          is_available: form.is_available,
          stock_quantity: Number(form.stock_quantity),
        },
      }),
    onSuccess: () => {
      toast.success(editingId ? "Ürün güncellendi" : "Ürün eklendi");
      setEditingId(null);
      setForm({ ...emptyItem, restaurant_id: form.restaurant_id });
      setPickedImage(null);
      onDone();
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => {
      toast.success("Ürün silindi");
      onDone();
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
      <form
        className="space-y-3 rounded-3xl border border-border bg-card p-6"
        onSubmit={(event) => {
          event.preventDefault();
          saveMutation.mutate();
        }}
      >
        <p className="text-sm font-semibold">{editingId ? "Ürünü düzenle" : "Yeni ürün"}</p>
        <select
          value={form.category_id}
          onChange={(event) => setForm({ ...form, category_id: event.target.value })}
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">Kategori (opsiyonel)</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
        <Input
          placeholder="Ürün adı"
          value={form.name}
          onChange={(event) => setForm({ ...form, name: event.target.value })}
          required
        />
        <Textarea
          placeholder="Açıklama"
          value={form.description}
          onChange={(event) => setForm({ ...form, description: event.target.value })}
        />
        <Input
          type="number"
          min={0}
          step="0.01"
          placeholder="Fiyat"
          value={form.price}
          onChange={(event) => setForm({ ...form, price: Number(event.target.value) })}
        />
        {/* Ürün fotoğrafı: esnaf URL üretemediği için kurucu telefondan/galeriden
            doğrudan yükler. Bir fotoğraf seçilince kaydetmede depoya yüklenir ve
            image_url onunla değişir. Metin URL alanı gelişmiş seçenek olarak durur. */}
        <div className="space-y-2 rounded-2xl border border-border p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium">Ürün fotoğrafı</span>
            {(pickedImage || form.image_url) && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="rounded-full text-destructive"
                onClick={() => {
                  setPickedImage(null);
                  setForm((current) => ({ ...current, image_url: "" }));
                }}
              >
                <X className="size-4" /> Görseli kaldır
              </Button>
            )}
          </div>
          {(pickedImage?.previewUrl || form.image_url) && (
            <img
              src={pickedImage?.previewUrl || form.image_url}
              alt="Ürün önizleme"
              className="h-32 w-full rounded-xl border border-border object-cover"
            />
          )}
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border px-3 py-3 text-sm text-muted-foreground hover:bg-muted/40">
            <ImagePlus className="size-4" />
            {pickedImage ? "Farklı fotoğraf seç" : "Telefondan/galeriden fotoğraf yükle"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/avif"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                readUploadImageFile(file, "product")
                  .then((picked) => setPickedImage(picked))
                  .catch((error: Error) => toast.error(error.message));
              }}
            />
          </label>
          <Input
            placeholder="veya görsel adresi (https://…)"
            value={form.image_url}
            onChange={(event) => setForm({ ...form, image_url: event.target.value })}
            disabled={Boolean(pickedImage)}
          />
        </div>
        <Input
          type="number"
          min={0}
          placeholder="Stok adedi"
          value={form.stock_quantity}
          onChange={(event) => setForm({ ...form, stock_quantity: Number(event.target.value) })}
        />
        <div className="flex items-center justify-between rounded-2xl border border-border p-3">
          <span className="text-sm">Öne çıkan</span>
          <Switch
            checked={form.is_popular}
            onCheckedChange={(checked) => setForm({ ...form, is_popular: checked })}
          />
        </div>
        <div className="flex items-center justify-between rounded-2xl border border-border p-3">
          <span className="text-sm">Satışta</span>
          <Switch
            checked={form.is_available}
            onCheckedChange={(checked) => setForm({ ...form, is_available: checked })}
          />
        </div>
        <div className="flex gap-2">
          <Button type="submit" className="rounded-full" disabled={saveMutation.isPending}>
            <Plus className="size-4" /> {editingId ? "Kaydet" : "Ekle"}
          </Button>
          {editingId ? (
            <Button
              type="button"
              variant="ghost"
              className="rounded-full"
              onClick={() => {
                setEditingId(null);
                setForm({ ...emptyItem, restaurant_id: restaurantId });
                setPickedImage(null);
              }}
            >
              Vazgeç
            </Button>
          ) : null}
        </div>
      </form>

      <div className="max-h-[36rem] overflow-y-auto rounded-3xl border border-border bg-card">
        {!form.restaurant_id ? (
          <p className="p-6 text-sm text-muted-foreground">
            Ürünleri görmek için önce bir işletme seçin.
          </p>
        ) : catalog.isError ? (
          <p className="p-6 text-sm text-muted-foreground">Ürünler yüklenemedi.</p>
        ) : catalog.isLoading ? (
          <p className="p-6 text-sm text-muted-foreground">Yükleniyor…</p>
        ) : items.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">Bu işletmenin ürünü yok.</p>
        ) : (
          <CategoryAccordion
            className="p-3"
            groups={productGroups}
            itemKey={(item) => item.id}
            itemsClassName="divide-y divide-border/60"
            renderItem={(item) => (
              <div className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="whitespace-normal font-medium [overflow-wrap:anywhere]">
                    {item.name}
                  </p>
                  <p className="text-xs text-muted-foreground">{formatPrice(Number(item.price))}</p>
                </div>
                <div className="flex gap-1">
                  <Button
                    size="icon"
                    variant="outline"
                    className="rounded-full"
                    aria-label="Düzenle"
                    onClick={() => {
                      setEditingId(item.id);
                      setPickedImage(null);
                      setForm({
                        restaurant_id: item.restaurant_id,
                        category_id: item.category_id ?? "",
                        name: item.name,
                        description: item.description ?? "",
                        price: Number(item.price),
                        image_url: item.image_url ?? "",
                        is_popular: item.is_popular,
                        is_available: item.is_available,
                        stock_quantity: item.stock_quantity ?? 0,
                      });
                    }}
                  >
                    <Pencil className="size-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="outline"
                    className="rounded-full"
                    aria-label="Sil"
                    onClick={() => deleteMutation.mutate(item.id)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            )}
          />
        )}
      </div>
    </div>
  );
}

type UserRow = {
  id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  created_at: string;
  roles: string[];
  vendorRestaurantId: string | null;
};

function UserPanel({
  users,
  loading,
  businesses,
  onDone,
  onGrantRegion,
}: {
  users: UserRow[];
  loading: boolean;
  businesses: { id: string; name: string }[];
  onDone: () => void;
  /** Bölge yetkisi formunu bu kullanıcı seçili olarak açar. */
  onGrantRegion: (userId: string) => void;
}) {
  const setRole = useServerFn(setUserRole);
  const removeUser = useServerFn(deleteUser);
  const createUser = useServerFn(createStaffUser);
  const assignVendor = useServerFn(setVendorAssignment);
  const usersQueryClient = useQueryClient();
  const [userSearch, setUserSearch] = useState("");
  const foundUsers = useMemo(() => {
    const words = foldRegionName(userSearch).split(" ").filter(Boolean);
    if (words.length === 0) return users;
    return users.filter((user) => {
      const text = foldRegionName(`${user.email} ${user.full_name ?? ""} ${user.phone ?? ""}`);
      return words.every((word) => text.includes(word));
    });
  }, [users, userSearch]);
  // Bütün kullanıcılar değil, ekrana gelen kadarı çizilir.
  const userRows = useIncremental(foundUsers, 25, userSearch);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRoleValue] = useState<"founder" | "admin" | "user" | "vendor">("user");
  const [verifyEmail, setVerifyEmail] = useState(true);

  const roleMutation = useMutation({
    mutationFn: (input: {
      userId: string;
      role: "admin" | "founder" | "user" | "vendor";
      grant: boolean;
    }) => setRole({ data: input }),
    // Yetki değişikliği listede hemen görünür; hata olursa geri alınır.
    onMutate: async (input) => ({
      rollback: await optimisticUpdate(
        usersQueryClient,
        ["admin-users"],
        (rows: UserRow[] | undefined) =>
          rows?.map((row) =>
            row.id !== input.userId
              ? row
              : {
                  ...row,
                  roles: input.grant
                    ? [...new Set([...row.roles, input.role])]
                    : row.roles.filter((role) => role !== input.role),
                },
          ),
      ),
    }),
    onSuccess: () => {
      toast.success("Yetkiler güncellendi");
      onDone();
    },
    onError: (error: Error, _input, context) => {
      context?.rollback();
      toast.error(toPublicErrorMessage(error));
    },
  });

  const assignMutation = useMutation({
    mutationFn: (input: { userId: string; restaurantId: string | null }) =>
      assignVendor({ data: input }),
    onSuccess: () => {
      toast.success("İşletme ataması güncellendi");
      onDone();
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  const deleteMutation = useMutation({
    mutationFn: (userId: string) => removeUser({ data: { userId } }),
    // Silinen kullanıcı listeden hemen düşer; hata olursa geri gelir.
    onMutate: async (userId) => ({
      rollback: await optimisticUpdate(
        usersQueryClient,
        ["admin-users"],
        (rows: UserRow[] | undefined) => removeRow(rows, userId),
      ),
    }),
    onSuccess: () => {
      toast.success("Kullanıcı silindi");
      onDone();
    },
    onError: (error: Error, _userId, context) => {
      context?.rollback();
      toast.error(toPublicErrorMessage(error));
    },
  });

  const createMutation = useMutation({
    mutationFn: () => createUser({ data: { email, password, phone, fullName, role, verifyEmail } }),
    onSuccess: (result: { verificationSent?: boolean }) => {
      toast.success(
        result?.verificationSent
          ? "Hesap oluşturuldu, doğrulama kodu e-postaya gönderildi"
          : "Yetkili hesap oluşturuldu",
      );
      setEmail("");
      setPassword("");
      setPhone("");
      setFullName("");
      onDone();
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  return (
    <div className="space-y-4">
      <form
        className="rounded-3xl border border-border bg-card p-6"
        onSubmit={(event) => {
          event.preventDefault();
          createMutation.mutate();
        }}
      >
        <h2 className="text-xl">Yetkili kullanıcı ekle</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          E-posta ve telefon numarası zorunludur. E-posta doğrulama açıkken hesaba müşteri
          girişindeki ile aynı tek kullanımlık kod gönderilir ve hesap kod doğrulanana kadar onaysız
          kalır. Telefon numarası profile kaydedilir ve işlem denetim kaydına yazılır.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="staff-email">E-posta</Label>
            <Input
              id="staff-email"
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="rounded-xl"
            />
            <p className="text-xs text-muted-foreground">
              Giriş ve doğrulama kodları bu adrese gönderilir.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="staff-phone">Telefon numarası</Label>
            <Input
              id="staff-phone"
              type="tel"
              inputMode="tel"
              placeholder="05xx xxx xx xx"
              required
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              className="rounded-xl"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="staff-name">Ad soyad / işletme yetkilisi</Label>
            <Input
              id="staff-name"
              required
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              className="rounded-xl"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="staff-password">Geçici şifre</Label>
            <Input
              id="staff-password"
              type="text"
              minLength={8}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="rounded-xl"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="staff-role">Rol</Label>
            <select
              id="staff-role"
              value={role}
              onChange={(event) =>
                setRoleValue(event.target.value as "founder" | "admin" | "user" | "vendor")
              }
              className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="user">Kullanıcı</option>
              <option value="vendor">İşletme</option>
              <option value="founder">Kurucu (sizinle aynı tam yetki)</option>
            </select>
          </div>
        </div>
        {role === "user" ? (
          <p className="mt-3 text-xs text-muted-foreground">
            Yönetici yapmak için hesabı oluşturduktan sonra aşağıdaki listeden "Bölge yetkisi ver"
            deyin. Yönetici yalnız verdiğiniz bölgeyi görür.
          </p>
        ) : null}
        {role === "founder" ? (
          <p className="mt-3 text-xs text-destructive">
            Bu kişi bütün panele, kullanıcılara ve ayarlara sizinle aynı yetkiyle girer. Verilen
            kurucu yetkisi panelden geri alınamaz.
          </p>
        ) : null}
        {role === "vendor" ? (
          <p className="mt-3 text-xs text-muted-foreground">
            İşletme hesabı oluşturduktan sonra aşağıdaki listeden hangi işletmeye bağlı olduğunu
            seçin; atama yapılmadan işletme paneline erişemez.
          </p>
        ) : null}
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={verifyEmail}
            onChange={(event) => setVerifyEmail(event.target.checked)}
            className="size-4 rounded border-input"
          />
          E-posta doğrulama kodu gönder (önerilir)
        </label>
        <Button type="submit" className="mt-4 rounded-full" disabled={createMutation.isPending}>
          <UserPlus className="size-4" />{" "}
          {createMutation.isPending ? "Oluşturuluyor…" : "Hesabı oluştur"}
        </Button>
      </form>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          aria-label="Kullanıcı ara"
          placeholder={`Kullanıcı ara: ad, e-posta, telefon — ${users.length} kişi`}
          value={userSearch}
          onChange={(event) => setUserSearch(event.target.value)}
          className="h-11 pl-9"
        />
      </div>

      <div className="overflow-hidden rounded-3xl border border-border bg-card">
        {foundUsers.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">
            {loading ? "Kullanıcılar yükleniyor…" : "Kullanıcı bulunamadı."}
          </p>
        ) : (
          userRows.shown.map((user) => (
            <div
              key={user.id}
              className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 p-4 last:border-0"
            >
              <div className="min-w-0">
                <p className="truncate font-medium">{user.email}</p>
                <p className="truncate text-xs text-muted-foreground">
                  Ad Soyad: {user.full_name?.trim() || "İsim belirtilmemiş"}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {user.phone ? formatPhoneDisplay(user.phone) : "Telefon yok"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatDateTime(user.created_at)} ·{" "}
                  {user.roles.length ? user.roles.join(", ") : "yetki yok"}
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <label className="text-xs text-muted-foreground" htmlFor={`vendor-${user.id}`}>
                    İşletme:
                  </label>
                  <select
                    id={`vendor-${user.id}`}
                    value={user.vendorRestaurantId ?? ""}
                    disabled={assignMutation.isPending}
                    onChange={(event) =>
                      assignMutation.mutate({
                        userId: user.id,
                        restaurantId: event.target.value || null,
                      })
                    }
                    className="h-8 max-w-[14rem] rounded-lg border border-input bg-background px-2 text-xs"
                  >
                    <option value="">Atanmadı</option>
                    {businesses.map((business) => (
                      <option key={business.id} value={business.id}>
                        {business.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-full"
                  disabled={user.roles.includes("founder")}
                  onClick={() => onGrantRegion(user.id)}
                >
                  Bölge yetkisi ver
                </Button>
                {/* Eski "admin" rolünün paneli yok; artık verilmiyor, yalnız kaldırılabilir. */}
                {user.roles.includes("admin") ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="rounded-full"
                    disabled={roleMutation.isPending}
                    onClick={() =>
                      roleMutation.mutate({ userId: user.id, role: "admin", grant: false })
                    }
                  >
                    admin kaldır
                  </Button>
                ) : null}
                {!user.roles.includes("founder") ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="rounded-full text-muted-foreground"
                    disabled={roleMutation.isPending}
                    onClick={() => {
                      const confirmed = window.confirm(
                        `${user.email} sizinle aynı tam kurucu yetkisini alacak ve bu yetki panelden geri alınamaz. Yalnız bir bölgeyi yönetecekse "Bölge yetkisi ver" kullanın. Yine de kurucu yapılsın mı?`,
                      );
                      if (confirmed) {
                        roleMutation.mutate({ userId: user.id, role: "founder", grant: true });
                      }
                    }}
                  >
                    Kurucu yap
                  </Button>
                ) : null}
                <Button
                  size="icon"
                  variant="outline"
                  className="rounded-full"
                  aria-label="Kullanıcıyı sil"
                  onClick={() => deleteMutation.mutate(user.id)}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
      {userRows.hasMore ? (
        <LoadMore step={userRows.shown.length} onMore={userRows.showMore} />
      ) : null}
    </div>
  );
}
