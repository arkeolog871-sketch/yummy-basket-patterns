import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { toPublicErrorMessage } from "@/lib/public-error";
import { useEffect, useState, type ReactNode } from "react";
import {
  Store,
  LogOut,
  Package,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  AlertCircle,
} from "lucide-react";
import { ShareBusinessButton } from "@/components/share/ShareBusinessButton";
import { supabase } from "@/integrations/supabase/client";

import { RequireAuth } from "@/components/auth/RequireAuth";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { VendorWhatsAppAlerts } from "@/components/vendor/VendorWhatsAppAlerts";
import { PLATFORM_WHATSAPP_ACTIVE } from "@/lib/whatsapp";
import { VendorPhoneGate } from "@/components/vendor/VendorPhoneGate";
import { EmptyState } from "@/components/vendor/EmptyState";
import { ProductPanel } from "@/components/vendor/ProductPanel";
import { ProductImportPanel } from "@/components/products/ProductImportPanel";
import { SyncTokenPanel } from "@/components/products/SyncTokenPanel";
import { MediaPanel } from "@/components/vendor/MediaPanel";
import { VendorProfileForm } from "@/components/vendor/VendorProfileForm";
import { SellerIdentityCard } from "@/components/business/SellerIdentityCard";
import { CustomerContactButtons } from "@/components/vendor/CustomerContactButtons";
import { customerStatusMessages, orderCode } from "@/lib/order-contact";
import { EmailCodeLogin } from "@/components/auth/EmailCodeLogin";
import { useAccess } from "@/hooks/useAccess";
import { useAuth } from "@/hooks/useAuth";

import {
  getVendorDashboard,
  setVendorItemAvailability,
  setVendorOrderStatus,
  setVendorStoreOpen,
} from "@/lib/vendor.functions";
import { formatPrice, formatDateTime, ORDER_STATUS_LABELS } from "@/lib/format";
import { isBusinessOpen } from "@/lib/hours";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { changeVendorPassword } from "@/lib/vendor-auth.functions";
import { listMyVendorRestaurants, selectVendorRestaurant } from "@/lib/vendor-selection.functions";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  VendorList,
  VendorListRow,
  VendorPageBack,
  VendorPageList,
  VendorSectionNav,
} from "@/components/vendor/VendorNav";
import {
  VENDOR_SECTIONS,
  profileCompleteness,
  resolveVendorView,
  vendorPagesOf,
  vendorTasks,
  type VendorPageId,
  type VendorSearch,
  type VendorSectionId,
} from "@/lib/vendor-panel";
import { VendorCompliancePanel } from "@/components/vendor/VendorCompliancePanel";
import { ManualRefreshButton } from "@/components/panel/ManualRefreshButton";
import { refreshActivePanelQueries } from "@/lib/manual-panel-refresh";

