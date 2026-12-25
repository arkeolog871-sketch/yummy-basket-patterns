import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { listAddresses } from "@/lib/addresses.functions";
import { createOrder, getDirectOrderContact } from "@/lib/orders.functions";
import { attachPreInformation } from "@/lib/compliance.functions";
import { SellerDisclosure } from "@/components/legal/SellerDisclosure";
import { usePlatformIdentity } from "@/components/legal/LegalDocument";
import { LEGAL_VERSIONS } from "@/lib/legal";
import { lineKey, useCart } from "@/hooks/useCart";
import { nameWithSize } from "@/lib/product-sizes";
import { RequireAuth } from "@/components/auth/RequireAuth";
import { formatPrice } from "@/lib/format";
import { toPublicErrorMessage } from "@/lib/public-error";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PhoneVerificationDialog } from "@/components/phone/WhatsAppPhoneVerification";
import { PHONE_VERIFICATION_REQUIRED_CODE } from "@/lib/phone-verification";
import { canOrderViaWhatsApp, orderToBusinessMessage, whatsappChatLink } from "@/lib/order-contact";
import { openWhatsAppHref } from "@/lib/open-contact";
import { PLATFORM_WHATSAPP_ACTIVE } from "@/lib/whatsapp";
import { trackContact } from "@/lib/contact-track";
import { MessageCircle, Phone } from "lucide-react";
import { CallButton } from "@/components/business/CallButton";

class PhoneVerificationNeeded extends Error {
  constructor(readonly phone: string) {
    super("Telefon doğrulaması gerekiyor");
  }
}

