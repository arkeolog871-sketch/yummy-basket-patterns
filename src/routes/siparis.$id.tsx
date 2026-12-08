import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { getMyOrder, cancelMyOrder } from "@/lib/orders.functions";
import { toPublicErrorMessage } from "@/lib/public-error";
import { RequireAuth } from "@/components/auth/RequireAuth";
import {
  formatPrice,
  formatDateTime,
  ORDER_STATUS_LABELS,
  ORDER_TRACK_STEPS,
  orderStepIndex,
} from "@/lib/format";
import { Button } from "@/components/ui/button";
import { MessageCircle, Phone } from "lucide-react";
import {
  contactLinks,
  customerToBusinessText,
  LEGACY_WHATSAPP_PILOT_IDS,
  orderCode,
  orderToBusinessMessage,
  whatsappChatLink,
} from "@/lib/order-contact";
import { openTelLink, openWhatsAppLink } from "@/lib/open-contact";
import { trackContact } from "@/lib/contact-track";

const CANCEL_WINDOW_MS = 4 * 60 * 1000;

export const Route = createFileRoute("/siparis/$id")({
  head: () => ({
    meta: [
      { title: "Sipariş durumu — SİLVAN CEBİMDE" },
      {
        name: "description",
        content: "Siparişinizin hazırlanma ve teslimat durumunu adım adım takip edin.",
      },
      { property: "og:title", content: "Sipariş durumu — SİLVAN CEBİMDE" },
      { property: "og:description", content: "Siparişinizin durumunu canlı olarak takip edin." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <RequireAuth requireVerified>
      <OrderDetailPage />
    </RequireAuth>
  ),
});

function OrderDetailPage() {
  const { id } = Route.useParams();
  const queryClient = useQueryClient();
  const fetchOrder = useServerFn(getMyOrder);
  const cancelOrder = useServerFn(cancelMyOrder);
  const {
    data: order,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["order", id],
    queryFn: () => fetchOrder({ data: { id } }),
    refetchInterval: 10000,
  });

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (order?.status !== "confirmed") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [order?.status]);

  const cancelMutation = useMutation({
    mutationFn: () => cancelOrder({ data: { id } }),
    onSuccess: () => {
      toast.success("Sipariş iptal edildi");
      void queryClient.invalidateQueries({ queryKey: ["order", id] });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error, "Sipariş iptal edilemedi.")),
  });

  if (isLoading) {
    return (
      <p className="mx-auto max-w-2xl px-4 py-16 text-sm text-muted-foreground">Yükleniyor…</p>
    );
  }

  if (isError || !order) {
    return (
      <div className="mx-auto max-w-lg px-4 py-24 text-center">
        <h1 className="text-3xl">{isError ? "Sipariş yüklenemedi" : "Sipariş bulunamadı"}</h1>
        <Button asChild className="mt-6 rounded-full">
          <Link to="/siparislerim">Siparişlerime dön</Link>
        </Button>
      </div>
    );
  }

  const cancelled = order.status === "cancelled";
  const currentIndex = orderStepIndex(order.status);
  const remainingMs = CANCEL_WINDOW_MS - (now - new Date(order.created_at).getTime());
  const cancellable = order.status === "confirmed" && remainingMs > 0;
  const remainingLabel = `${Math.floor(Math.max(remainingMs, 0) / 60000)}:${String(
    Math.floor((Math.max(remainingMs, 0) % 60000) / 1000),
  ).padStart(2, "0")}`;

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-10">
      <h1 className="text-3xl">{order.restaurants?.name ?? "Siparişiniz"}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {formatDateTime(order.created_at)} · {ORDER_STATUS_LABELS[order.status] ?? order.status}
        {" · "}Sipariş kodu {orderCode(order.id)}
      </p>

      {LEGACY_WHATSAPP_PILOT_IDS.has(order.restaurant_id) && !cancelled ? (
        <WhatsAppOrderCard
          phone={order.business_phone}
          message={orderToBusinessMessage({
            businessName: order.restaurants?.name ?? "İşletme",
            orderId: order.id,
            items: (order.order_items ?? []).map((line) => ({
              name: line.name,
              quantity: line.quantity,
              unitPrice: Number(line.unit_price),
            })),
            subtotal: order.subtotal == null ? null : Number(order.subtotal),
            deliveryFee: order.delivery_fee == null ? null : Number(order.delivery_fee),
            total: Number(order.total),
            directions: order.directions,
            deliveryType: order.restaurants?.delivery_type ?? null,
            recipientName: order.recipient_name,
            phone: order.phone,
            street: order.street,
            district: order.district,
            city: order.city,
            note: order.note,
          })}
        />
      ) : null}

      <BusinessContactCard
        businessName={order.restaurants?.name ?? "İşletme"}
        phone={order.business_phone}
        orderId={order.id}
        restaurantId={order.restaurant_id}
      />

      {cancellable ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-border/70 bg-card p-4 text-sm shadow-card">
          <p className="text-muted-foreground">
            Siparişinizi <span className="font-semibold text-foreground">{remainingLabel}</span>{" "}
            içinde ücretsiz iptal edebilirsiniz.
          </p>
          <Button
            variant="destructive"
            size="sm"
            className="rounded-full"
            disabled={cancelMutation.isPending}
            onClick={() => {
              if (window.confirm("Siparişi iptal etmek istediğinize emin misiniz?")) {
                cancelMutation.mutate();
              }
            }}
          >
            {cancelMutation.isPending ? "İptal ediliyor…" : "Siparişi iptal et"}
          </Button>
        </div>
      ) : null}

      {cancelled ? (
        <div className="mt-6 rounded-3xl border border-destructive/40 bg-card p-5 text-sm shadow-card">
          <p className="font-semibold text-destructive">Sipariş iptal edildi</p>
          <p className="mt-1 text-muted-foreground">
            Bu sipariş iptal edildiği için takip adımları görüntülenmiyor.
          </p>
        </div>
      ) : (
        <ol className="mt-6 flex gap-2 rounded-3xl border border-border/70 bg-card p-5 shadow-card">
          {ORDER_TRACK_STEPS.map((step, index) => {
            const done = index <= currentIndex;
            const active = index === currentIndex;
            return (
              <li key={step.label} className="flex-1">
                <span
                  className={`block h-1.5 rounded-full ${done ? "bg-primary" : "bg-border"}`}
                  aria-hidden
                />
                <span
                  className={`mt-2 block text-xs sm:text-sm ${
                    active
                      ? "font-semibold text-primary"
                      : done
                        ? "font-medium text-foreground"
                        : "text-muted-foreground"
                  }`}
                >
                  {step.label}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      <div className="mt-6 rounded-3xl border border-border/70 bg-card p-5 shadow-card">
        <p className="font-semibold">Sipariş içeriği</p>
        <div className="mt-3 space-y-2 text-sm">
          {(order.order_items ?? []).map((line) => (
            <div key={line.id} className="flex justify-between gap-3 text-muted-foreground">
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {line.quantity} × {line.name}
              </span>
              <span className="shrink-0">
                {formatPrice(Number(line.unit_price) * line.quantity)}
              </span>
            </div>
          ))}
          <div className="flex justify-between text-muted-foreground">
            <span>Teslimat ücreti</span>
            <span>{formatPrice(Number(order.delivery_fee))}</span>
          </div>
          <div className="flex justify-between border-t border-border pt-3 text-base font-semibold">
            <span>Toplam</span>
            <span>{formatPrice(Number(order.total))}</span>
          </div>
        </div>
      </div>

      <div className="mt-6 rounded-3xl border border-border/70 bg-card p-5 text-sm shadow-card">
        <p className="font-semibold">Teslimat adresi</p>
        <p className="mt-2 text-muted-foreground">
          {order.recipient_name} · {order.phone}
        </p>
        <p className="text-muted-foreground">
          {order.street}, {order.district}/{order.city}
        </p>
      </div>
    </div>
  );
}

/**
 * Sipariş hakkında işletmeyle doğrudan iletişim: platform aracı olmaz,
 * müşteri işletmeyi kendi telefonundan arar ya da WhatsApp'tan yazar.
 */
function BusinessContactCard({
  businessName,
  phone,
  orderId,
  restaurantId,
}: {
  businessName: string;
  phone: string | null;
  orderId: string;
  restaurantId: string;
}) {
  const links = contactLinks(phone, customerToBusinessText({ businessName, orderId }));
  if (!links.telHref && !links.whatsappHref) return null;
  return (
    <div
      className="mt-4 rounded-3xl border border-border/70 bg-card p-4 shadow-card"
      data-testid="business-contact"
    >
      <p className="text-sm font-semibold">Siparişinizle ilgili işletmeye doğrudan ulaşın</p>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {businessName}
        {links.phoneDisplay ? ` · ${links.phoneDisplay}` : ""}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {links.telHref ? (
          <Button asChild variant="outline" size="sm" className="rounded-full">
            <a
              href={links.telHref}
              onClick={(event) => {
                trackContact({ restaurantId, kind: "call", source: "order_page" });
                openTelLink(event, links.telHref!);
              }}
            >
              <Phone className="mr-1.5 size-4" aria-hidden /> Ara
            </a>
          </Button>
        ) : null}
        {links.whatsappHref ? (
          <Button asChild size="sm" className="rounded-full">
            <a
              href={links.whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => {
                trackContact({ restaurantId, kind: "whatsapp_chat", source: "order_page" });
                openWhatsAppLink(event, links.whatsappHref!);
              }}
            >
              <MessageCircle className="mr-1.5 size-4" aria-hidden /> WhatsApp'tan yaz
            </a>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * WhatsApp doğrudan sipariş (pilot): sipariş özeti müşterinin kendi
 * WhatsApp'ından işletmenin numarasına gönderilir. Platform numarası
 * kullanılmaz; müşteri ile işletme aynı sohbette buluşur.
 */
function WhatsAppOrderCard({ phone, message }: { phone: string | null; message: string }) {
  const href = whatsappChatLink(phone, message);
  if (!href) return null;
  return (
    <div
      className="mt-4 rounded-3xl border-2 border-primary/40 bg-primary/5 p-5 shadow-card"
      data-testid="whatsapp-order-card"
    >
      <p className="text-base font-semibold">Sipariş işletmeye WhatsApp'tan gider</p>
      <p className="mt-1 text-sm text-muted-foreground">
        WhatsApp açılmadıysa ya da <b>Gönder</b>'e basmadıysanız siparişinizi buradan tekrar
        gönderin. İşletme size aynı sohbetten dönecek.
      </p>
      <Button asChild size="lg" className="mt-4 w-full rounded-full">
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(event) => openWhatsAppLink(event, href)}
        >
          <MessageCircle className="mr-2 size-5" aria-hidden /> Siparişi WhatsApp'tan gönder
        </a>
      </Button>
    </div>
  );
}