export const Route = createFileRoute("/vendor/dashboard")({
  validateSearch: (search: Record<string, unknown>): VendorSearch => {
    const next: VendorSearch = {};
    if (typeof search["bolum"] === "string" && search["bolum"]) next.bolum = search["bolum"];
    if (typeof search["sayfa"] === "string" && search["sayfa"]) next.sayfa = search["sayfa"];
    return next;
  },
  head: () => ({
    meta: [
      { title: "İşletme Paneli — SİLVAN CEBİMDE" },
      {
        name: "description",
        content:
          "İşletme paneli: kendi siparişlerinizi takip edin, teslimat durumunu güncelleyin, stok ve mağaza durumunu yönetin.",
      },
      { property: "og:title", content: "İşletme Paneli — SİLVAN CEBİMDE" },
      {
        property: "og:description",
        content: "Siparişleri, stok durumunu ve mağaza açık/kapalı durumunu tek ekrandan yönetin.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireAuth>
      <VendorGate />
    </RequireAuth>
  ),
});

const VENDOR_STATUS_FLOW = [
  { value: "confirmed", label: "Sipariş Alındı" },
  { value: "preparing", label: "Hazırlanıyor" },
  { value: "on_the_way", label: "Yolda" },
  { value: "delivered", label: "Teslim Edildi" },
  { value: "cancelled", label: "İptal" },
] as const;

type VendorStatus = (typeof VENDOR_STATUS_FLOW)[number]["value"];

function VendorGate() {
  const { loading, isVendor, isFounder, emailVerified } = useAccess();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  if (loading) {
    return <div className="px-4 py-24 text-center text-sm text-muted-foreground">Yükleniyor…</div>;
  }

  if (!isVendor) {
    return (
      <AccessDenied
        message={
          isFounder
            ? "Bu panel işletme hesaplarına özeldir. Sayfa yöneticisi yönetimi için sayfa yöneticisi panelini kullanın."
            : "Hesabınıza bağlı bir işletme bulunmuyor. İşletme yetkisi için sayfa yöneticisi ile iletişime geçin."
        }
      />
    );
  }

  if (!emailVerified) {
    return (
      <div className="mx-auto w-full max-w-md px-4 py-16">
        <h1 className="text-3xl">E-posta doğrulama</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          İşletme paneli için e-posta adresiniz doğrulanmalı. Size gönderilen 6 haneli kodu girin
          veya yeni kod isteyin.
        </p>
        <div className="mt-6 rounded-3xl border border-border/70 bg-card p-4 shadow-card sm:p-6">
          <EmailCodeLogin
            idPrefix="vendor-verify"
            allowSignUp={false}
            initialEmail={user?.email ?? ""}
            startAtCode={false}
            onVerified={async () => {
              toast.success("E-posta doğrulandı. İşletme profilinizi tamamlayabilirsiniz.");
              await queryClient.invalidateQueries({ queryKey: ["access-context"] });
              await queryClient.invalidateQueries({ queryKey: ["vendor-dashboard"] });
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <VendorPhoneGate switcher={(name) => <VendorRestaurantSwitcher currentName={name} />}>
      <VendorDashboard />
    </VendorPhoneGate>
  );
}

function VendorDashboard() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { restaurantId } = useAccess();
  const search = Route.useSearch();
  const [orderFilter, setOrderFilter] = useState<"all" | "active">("all");
  const fetchDashboard = useServerFn(getVendorDashboard);
  const updateStatus = useServerFn(setVendorOrderStatus);
  const updateStore = useServerFn(setVendorStoreOpen);
  const updateItem = useServerFn(setVendorItemAvailability);

  const dashboard = useQuery({
    queryKey: ["vendor-dashboard"],
    queryFn: () => fetchDashboard(),
    refetchInterval: 15000,
  });

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ["vendor-dashboard"] });
    void queryClient.invalidateQueries({ queryKey: ["restaurants"] });
    void queryClient.invalidateQueries({ queryKey: ["orders"] });
  }

  useEffect(() => {
    if (!restaurantId) return;
    const channel = supabase
      .channel(`vendor-new-order:${restaurantId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "orders",
          filter: `restaurant_id=eq.${restaurantId}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["vendor-dashboard"] });
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient, restaurantId]);

  async function refreshPanel() {
    await refreshActivePanelQueries(queryClient);
  }

  const statusMutation = useMutation({
    mutationFn: (input: { id: string; status: VendorStatus }) => updateStatus({ data: input }),
    onSuccess: () => {
      toast.success("Sipariş durumu güncellendi");
      invalidate();
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  const storeMutation = useMutation({
    mutationFn: (isOpen: boolean) => updateStore({ data: { isOpen } }),
    onSuccess: () => {
      toast.success("Mağaza durumu güncellendi");
      invalidate();
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  const itemMutation = useMutation({
    mutationFn: (input: { id: string; isAvailable: boolean }) => updateItem({ data: input }),
    onSuccess: () => {
      toast.success("Stok durumu güncellendi");
      invalidate();
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  async function handleSignOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  }

  if (dashboard.isLoading) {
    return <div className="px-4 py-24 text-center text-sm text-muted-foreground">Yükleniyor…</div>;
  }

  if (dashboard.isError) {
    return (
      <AccessDenied
        autoRedirect={false}
        message={
          dashboard.error instanceof Error
            ? dashboard.error.message
            : "İşletme paneli verileri alınamadı."
        }
      />
    );
  }

  const restaurant = dashboard.data?.restaurant ?? null;
  const items = dashboard.data?.items ?? [];
  const orders = dashboard.data?.orders ?? [];
  // Henüz hazırlanmaya başlanmamış (yeni) siparişler vurgulanır.
  const newOrderIds = new Set(
    orders.filter((order) => order.status === "confirmed").map((order) => order.id),
  );
  const activeOrders = orders.filter(
    (order) => order.status !== "delivered" && order.status !== "cancelled",
  );
  const openNow = restaurant ? isBusinessOpen(restaurant) : false;

  if (!restaurant) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-16">
        <EmptyState
          title="İşletme kaydı bulunamadı"
          description="Atandığınız işletme kaldırılmış olabilir. Sayfa yöneticisi ile iletişime geçin."
        />
      </div>
    );
  }

  const view = resolveVendorView(search);
  const sectionLabel =
    VENDOR_SECTIONS.find((section) => section.id === view.section)?.label ?? "Özet";
  const visibleOrders = orderFilter === "active" ? activeOrders : orders;
  const tasks = vendorTasks({
    newOrders: newOrderIds.size,
    productCount: items.length,
    soldOutCount: items.filter((item) => item.is_available && Number(item.stock_quantity ?? 0) <= 0)
      .length,
    hasHours: Boolean(restaurant.opens_at && restaurant.closes_at),
    hasLogo: Boolean(restaurant.logo_url),
    hasCover: Boolean(restaurant.cover_image_url),
  });
  const profile = profileCompleteness({
    hasLogo: Boolean(restaurant.logo_url),
    hasCover: Boolean(restaurant.cover_image_url),
    hasHours: Boolean(restaurant.opens_at && restaurant.closes_at),
    productCount: items.length,
  });

  function openView(section: VendorSectionId, page?: VendorPageId) {
    void navigate({
      to: "/vendor/dashboard",
      search: {
        ...(section !== "ozet" ? { bolum: section } : {}),
        ...(page ? { sayfa: page } : {}),
      },
    });
    window.scrollTo({ top: 0 });
  }

  return (
    <div className="min-h-screen bg-muted/30">
      <header className="border-b border-border/70 bg-card/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-warm text-primary-foreground">
              <Store className="size-4" />
            </span>
            <div className="min-w-0 leading-tight">
              <VendorRestaurantSwitcher currentName={restaurant.name} />
              <p className="text-xs text-muted-foreground">İşletme paneli</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button asChild variant="ghost" size="sm" className="rounded-full">
              <Link to="/restoran/$slug" params={{ slug: restaurant.slug }}>
                <ExternalLink className="size-4" />
                <span className="hidden sm:inline">Sayfam</span>
              </Link>
            </Button>
            <ShareBusinessButton business={restaurant} variant="pill" />
            <Button
              variant="ghost"
              size="sm"
              className="rounded-full"
              aria-label="Çıkış yap"
              onClick={() => void handleSignOut()}
            >
              <LogOut className="size-4" />
              <span className="hidden sm:inline">Çıkış</span>
            </Button>
          </div>
        </div>
      </header>

      {/* Alt boşluk: telefonda altta sabit duran bölüm menüsü içeriği örtmesin. */}
      <div className="mx-auto w-full max-w-5xl px-4 pb-28 pt-6 md:pb-10">
        <VendorSectionNav
          sections={VENDOR_SECTIONS}
          active={view.section}
          onSelect={(id) => openView(id)}
          badges={{ siparisler: newOrderIds.size }}
        />

        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 md:mt-6">
          {view.page ? (
            <VendorPageBack
              sectionLabel={sectionLabel}
              title={view.page.label}
              onBack={() => openView(view.section)}
            />
          ) : (
            <h1 className="min-w-0 truncate text-2xl">{sectionLabel}</h1>
          )}
          <ManualRefreshButton onRefresh={refreshPanel} />
        </div>

        <div className="mt-5 space-y-5">
          {view.section === "ozet" ? (
            <>
              {/* Günlük kullanılan tek anahtar en üstte: mağaza açık/kapalı ve özet. */}
              <section className="rounded-2xl border border-border bg-card p-5">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {openNow ? "Sipariş alıyorsunuz" : "Şu an kapalısınız"}
                    </p>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {restaurant.opens_at && restaurant.closes_at
                        ? `Çalışma saatleri ${restaurant.opens_at.slice(0, 5)} – ${restaurant.closes_at.slice(0, 5)}`
                        : "Çalışma saati girilmemiş"}
                    </p>
                  </div>
                  <label className="flex shrink-0 items-center gap-2 text-sm">
                    <span
                      className={
                        restaurant.is_open_manual ? "font-medium" : "text-muted-foreground"
                      }
                    >
                      {restaurant.is_open_manual ? "Açık" : "Kapalı"}
                    </span>
                    <Switch
                      checked={restaurant.is_open_manual}
                      disabled={storeMutation.isPending}
                      onCheckedChange={(value) => storeMutation.mutate(value)}
                      aria-label="Mağazayı açık/kapalı yap"
                    />
                  </label>
                </div>
                <dl className="mt-4 grid grid-cols-3 divide-x divide-border rounded-xl bg-muted/50 py-2 text-center">
                  <StatCard label="Aktif sipariş" value={String(activeOrders.length)} />
                  <StatCard label="Toplam sipariş" value={String(orders.length)} />
                  <StatCard label="Ürün" value={String(items.length)} />
                </dl>
              </section>

              <section
                className="rounded-2xl border border-border bg-card p-5"
                data-testid="vendor-profile-completeness"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <p className="font-semibold">Profil doluluğu</p>
                  <p className="text-sm font-semibold tabular-nums text-primary">
                    %{profile.percent}
                  </p>
                </div>
                <div
                  role="progressbar"
                  aria-label="Profil doluluğu"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={profile.percent}
                  className="mt-3 h-2 overflow-hidden rounded-full bg-muted"
                >
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-300"
                    style={{ width: `${profile.percent}%` }}
                  />
                </div>
                <p className="mt-3 text-sm text-muted-foreground">
                  {profile.done === profile.total
                    ? "Sayfanız eksiksiz görünüyor."
                    : `${profile.total} adımdan ${profile.done} tanesi tamam. Eksikler: ${profile.steps
                        .filter((step) => !step.done)
                        .map((step) => step.label)
                        .join(", ")}.`}
                </p>
              </section>

              {tasks.length > 0 ? (
                <VendorList title="Yapılacaklar">
                  {tasks.map((task) => (
                    <VendorListRow
                      key={task.key}
                      testId={`vendor-task-${task.key}`}
                      icon={<AlertCircle className="size-4" />}
                      title={task.title}
                      hint={task.hint}
                      onClick={() => openView(task.target.section, task.target.page)}
                    />
                  ))}
                </VendorList>
              ) : (
                <p className="rounded-2xl border border-border bg-card px-4 py-3.5 text-sm text-muted-foreground">
                  Bekleyen bir işiniz yok.
                </p>
              )}

              <VendorList title="Kısayollar">
                <VendorListRow
                  testId="vendor-shortcut-urunler"
                  icon={<Package className="size-4" />}
                  title="Ürün ekle veya düzenle"
                  hint="Fiyat, stok ve görsel"
                  onClick={() => openView("urunler")}
                />
                <VendorListRow
                  testId="vendor-shortcut-bilgiler"
                  icon={<FileText className="size-4" />}
                  title="İşletme bilgileri"
                  hint="Telefon, adres, çalışma saatleri ve teslimat"
                  onClick={() => openView("isletmem", "bilgiler")}
                />
                <VendorListRow
                  testId="vendor-shortcut-gorseller"
                  icon={<ImageIcon className="size-4" />}
                  title="Logo ve görseller"
                  hint="Logo, kapak görseli ve galeri"
                  onClick={() => openView("isletmem", "gorseller")}
                />
                <VendorListRow
                  testId="vendor-shortcut-sayfam"
                  icon={<ExternalLink className="size-4" />}
                  title="Sayfamı gör"
                  hint="Müşterilerin gördüğü işletme sayfanız"
                  onClick={() =>
                    void navigate({ to: "/restoran/$slug", params: { slug: restaurant.slug } })
                  }
                />
              </VendorList>
            </>
          ) : null}

          {view.section === "siparisler" ? (
            orders.length === 0 ? (
              <EmptyState
                title="Henüz sipariş yok"
                description="Müşteriler siparişi kendi WhatsApp'larından doğrudan işletme telefonunuza yazar; bu siparişler burada görünmez. Lütfen WhatsApp'ınızı takip edin."
              />
            ) : (
              <section className="rounded-2xl border border-border bg-card">
                <div
                  role="tablist"
                  aria-label="Sipariş listesi"
                  className="flex gap-1.5 overflow-x-auto border-b border-border p-3"
                >
                  {(
                    [
                      { id: "all", label: `Tümü (${orders.length})` },
                      { id: "active", label: `Devam eden (${activeOrders.length})` },
                    ] as const
                  ).map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      role="tab"
                      aria-selected={orderFilter === option.id}
                      onClick={() => setOrderFilter(option.id)}
                      className={`shrink-0 rounded-full border px-4 py-1.5 text-sm transition ${
                        orderFilter === option.id
                          ? "border-transparent bg-primary text-primary-foreground"
                          : "border-border bg-card text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                <table
                  className="w-full border-collapse md:table-fixed"
                  data-testid="vendor-orders-table"
                >
                  <thead className="hidden md:table-header-group">
                    <tr className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
                      <th className="w-[32%] px-4 py-3 font-medium" scope="col">
                        Müşteri
                      </th>
                      <th className="w-[32%] px-4 py-3 font-medium" scope="col">
                        Sipariş
                      </th>
                      <th className="w-[12%] px-4 py-3 font-medium" scope="col">
                        Tutar
                      </th>
                      <th className="w-[24%] px-4 py-3 font-medium" scope="col">
                        Durum
                      </th>
                    </tr>
                  </thead>
                  <tbody className="md:divide-y md:divide-border">
                    {visibleOrders.length === 0 ? (
                      <tr className="block md:table-row">
                        <td
                          colSpan={4}
                          className="block py-8 text-center text-sm text-muted-foreground md:table-cell"
                        >
                          Devam eden sipariş yok.
                        </td>
                      </tr>
                    ) : (
                      visibleOrders.map((order) => (
                        <tr
                          key={order.id}
                          className={`grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-3 border-b border-border py-4 last:border-b-0 md:table-row ${
                            newOrderIds.has(order.id) ? "bg-primary/5" : ""
                          }`}
                        >
                          <td className="col-span-2 min-w-0 px-4 align-top md:table-cell md:py-4">
                            <MobileLabel>Müşteri</MobileLabel>
                            <p className="font-semibold [overflow-wrap:anywhere]">
                              {order.recipient_name}
                              {newOrderIds.has(order.id) ? (
                                <span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground">
                                  Yeni
                                </span>
                              ) : null}
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {formatDateTime(order.created_at)} · Kod {orderCode(order.id)}
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              <a href={`tel:${order.phone}`} className="underline">
                                {order.phone}
                              </a>
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                              {order.street}, {order.district} / {order.city}
                            </p>
                            <CustomerContactButtons
                              phone={order.phone}
                              recipientName={order.recipient_name}
                              businessName={restaurant.name}
                              orderId={order.id}
                              statusMessages={customerStatusMessages({
                                businessName: restaurant.name,
                                recipientName: order.recipient_name,
                                orderId: order.id,
                                deliveryType: restaurant.delivery_type ?? null,
                              })}
                            />
                          </td>
                          <td className="col-span-2 min-w-0 px-4 align-top md:table-cell md:py-4">
                            <MobileLabel>Sipariş</MobileLabel>
                            {(order.order_items ?? []).length === 0 ? (
                              <p className="text-xs text-muted-foreground">
                                Ürün bilgisi bulunamadı.
                              </p>
                            ) : (
                              <ul className="space-y-1 text-sm">
                                {(order.order_items ?? []).map((line) => (
                                  <li
                                    key={line.id}
                                    className="grid grid-cols-[minmax(0,1fr)_auto] gap-3"
                                  >
                                    <span className="min-w-0 [overflow-wrap:anywhere]">
                                      {line.quantity}× {line.name}
                                    </span>
                                    <span className="shrink-0 text-muted-foreground tabular-nums">
                                      {formatPrice(Number(line.unit_price) * line.quantity)}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}
                            {order.note ? (
                              <p className="mt-2 rounded-xl bg-muted/60 p-2.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                                Not: {order.note}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-4 align-top md:table-cell md:py-4">
                            <MobileLabel>Tutar</MobileLabel>
                            <p className="font-semibold tabular-nums">
                              {formatPrice(Number(order.total))}
                            </p>
                          </td>
                          <td className="px-4 align-top md:table-cell md:py-4">
                            <MobileLabel>Durum</MobileLabel>
                            <Select
                              value={order.status}
                              disabled={statusMutation.isPending}
                              onValueChange={(value) => {
                                if (value !== order.status) {
                                  statusMutation.mutate({
                                    id: order.id,
                                    status: value as VendorStatus,
                                  });
                                }
                              }}
                            >
                              <SelectTrigger
                                aria-label={`${order.recipient_name} sipariş durumu`}
                                className="w-40 rounded-xl md:w-full"
                              >
                                <SelectValue
                                  placeholder={ORDER_STATUS_LABELS[order.status] ?? order.status}
                                />
                              </SelectTrigger>
                              <SelectContent>
                                {VENDOR_STATUS_FLOW.map((step) => (
                                  <SelectItem key={step.value} value={step.value}>
                                    {step.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </section>
            )
          ) : null}

          {view.section === "urunler" && !view.page ? (
            <>
              <ProductPanel
                items={items as never}
                categories={dashboard.data?.categories ?? []}
                sector={restaurant?.sector ?? null}
                onChanged={invalidate}
                onToggleAvailable={(id, isAvailable) => itemMutation.mutate({ id, isAvailable })}
                togglePending={itemMutation.isPending}
              />
              {/* Market gibi yüzlerce ürünlü işletmeler ürünleri tek tek
                  giremez; kendi programlarından aldıkları listeyi buradan
                  yükleyebilsinler. */}
              <VendorPageList
                pages={vendorPagesOf("urunler")}
                onSelect={(page) => openView("urunler", page)}
              />
            </>
          ) : null}
          {view.page?.id === "toplu" ? (
            <div className="space-y-4">
              <ProductImportPanel restaurantId={restaurant.id} />
              <SyncTokenPanel restaurantId={restaurant.id} />
            </div>
          ) : null}

          {view.section === "isletmem" && !view.page ? (
            <VendorPageList
              pages={vendorPagesOf("isletmem")}
              onSelect={(page) => openView("isletmem", page)}
            />
          ) : null}
          {view.page?.id === "gorseller" ? (
            <section className="rounded-2xl border border-border bg-card p-5">
              <p className="text-sm text-muted-foreground">Yüklediğiniz anda kaydedilir.</p>
              <div className="mt-4">
                <MediaPanel
                  businessName={restaurant.name}
                  logoUrl={restaurant.logo_url ?? null}
                  coverUrl={restaurant.cover_image_url ?? null}
                  media={dashboard.data?.media ?? []}
                  onChanged={invalidate}
                />
              </div>
            </section>
          ) : null}
          {view.page?.id === "bilgiler" ? <VendorProfileForm onSaved={invalidate} /> : null}
          {view.page?.id === "kimlik" ? <SellerIdentityCard variant="vendor" /> : null}

          {view.section === "hesap" && !view.page ? (
            <>
              <VendorPageList
                pages={vendorPagesOf("hesap")}
                onSelect={(page) => openView("hesap", page)}
              />
              <VendorList>
                <VendorListRow
                  testId="vendor-sign-out"
                  icon={<LogOut className="size-4" />}
                  title="Çıkış yap"
                  onClick={() => void handleSignOut()}
                />
              </VendorList>
            </>
          ) : null}
          {/* 0850 hattı pasifken bildirim ayarı gösterilmez. */}
          {view.page?.id === "bildirim" ? (
            <>{PLATFORM_WHATSAPP_ACTIVE ? <VendorWhatsAppAlerts /> : null}</>
          ) : null}
          {view.page?.id === "sifre" ? <PasswordPanel /> : null}
          {view.page?.id === "sozlesme" ? (
            <section className="rounded-2xl border border-border bg-card p-4">
              <VendorCompliancePanel />
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function MobileLabel({ children }: { children: ReactNode }) {
  return <span className="mb-1 block text-[11px] text-muted-foreground md:hidden">{children}</span>;
}

function PasswordPanel() {
  const change = useServerFn(changeVendorPassword);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [repeatPassword, setRepeatPassword] = useState("");

  const mutation = useMutation({
    mutationFn: (input: { currentPassword: string; newPassword: string }) =>
      change({ data: input }),
    onSuccess: () => {
      toast.success("Şifreniz güncellendi.");
      setCurrentPassword("");
      setNewPassword("");
      setRepeatPassword("");
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (newPassword !== repeatPassword) {
          toast.error("Yeni şifreler birbiriyle eşleşmiyor.");
          return;
        }
        mutation.mutate({ currentPassword, newPassword });
      }}
      className="max-w-md space-y-4 rounded-3xl border border-border bg-card p-6 shadow-card"
    >
      <div>
        <p className="font-semibold">Şifre değiştir</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Mevcut şifreniz doğrulandıktan sonra yeni şifreniz kaydedilir. Şifrenizi belirledikten
          sonra telefon + tek kullanımlık kod ile girmeye devam edebilirsiniz.
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="current-password">Mevcut şifre</Label>
        <Input
          id="current-password"
          type="password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          required
          className="rounded-xl"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="new-password">Yeni şifre</Label>
        <Input
          id="new-password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          required
          className="rounded-xl"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="repeat-password">Yeni şifre (tekrar)</Label>
        <Input
          id="repeat-password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          value={repeatPassword}
          onChange={(event) => setRepeatPassword(event.target.value)}
          required
          className="rounded-xl"
        />
      </div>
      <Button type="submit" disabled={mutation.isPending} className="w-full rounded-full">
        {mutation.isPending ? "Kaydediliyor…" : "Şifreyi güncelle"}
      </Button>
    </form>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-2">
      <dd className="text-xl font-semibold">{value}</dd>
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
    </div>
  );
}

function VendorRestaurantSwitcher({ currentName }: { currentName: string }) {
  const queryClient = useQueryClient();
  const fetchList = useServerFn(listMyVendorRestaurants);
  const select = useServerFn(selectVendorRestaurant);
  const list = useQuery({ queryKey: ["vendor-restaurants"], queryFn: () => fetchList() });
  const change = useMutation({
    mutationFn: (restaurantId: string) => select({ data: { restaurantId } }),
    onSuccess: () => {
      void queryClient.invalidateQueries();
    },
    onError: (error) => toast.error(toPublicErrorMessage(error)),
  });
  const items = list.data ?? [];
  if (items.length < 2) {
    return <p className="truncate font-display text-sm font-semibold">{currentName}</p>;
  }
  const current = items.find((item) => item.selected) ?? items[0];
  return (
    <select
      aria-label="İşletme seç"
      className="max-w-[14rem] truncate rounded-md border border-border bg-background px-2 py-1 font-display text-sm font-semibold"
      value={current?.id}
      disabled={change.isPending}
      onChange={(event) => change.mutate(event.target.value)}
    >
      {items.map((item) => (
        <option key={item.id} value={item.id}>
          {item.name}
        </option>
      ))}
    </select>
  );
}