export const Route = createFileRoute("/odeme")({
  head: () => ({
    meta: [
      { title: "Ödeme ve sipariş onayı — SİLVAN CEBİMDE" },
      {
        name: "description",
        content: "Teslimat adresinizi seçin, sipariş notunuzu ekleyin ve siparişinizi onaylayın.",
      },
      { property: "og:title", content: "Ödeme ve sipariş onayı — SİLVAN CEBİMDE" },
      { property: "og:description", content: "Adresinizi seçin ve siparişinizi tamamlayın." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <RequireAuth requireVerified>
      <CheckoutPage />
    </RequireAuth>
  ),
});

const WHATSAPP_UPDATES_KEY = "silvan-whatsapp-order-updates";

function CheckoutPage() {
  const cart = useCart();
  const navigate = useNavigate();
  const fetchAddresses = useServerFn(listAddresses);
  const submitOrder = useServerFn(createOrder);
  const savePreInfo = useServerFn(attachPreInformation);
  const platformIdentity = usePlatformIdentity();
  const [preInfoRead, setPreInfoRead] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  // Meta, sistemin müşteriye WhatsApp'tan yazması için açık izin istiyor:
  // kutu varsayılan olarak boş. Seçim yalnız bu tarayıcıda hatırlanır.
  const [whatsappUpdates, setWhatsappUpdates] = useState(false);
  useEffect(() => {
    try {
      if (window.localStorage.getItem(WHATSAPP_UPDATES_KEY) === "1") setWhatsappUpdates(true);
    } catch {
      // Tarayıcı depolaması kapalı: kutu boş kalır.
    }
  }, []);
  const submittingRef = useRef(false);
  // İlk siparişte telefon WhatsApp koduyla doğrulanır; doğrulanınca sipariş
  // kendiliğinden tekrar gönderilir.
  const [verifyPhone, setVerifyPhone] = useState<string | null>(null);
  const idempotencyKeyRef = useRef(
    typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}`,
  );

  const {
    data: addresses = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["addresses"],
    queryFn: () => fetchAddresses(),
  });

  useEffect(() => {
    if (!selectedId && addresses.length > 0) setSelectedId(addresses[0]!.id);
  }, [addresses, selectedId]);

  const place = useMutation({
    mutationFn: async () => {
      submittingRef.current = true;
      const address = addresses.find((item) => item.id === selectedId);
      if (!address || !cart.restaurant) throw new Error("Adres veya sepet eksik.");
      const result = await submitOrder({
        data: {
          restaurant_id: cart.restaurant.id,
          items: cart.lines.map((line) => ({
            menu_item_id: line.menuItemId,
            quantity: line.quantity,
            size: line.size ?? null,
          })),
          recipient_name: address.recipient_name,
          phone: address.phone,
          city: address.city,
          district: address.district,
          street: address.street,
          directions: address.directions,
          note: note || null,
          idempotency_key: idempotencyKeyRef.current,
          // Bu akış yalnız WhatsApp'ı olmayan (sabit hatlı) işletmede çalışır.
          whatsapp_updates: PLATFORM_WHATSAPP_ACTIVE && whatsappUpdates,
        },
      });
      if (!result.ok) {
        if (result.code === PHONE_VERIFICATION_REQUIRED_CODE) {
          throw new PhoneVerificationNeeded(address.phone);
        }
        throw new Error(result.error);
      }
      // Ön bilgilendirmenin onay anındaki kopyası siparişe kalıcı olarak eklenir.
      await savePreInfo({
        data: {
          orderId: result.id,
          snapshot: {
            seller: { id: cart.restaurant.id, name: cart.restaurant.name },
            items: cart.lines.map((line) => ({
              name: nameWithSize(line.name, line.size),
              quantity: line.quantity,
              unit_price: line.price,
            })),
            total: cart.total,
            delivery_fee: cart.deliveryFee,
            payment_method: "cash_on_delivery",
          },
        },
      }).catch(() => undefined);
      return result;
    },
    onSuccess: (result) => {
      idempotencyKeyRef.current =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now()}`;
      cart.clear();
      toast.success("Siparişiniz alındı!");
      navigate({ to: "/siparis/$id", params: { id: result.id } });
    },
    onError: (error) => {
      if (error instanceof PhoneVerificationNeeded) {
        setVerifyPhone(error.phone);
        return;
      }
      toast.error(toPublicErrorMessage(error, "Sipariş oluşturulamadı."));
    },
    onSettled: () => {
      submittingRef.current = false;
    },
  });

  // WhatsApp doğrudan sipariş (bütün işletmeler): uygulamada sipariş
  // oluşturulmaz; düğmeye basınca sepet, adres ve not mesaja çevrilir ve
  // WhatsApp işletmenin numarasına beklemeden açılır. Numara sayfa açılırken
  // alınır. İşletmenin cep telefonu yoksa (sabit hat) uygulamada sipariş
  // oluşturulmaz: 0850 bildirim hattı kapalı olduğu için işletmeye haber
  // gitmez, sipariş kaçar. Bunun yerine "İşletmeyi ara" ekranı gösterilir
  // (sunucu da bu işletmelere sipariş kabul etmez, bkz. placeOrder).
  const [sentHref, setSentHref] = useState<{ href: string; businessName: string } | null>(null);
  const fetchDirectContact = useServerFn(getDirectOrderContact);
  const directContact = useQuery({
    queryKey: ["direct-order-contact", cart.restaurant?.id ?? null],
    enabled: Boolean(cart.restaurant?.id),
    queryFn: () => fetchDirectContact({ data: { restaurantId: cart.restaurant!.id } }),
    staleTime: 10 * 60_000,
  });
  const contactPending = Boolean(cart.restaurant?.id) && directContact.isPending;
  const direct = directContact.isSuccess && canOrderViaWhatsApp(directContact.data.phone);
  const phoneOrderOnly = directContact.isSuccess && !direct;
  const sendViaWhatsApp = () => {
    const address = addresses.find((item) => item.id === selectedId);
    if (!address || !cart.restaurant) {
      toast.error("Adres veya sepet eksik.");
      return;
    }
    const href = whatsappChatLink(
      directContact.data?.phone ?? null,
      orderToBusinessMessage({
        businessName: cart.restaurant.name,
        items: cart.lines.map((line) => ({
          name: nameWithSize(line.name, line.size),
          quantity: line.quantity,
          unitPrice: line.price,
        })),
        subtotal: cart.subtotal,
        deliveryFee: cart.deliveryFee,
        total: cart.total,
        deliveryType: cart.restaurant.deliveryType ?? null,
        recipientName: address.recipient_name,
        phone: address.phone,
        street: address.street,
        district: address.district,
        city: address.city,
        directions: address.directions,
        note: note || null,
      }),
    );
    if (!href) {
      toast.error("İşletmenin WhatsApp numarasına ulaşılamadı. Lütfen işletmeyi arayın.");
      return;
    }
    // WhatsApp tıklamanın içinde, beklemeden açılır (tarayıcı engellemez).
    // Sayfa ana sayfaya atmaz: "WhatsApp'ı aç" düğmeli onay ekranı kalır;
    // WhatsApp açılmazsa müşteri oradan açar. Sepet BOŞALTILMAZ: WhatsApp'a
    // geçmek siparişin gönderildiği anlamına gelmez, müşteri vazgeçerse
    // ürünlerini yeniden seçmek zorunda kalıyordu. Sepeti müşteri
    // "Gönderdim" diyerek kendisi kapatır.
    // Sipariş uygulamada oluşmaz; kurucu raporu için dokunuş ve sepet
    // (ürün ve adet; fiyatı sunucu menüden alır) arka planda kaydedilir.
    trackContact({
      restaurantId: cart.restaurant.id,
      kind: "whatsapp_order",
      source: "checkout",
      items: cart.lines.map((line) => ({ menuItemId: line.menuItemId, quantity: line.quantity })),
    });
    openWhatsAppHref(href);
    setSentHref({ href, businessName: cart.restaurant.name });
  };
  if (sentHref) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <MessageCircle className="mx-auto size-12 text-primary" aria-hidden />
        <h1 className="mt-4 text-2xl">Siparişiniz WhatsApp'ta hazır</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          Sipariş detayları {sentHref.businessName} için WhatsApp mesajına yazıldı. Siparişin
          işletmeye ulaşması için WhatsApp'ta <strong>Gönder</strong>'e basın. Sipariş bundan sonra
          WhatsApp'ta işletmeyle birlikte yürür.
        </p>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Sepetiniz duruyor; mesajı göndermediyseniz kaldığınız yerden devam edebilirsiniz.
        </p>
        <Button asChild size="lg" className="mt-6 w-full rounded-full">
          <a
            href={sentHref.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => {
              event.preventDefault();
              openWhatsAppHref(sentHref.href);
            }}
          >
            WhatsApp'ı aç
          </a>
        </Button>
        <Button
          variant="outline"
          size="lg"
          className="mt-3 w-full rounded-full"
          data-testid="whatsapp-order-done"
          onClick={() => {
            cart.clear();
            void navigate({ to: "/" });
          }}
        >
          Mesajı gönderdim, sepeti boşalt
        </Button>
        <Button
          variant="ghost"
          className="mt-2 rounded-full"
          data-testid="whatsapp-order-back"
          onClick={() => setSentHref(null)}
        >
          Sepetime geri dön
        </Button>
      </div>
    );
  }
  if (cart.lines.length === 0 || !cart.restaurant) {
    return (
      <div className="mx-auto max-w-lg px-4 py-24 text-center">
        <h1 className="text-3xl">Sepetiniz boş</h1>
        <Button asChild className="mt-6 rounded-full">
          <Link to="/restoranlar">Restoranları keşfet</Link>
        </Button>
      </div>
    );
  }

  if (phoneOrderOnly) {
    return (
      <div className="mx-auto w-full max-w-lg px-4 py-10" data-testid="checkout-phone-only">
        <Phone className="size-10 text-primary" aria-hidden />
        <h1 className="mt-4 text-2xl">Bu işletme siparişleri telefonla alıyor</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          {cart.restaurant.name} uygulama üzerinden sipariş almıyor. İşletmeyi arayıp aşağıdaki
          sepetinizi söylemeniz yeterli; ödemeyi teslimatta işletmeye yaparsınız.
        </p>
        <div className="mt-5 space-y-2 rounded-3xl border border-border/70 bg-card p-4 text-sm shadow-card">
          {cart.lines.map((line) => (
            <div key={lineKey(line)} className="flex justify-between gap-3">
              <span>
                {line.quantity} × {nameWithSize(line.name, line.size)}
              </span>
              <span className="tabular-nums">{formatPrice(line.price * line.quantity)}</span>
            </div>
          ))}
          <div className="flex justify-between border-t border-border pt-2 font-semibold">
            <span>Toplam (yaklaşık)</span>
            <span className="tabular-nums">{formatPrice(cart.total)}</span>
          </div>
        </div>
        {directContact.data?.phone ? (
          <CallButton
            phone={directContact.data.phone}
            businessName={cart.restaurant.name}
            restaurantId={cart.restaurant.id}
            source="checkout"
            className="mt-5"
          />
        ) : (
          <p className="mt-5 rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">
            Bu işletmenin telefon numarası şu an kayıtlı değil. Lütfen daha sonra tekrar deneyin.
          </p>
        )}
        <Button asChild variant="ghost" className="mt-4 w-full rounded-full">
          <Link to="/">Ana sayfaya dön</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="text-3xl">Ödeme</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {cart.restaurant.name} · yaklaşık {cart.restaurant.deliveryMinutes} dk
      </p>

      <div className="mt-6 space-y-3">
        <p className="font-semibold">Teslimat adresi</p>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Yükleniyor…</p>
        ) : isError ? (
          <p className="text-sm text-muted-foreground">
            Adresler yüklenemedi. Sayfayı yenileyip tekrar deneyin.
          </p>
        ) : addresses.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-border bg-card p-8 text-center">
            <p className="text-sm text-muted-foreground">Önce bir teslimat adresi ekleyin.</p>
            <Button asChild className="mt-4 rounded-full">
              <Link to="/adreslerim">Adres ekle</Link>
            </Button>
          </div>
        ) : (
          addresses.map((address) => (
            <label
              key={address.id}
              className={`flex cursor-pointer items-start gap-3 rounded-3xl border bg-card p-4 shadow-card ${
                selectedId === address.id ? "border-primary" : "border-border/70"
              }`}
            >
              <input
                type="radio"
                name="address"
                className="mt-1"
                checked={selectedId === address.id}
                onChange={() => setSelectedId(address.id)}
              />
              <span className="text-sm">
                <span className="block font-semibold">{address.label}</span>
                <span className="block text-muted-foreground">
                  {address.recipient_name} · {address.phone}
                </span>
                <span className="block text-muted-foreground">
                  {address.street}, {address.district}/{address.city}
                </span>
              </span>
            </label>
          ))
        )}
      </div>

      <div className="mt-6 space-y-2">
        <p className="font-semibold">Sipariş notu</p>
        <Textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Kapı zili çalışmıyor, arayabilirsiniz."
          className="rounded-2xl"
        />
      </div>

      {contactPending ? null : direct ? (
        <p
          className="mt-4 rounded-2xl border border-primary/30 bg-primary/5 p-4 text-sm"
          data-testid="checkout-whatsapp-direct"
        >
          <span className="block font-semibold">Sipariş işletmeye WhatsApp'tan gider</span>
          <span className="block text-xs text-muted-foreground">
            Aşağıdaki düğmeye basınca WhatsApp, siparişinizin tüm detaylarıyla (ürünler, fiyatlar,
            adres, not) işletmeye açılır; Gönder'e basmanız yeterli. Siparişiniz uygulamada değil,
            WhatsApp'ta işletmeyle birlikte yürür.
          </span>
        </p>
      ) : PLATFORM_WHATSAPP_ACTIVE ? (
        // 0850 hattı pasifken (bkz. PLATFORM_WHATSAPP_ACTIVE) izin kutusu gösterilmez.
        <label
          className="mt-4 flex items-start gap-3 rounded-2xl border border-border/70 bg-card p-4 text-sm"
          data-testid="checkout-whatsapp-updates"
        >
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-primary"
            checked={whatsappUpdates}
            onChange={(event) => {
              const next = event.target.checked;
              setWhatsappUpdates(next);
              try {
                window.localStorage.setItem(WHATSAPP_UPDATES_KEY, next ? "1" : "0");
              } catch {
                // Hatırlanmasa da bu siparişte seçim geçerli.
              }
            }}
          />
          <span>
            <span className="block font-semibold">Sipariş durumunu WhatsApp'tan bildir</span>
            <span className="block text-xs text-muted-foreground">
              Siparişiniz hazırlanmaya başlayınca, yola çıkınca ya da iptal olursa adresteki telefon
              numarasına SİLVAN CEBİMDE (0850 885 43 98) WhatsApp hesabından mesaj gelir.
            </span>
          </span>
        </label>
      ) : null}

      <div className="mt-6 space-y-3">
        <p className="font-semibold">Ödeme yöntemi</p>
        <div className="flex items-start gap-3 rounded-3xl border border-primary bg-card p-4 shadow-card">
          <input type="radio" name="payment" className="mt-1" checked readOnly />
          <span className="text-sm">
            <span className="block font-semibold">Kapıda ödeme</span>
            <span className="block text-muted-foreground">
              Siparişinizi kurye teslim ederken nakit veya kredi kartıyla ödeyebilirsiniz. Şu an tek
              ödeme yöntemimiz kapıda ödemedir.
            </span>
          </span>
        </div>
      </div>

      <div className="mt-6 rounded-3xl border border-border/70 bg-card p-5 shadow-card">
        <div className="space-y-1.5 text-sm">
          <div className="flex justify-between text-muted-foreground">
            <span>Ara toplam</span>
            <span>{formatPrice(cart.subtotal)}</span>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <span>Teslimat ücreti</span>
            <span>
              {cart.restaurant?.deliveryType === "gel_al"
                ? "Gel-al"
                : cart.deliveryFee === 0
                  ? "Ücretsiz"
                  : formatPrice(cart.deliveryFee)}
            </span>
          </div>
          <div className="flex justify-between border-t border-border pt-3 text-base font-semibold">
            <span>Toplam</span>
            <span>{formatPrice(cart.total)}</span>
          </div>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Ödeme: kapıda ödeme</p>
        {cart.restaurant ? (
          <div className="mt-4">
            <SellerDisclosure restaurantId={cart.restaurant.id} />
          </div>
        ) : null}
        <details className="mt-3 rounded-2xl border border-border/70 p-3 text-xs leading-5 text-muted-foreground">
          <summary className="cursor-pointer font-semibold text-foreground">
            Ön bilgilendirme
          </summary>
          <p className="mt-2">
            Ürünler:{" "}
            {cart.lines.map((l) => `${l.quantity} × ${nameWithSize(l.name, l.size)}`).join(", ")}.
            Toplam (KDV dahil): {formatPrice(cart.total)}; bunun {formatPrice(cart.deliveryFee)}{" "}
            kısmı teslimat ücretidir, başka ücret alınmaz. Ödeme: teslimatta satıcıya kapıda ödeme.
            Yemek ve çabuk bozulan ürünlerde cayma hakkı yoktur (Mesafeli Sözleşmeler Yönetmeliği m.
            15); ayıplı ürün haklarınız saklıdır. Şikâyetlerinizi sipariş sayfasından iletebilir,
            Tüketici Hakem Heyeti ve tüketici mahkemesine başvurabilirsiniz. Platform (aracı hizmet
            sağlayıcı): {platformIdentity.data?.identity.legal_name || "SİLVAN CEBİMDE"}
            {platformIdentity.data?.identity.email
              ? ` · ${platformIdentity.data.identity.email}`
              : ""}
            {platformIdentity.data?.identity.phone
              ? ` · ${platformIdentity.data.identity.phone}`
              : ""}
            . Ön bilgilendirme sürümü {LEGAL_VERSIONS.distance_sales}.0; bu metin ve satıcı
            bilgilerinin o anki kopyası siparişinizle birlikte saklanır.{" "}
            <a href="/yasal/mesafeli-satis" className="underline underline-offset-4">
              Tam metin
            </a>
          </p>
        </details>
        <label className="mt-3 flex items-start gap-2 text-xs text-foreground">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-primary"
            checked={preInfoRead}
            onChange={(event) => setPreInfoRead(event.target.checked)}
          />
          <span>Ön bilgilendirme ve mesafeli satış sözleşmesini okudum, onaylıyorum.</span>
        </label>
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          {direct
            ? "Sipariş özetiniz WhatsApp'ta işletmeye hazır mesaj olarak açılır; sipariş, mesajı gönderip işletme onayladığında kesinleşir. Fiyat, teslimat ve ödeme ayrıntılarını işletmeyle WhatsApp'tan netleştirirsiniz; ödemeyi teslimatta işletmeye yaparsınız. "
            : "Siparişi onayladığınızda toplam tutarı ödeme yükümlülüğü doğar. Ödemeyi kurye teslim sırasında nakit veya kredi kartıyla yaparsınız; sipariş, seçtiğiniz işletme tarafından hazırlanır. "}
          İptal, cayma hakkı ve iade koşulları için{" "}
          <Link to="/iptal-ve-iade" className="underline underline-offset-4">
            İptal ve İade Politikası
          </Link>{" "}
          sayfasını inceleyin.
        </p>
        <Button
          className="mt-5 w-full rounded-full"
          size="lg"
          disabled={
            !selectedId || place.isPending || !cart.meetsMinimum || !preInfoRead || contactPending
          }
          onClick={() => {
            if (direct) {
              sendViaWhatsApp();
              return;
            }
            if (place.isPending || submittingRef.current) return;
            place.mutate();
          }}
        >
          {contactPending
            ? "Hazırlanıyor…"
            : direct
              ? "Siparişi WhatsApp'tan gönder"
              : place.isPending
                ? "Sipariş gönderiliyor…"
                : "Siparişi onayla · Ödeme yükümlülüğü doğar"}
        </Button>
        {verifyPhone ? (
          <PhoneVerificationDialog
            open
            phone={verifyPhone}
            onOpenChange={(open) => {
              if (!open) setVerifyPhone(null);
            }}
            onVerified={() => {
              setVerifyPhone(null);
              toast.success("Telefonunuz doğrulandı.");
              place.mutate();
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
