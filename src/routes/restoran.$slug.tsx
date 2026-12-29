import { useEffect, useState } from "react";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Star,
  Clock,
  Bike,
  Plus,
  ShoppingBag,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Loader2,
  ZoomIn,
} from "lucide-react";
import { toast } from "sonner";
import { restaurantDetailQuery } from "@/lib/catalog.queries";
import {
  businessShareCardUrl,
  businessShareDescription,
  businessShareLink,
  businessShareUrl,
  SHARE_CARD_SIZE,
} from "@/lib/share";
import { ShareBusinessButton } from "@/components/share/ShareBusinessButton";
import { getMyReview, submitReview, deleteMyReview } from "@/lib/reviews.functions";
import { reportContent } from "@/lib/compliance.functions";
import { LocationButton } from "@/components/business/LocationButton";
import { CallButton } from "@/components/business/CallButton";
import { canOrderViaWhatsApp } from "@/lib/order-contact";
import { BusinessMap } from "@/components/business/BusinessMap";
import { CategoryAccordion } from "@/components/menu/CategoryAccordion";
import { groupByCategory } from "@/lib/menu-groups";
import { useAuth } from "@/hooks/useAuth";
import { lineKey, useCart } from "@/hooks/useCart";
import { rememberPostLoginIntent } from "@/lib/post-login-intent";
import {
  rememberPendingCartItem,
  takePendingCartItem,
  type PendingCartItem,
} from "@/lib/pending-cart-item";
import { nameWithSize, type PublicProductSize } from "@/lib/product-sizes";
import { formatPrice, formatDateTime, hasListedPrice, PRICE_ON_REQUEST_LABEL } from "@/lib/format";
import { deliverySummary } from "@/lib/delivery";
import { toPublicErrorMessage } from "@/lib/public-error";
import { isBusinessOpen, isWithinHours, hoursLabel, closedReason } from "@/lib/hours";
import { BusinessCover, BusinessMonogram } from "@/components/business/BusinessVisual";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { thumbnailUrl } from "@/lib/media-thumbs";

export const Route = createFileRoute("/restoran/$slug")({
  loader: async ({ context, params }) => {
    const data = await context.queryClient.ensureQueryData(restaurantDetailQuery(params.slug));
    if (!data) throw notFound();
    // Verinin TAMAMI döndürülür: yükleyici verisi sunucudan istemciye taşınır,
    // sorgu önbelleği taşınmaz. Yalnız ad/slogan dönerken telefon açılışta
    // aynı işletme verisini ikinci kez istiyordu (canlı, 4G: 0,6–1,3 sn) ve
    // o sürede "sepete ekle" düğmeleri çalışmıyordu. Ana sayfayla aynı yöntem.
    return { detail: data, loadedAt: Date.now() };
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return {
        meta: [
          { title: "İşletme bulunamadı — SüperCep" },
          { name: "robots", content: "noindex" },
        ],
      };
    }
    const business = loaderData.detail.restaurant;
    const title = `${business.name} — SüperCep`;
    // Paylaşılan bağlantının önizlemesi (WhatsApp, Telegram, Facebook, X):
    // yalnızca adres ya da kapak fotoğrafı değil — sayfanın görünümü
    // (kapak, ad, puan/saat, telefon, menüden ürünler) dikey bir kart olarak.
    const items = loaderData.detail.items ?? [];
    const description = businessShareDescription(business, items);
    const image = businessShareCardUrl(business, items.length);
    const url = businessShareUrl(business.slug);
    // og:url sürümlü: platformlar (Facebook önbelleği og:url'e göre tutar)
    // işletme güncellenince sayfayı yeniden okusun. Canonical sürümsüz.
    const shareLink = businessShareLink(business);
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: "SüperCep" },
        { property: "og:url", content: shareLink },
        { property: "og:title", content: business.name },
        { property: "og:description", content: description },
        { property: "og:image", content: image },
        { property: "og:image:type", content: "image/jpeg" },
        { property: "og:image:width", content: String(SHARE_CARD_SIZE.width) },
        { property: "og:image:height", content: String(SHARE_CARD_SIZE.height) },
        { property: "og:image:alt", content: `${business.name} sayfası: ürünler ve iletişim` },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: business.name },
        { name: "twitter:description", content: description },
        { name: "twitter:image", content: image },
      ],
      links: [{ rel: "canonical", href: url }],
    };
  },
  component: RestaurantDetail,
  notFoundComponent: RestaurantNotFound,
  errorComponent: () => (
    <div className="mx-auto max-w-lg px-4 py-20 text-center">
      <p className="font-semibold">İşletme şu anda yüklenemedi</p>
      <p className="mt-2 text-sm text-muted-foreground">
        Lütfen sayfayı yenileyin veya birazdan tekrar deneyin.
      </p>
    </div>
  ),
});

function RestaurantNotFound() {
  return (
    <div className="mx-auto max-w-lg px-4 py-24 text-center">
      <h1 className="text-2xl">İşletme bulunamadı</h1>
      <p className="mt-3 text-sm text-muted-foreground">
        Bu işletme yayından kalkmış veya bağlantı hatalı olabilir.
      </p>
      <Button asChild className="mt-6 rounded-full">
        <Link to="/restoranlar">İşletmelere dön</Link>
      </Button>
    </div>
  );
}

/** Oturum açılınca bir kez çalışır: girişten önce seçilen ürünü sepete ekletir. */
function AddPendingProduct({
  slug,
  onPending,
}: {
  slug: string;
  onPending: (pending: PendingCartItem) => void;
}) {
  useEffect(() => {
    const pending = takePendingCartItem(slug);
    if (pending) onPending(pending);
    // Seçim okununca silindiği için yalnız işletme değişince yeniden bakılır.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);
  return null;
}

function RestaurantDetail() {
  const { slug } = Route.useParams();
  const loaderData = Route.useLoaderData();
  const { data } = useSuspenseQuery({
    ...restaurantDetailQuery(slug),
    initialData: () =>
      loaderData?.detail.restaurant.slug === slug ? loaderData.detail : undefined,
    initialDataUpdatedAt: () => loaderData?.loadedAt,
  });
  const cart = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [openPhotoIndex, setOpenPhotoIndex] = useState<number | null>(null);
  const [productView, setProductView] = useState<{ id: string; photoOnly: boolean } | null>(null);
  // Bedenli üründe müşterinin seçtiği beden (ürün kimliği → beden).
  const [chosenSizes, setChosenSizes] = useState<Record<string, string>>({});

  if (!data?.restaurant) return <RestaurantNotFound />;
  const restaurant = data.restaurant;
  const categories = Array.isArray(data.categories) ? data.categories : [];
  const items = Array.isArray(data.items) ? data.items : [];
  const viewedProduct = items.find((item) => item.id === productView?.id);
  // Hiç ürün eklenmemiş işletme zaten sipariş alamaz (sepete eklenecek bir
  // şey yok); "yerinde hizmet" bayrağı elle işaretlenmemiş olsa bile aynı
  // şekilde gösterilir — teslimat süresi/ücreti gibi bilgiler yanıltıcı olur.
  const isOnsiteOnly = Boolean(restaurant.onsite_only) || items.length === 0;
  const hasReviews = Number(restaurant.review_count) > 0;
  const gallery = Array.isArray(data.gallery) ? data.gallery : [];
  const reviews = Array.isArray(data.reviews) ? data.reviews : [];
  // "open" sipariş alıp alamayacağını belirler (manuel anahtar + çalışma
  // saati); menüyü soluklaştırmak ve sepete eklemeyi kapatmak için kullanılır.
  // "withinHours" yalnızca çalışma saatine bakar: yalnızca "sipariş alıyor"
  // anahtarı kapalı (vitrin/reklam amaçlı işletme) olan bir işletme, saat
  // içindeyse üstteki rozette/uyarıda "Kapalı" göstermez.
  const open = isBusinessOpen(restaurant);
  const withinHours = isWithinHours(restaurant);
  const hours = hoursLabel(restaurant);

  // groupByCategory tek geçişte dağıtır. Eski hali her kategori için tüm
  // ürünleri tarıyordu (26 kategori × 5.000 ürün = her render'da 130.000
  // karşılaştırma); market vitrinlerinde bu fark hissediliyor.
  const menuGroups = groupByCategory(items, categories, "Diğer");

  const cartRestaurant = {
    id: restaurant.id,
    slug: restaurant.slug,
    name: restaurant.name,
    deliveryFee: Number(restaurant.delivery_fee),
    deliveryType: restaurant.delivery_type,
    minOrder: Number(restaurant.min_order),
    deliveryMinutes: restaurant.delivery_minutes,
  };

  function add(
    item: {
      id: string;
      name: string;
      price: number;
      image_url: string | null;
      in_stock?: boolean;
      sizes?: PublicProductSize[] | null;
    },
    chosenSize: string | null = chosenSizes[item.id] ?? null,
  ) {
    if (isOnsiteOnly) {
      toast.error("Bu işletme sipariş almıyor", {
        description: "Yalnızca yerinde hizmet veriyor.",
      });
      return;
    }
    if (!open) {
      toast.error("İşletme şu an kapalı", { description: closedReason(restaurant) });
      return;
    }
    if (item.in_stock === false) {
      toast.error("Ürün tükendi", { description: `${item.name} şu an sipariş alınamıyor.` });
      return;
    }
    if (!hasListedPrice(item.price)) return;
    const hasSizes = Boolean(item.sizes && item.sizes.length > 0);
    const size = hasSizes ? chosenSize : null;
    if (hasSizes && !item.sizes?.some((entry) => entry.label === size && entry.in_stock)) {
      toast.error("Önce beden seçin", { description: `${item.name} için bir beden seçmelisiniz.` });
      return;
    }
    // Giriş, sepete dokunmadan önce istenir; seçim girişten sonra eklenir.
    if (!user) {
      const path = `/restoran/${slug}`;
      rememberPendingCartItem({ slug, menuItemId: item.id, size });
      rememberPostLoginIntent(path);
      void navigate({ to: "/auth", search: { redirect: path } });
      return;
    }
    const switching = cart.restaurant && cart.restaurant.id !== restaurant.id;
    cart.addItem(cartRestaurant, {
      menuItemId: item.id,
      name: item.name,
      price: Number(item.price),
      imageUrl: item.image_url,
      size,
    });
    toast.success(`${nameWithSize(item.name, size)} sepete eklendi`, {
      description: switching ? "Sepet yeni işletmeye göre sıfırlandı." : undefined,
    });
  }

  function addPending(pending: PendingCartItem) {
    const item = items.find((entry) => entry.id === pending.menuItemId);
    if (!item) {
      toast.error("Seçtiğiniz ürün artık satışta değil");
      return;
    }
    if (pending.size) {
      const size = pending.size;
      setChosenSizes((prev) => ({ ...prev, [item.id]: size }));
    }
    add(item, pending.size);
  }

  return (
    <div>
      {user ? <AddPendingProduct slug={slug} onPending={addPending} /> : null}
      {/* Kapak fotoğrafının üstünde artık hiç yazı yok: işletmeler tanıtım
          görselini (menü, kampanya, logo vb.) metinle örtülmeden
          kullanabiliyor. İşletme adı/etiket/tanıtım yazısı fotoğrafın
          altındaki kendi satırına taşındı. */}
      <div className="relative h-56 w-full overflow-hidden sm:h-72">
        <BusinessCover name={restaurant.name} src={restaurant.cover_image_url} priority className="size-full" />
      </div>

      <div className="mx-auto w-full max-w-6xl px-4">
        <div className="pt-4">
          {/* inline-flex + sabit satır yüksekliği: etiketin satırı yazı tipi
              yüklenince kısalıp altındaki her şeyi yukarı çekiyordu. */}
          <span className="inline-flex h-6 items-center rounded-full bg-muted px-3 align-top text-xs font-semibold text-muted-foreground">
            {restaurant.category}
          </span>
          <div className="mt-3 flex items-center gap-3">
            {restaurant.logo_url ? (
              <img
                src={thumbnailUrl(restaurant.logo_url, "logo")}
                alt={`${restaurant.name} logosu`}
                width={56}
                height={56}
                className="size-14 shrink-0 rounded-full border border-border/70 object-cover shadow-card"
              />
            ) : <BusinessMonogram name={restaurant.name} className="size-14 rounded-full text-lg shadow-card" />}
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2.5">
                <h1 className="truncate text-3xl sm:text-4xl">{restaurant.name}</h1>
                <ShareBusinessButton business={restaurant} />
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{restaurant.tagline}</p>
            </div>
          </div>
        </div>

        <div className="relative z-10 mt-4 flex flex-wrap gap-4 rounded-3xl border border-border/70 bg-card p-4 text-sm shadow-card">
          <span className="flex items-center gap-1.5 font-semibold">
            <Star className="size-4 fill-primary text-primary" />
            {/* Değerlendirmesi olmayan işletmede "0.0 (0 değerlendirme)" yerine. */}
            {hasReviews ? (
              <>
                {Number(restaurant.rating).toFixed(1)}
                <span className="font-normal text-muted-foreground">
                  ({restaurant.review_count} değerlendirme)
                </span>
              </>
            ) : (
              "Yeni işletme"
            )}
          </span>
          {isOnsiteOnly ? null : (
            <>
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <Clock className="size-4" /> {restaurant.delivery_minutes} dk
              </span>
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <Bike className="size-4" />
                {deliverySummary(restaurant.delivery_type, Number(restaurant.delivery_fee))}
              </span>
              <span className="text-muted-foreground">
                Min. sepet {formatPrice(Number(restaurant.min_order))}
              </span>
            </>
          )}
          {hours ? (
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Clock className="size-4" /> {hours}
            </span>
          ) : null}
          {isOnsiteOnly ? (
            <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">
              Yerinde hizmet
            </span>
          ) : (
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                withinHours
                  ? "bg-success text-success-foreground"
                  : "bg-foreground/85 text-background"
              }`}
            >
              {withinHours ? "Şu An Açık" : "Şu An Kapalı"}
            </span>
          )}
          <LocationButton business={restaurant} className="text-muted-foreground" />
        </div>

        <CallButton
          phone={restaurant.contact_phone}
          businessName={restaurant.name}
          className="mt-4"
          whatsapp
          restaurantId={restaurant.id}
        />
        {restaurant.contact_phone && !canOrderViaWhatsApp(restaurant.contact_phone) ? (
          <p
            className="mt-2 px-1 text-sm text-muted-foreground"
            data-testid="business-phone-orders"
          >
            Bu işletme siparişleri telefonla alıyor. Sepetinizi hazırlayıp arayabilirsiniz.
          </p>
        ) : null}

        {isOnsiteOnly ? (
          <div className="mt-4 rounded-3xl border border-border bg-warm px-4 py-3 text-sm text-warm-foreground">
            Yerinde hizmet
          </div>
        ) : withinHours ? null : (
          <div className="mt-4 rounded-3xl border border-border bg-warm px-4 py-3 text-sm text-warm-foreground">
            {closedReason(restaurant)} Sepete ürün ekleyemezsiniz.
          </div>
        )}

        {gallery.length > 0 ? (
          <div className="mt-6">
            <h2 className="text-lg">İşletme galerisi</h2>
            <div className="mt-3 flex gap-3 overflow-x-auto pb-1">
              {gallery.map((photo, index) => (
                <button
                  key={photo.id}
                  type="button"
                  aria-label={`${restaurant.name} işletme fotoğrafını büyüt`}
                  onClick={() => setOpenPhotoIndex(index)}
                  className="shrink-0 overflow-hidden rounded-2xl border border-border/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <img
                    src={photo.url}
                    alt={`${restaurant.name} işletme fotoğrafı`}
                    loading="lazy"
                    // İlk ekrana yakın oldukları için hemen iniyor ve kapak
                    // fotoğrafıyla bant genişliği için yarışıyorlardı.
                    fetchPriority="low"
                    width={160}
                    height={160}
                    className="size-32 object-cover sm:size-40"
                  />
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <Dialog
          open={openPhotoIndex !== null}
          onOpenChange={(next) => setOpenPhotoIndex(next ? openPhotoIndex : null)}
        >
          <DialogContent className="max-w-3xl border-none bg-transparent p-0 shadow-none [&>button]:rounded-full [&>button]:bg-black/60 [&>button]:p-1.5 [&>button]:text-white [&>button]:opacity-100">
            <DialogTitle className="sr-only">{restaurant.name} işletme fotoğrafı</DialogTitle>
            {openPhotoIndex !== null ? (
              <div className="relative">
                <img
                  src={gallery[openPhotoIndex]?.url}
                  alt={`${restaurant.name} işletme fotoğrafı`}
                  className="max-h-[85vh] w-full rounded-2xl object-contain"
                />
                {gallery.length > 1 ? (
                  <>
                    <Button
                      type="button"
                      size="icon"
                      variant="secondary"
                      aria-label="Önceki fotoğraf"
                      className="absolute left-2 top-1/2 size-9 -translate-y-1/2 rounded-full"
                      onClick={() =>
                        setOpenPhotoIndex((openPhotoIndex - 1 + gallery.length) % gallery.length)
                      }
                    >
                      <ChevronLeft className="size-5" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="secondary"
                      aria-label="Sonraki fotoğraf"
                      className="absolute right-2 top-1/2 size-9 -translate-y-1/2 rounded-full"
                      onClick={() => setOpenPhotoIndex((openPhotoIndex + 1) % gallery.length)}
                    >
                      <ChevronRight className="size-5" />
                    </Button>
                  </>
                ) : null}
              </div>
            ) : null}
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(viewedProduct)} onOpenChange={(next) => { if (!next) setProductView(null); }}>
          <DialogContent
            aria-describedby={undefined}
            className="max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-3xl overflow-y-auto rounded-2xl p-5 sm:p-6"
          >
            {viewedProduct ? (
              <>
                <DialogTitle className="pr-8 leading-snug">{viewedProduct.name}</DialogTitle>
                {viewedProduct.image_url ? (
                  <img
                    src={viewedProduct.image_url}
                    alt={`${viewedProduct.name} büyük fotoğraf`}
                    width={1000}
                    height={1000}
                    className={`${productView?.photoOnly ? "max-h-[65dvh]" : "max-h-[45dvh]"} w-full rounded-xl object-contain`}
                  />
                ) : null}
                {productView?.photoOnly ? (
                  <Button variant="outline" onClick={() => setProductView({ id: viewedProduct.id, photoOnly: false })}>
                    Ürün ayrıntılarını göster
                  </Button>
                ) : (
                  <div className="space-y-4">
                    <p className="text-xl font-semibold text-primary">
                      {hasListedPrice(viewedProduct.price) ? formatPrice(Number(viewedProduct.price)) : PRICE_ON_REQUEST_LABEL}
                    </p>
                    {viewedProduct.description ? (
                      <div>
                        <h4 className="mb-2 font-semibold">Ürün hakkında</h4>
                        <p className="whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">{viewedProduct.description}</p>
                      </div>
                    ) : <p className="text-sm text-muted-foreground">Bu ürün için ek açıklama bulunmuyor.</p>}
                    {viewedProduct.in_stock === false ? (
                      <p className="text-sm font-medium text-destructive">Tükendi — şu an sipariş alınamıyor</p>
                    ) : null}
                    {viewedProduct.sizes && viewedProduct.sizes.length > 0 ? (
                      <div>
                        <h4 className="mb-2 font-semibold">Beden / numara seçenekleri</h4>
                        <div className="flex flex-wrap gap-2">
                          {viewedProduct.sizes.map((size) => (
                            <span key={size.label} className={`rounded-full border px-3 py-2 text-sm ${size.in_stock ? "border-border" : "border-dashed text-muted-foreground"}`}>
                              {size.label}{size.in_stock ? "" : " — Tükendi"}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}
                    {viewedProduct.image_url ? (
                      <Button variant="outline" onClick={() => setProductView({ id: viewedProduct.id, photoOnly: true })}>
                        <ZoomIn className="mr-2 size-4" /> Fotoğrafı büyüt
                      </Button>
                    ) : null}
                  </div>
                )}
              </>
            ) : null}
          </DialogContent>
        </Dialog>

        <div className={`grid gap-8 py-10 ${isOnsiteOnly ? "" : "lg:grid-cols-[1fr_320px]"}`}>
          {/* min-w-0: grid öğelerinin varsayılan min-width'i "auto"dur, yani
              içeriğin min-content genişliği kadar küçülebilirler. Ürün adı
              bir zamanlar `truncate` (white-space: nowrap) olduğu için tam
              metin genişliği buraya kadar yayılıyor ve grid kolonunu
              viewport'un ötesine (ör. 490px) şişiriyordu; satırın sağ
              ucundaki "sepete ekle" butonu da ekran dışında kalıp erişilemez
              oluyordu. min-w-0 kolonu viewport'a sabitler; ad artık
              line-clamp-2 ile iki satıra kadar sarıyor. */}
          {/* Sipariş alınamıyorsa (manuel kapalı ya da saat dışı) menü
              soluklaşır; ürünler görünür kalır ama "sepete ekle" düğmeleri
              zaten ayrı ayrı disabled. Vitrin/reklam amaçlı işletmelerde
              (yalnızca manuel kapalı) üstte "Kapalı" rozeti/uyarısı
              görünmez — tek işaret bu soluklaşmadır. */}
          <div className={`min-w-0 ${open ? "" : "opacity-50"}`}>
            {menuGroups.length === 0 ? (
              <div
                className="rounded-3xl border border-border/70 bg-card p-6 text-center shadow-card sm:p-10"
                data-testid="business-empty-showcase"
              >
                <p className="font-semibold">
                  {restaurant.name} ürün ve hizmet listesini henüz paylaşmadı
                </p>
                <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                  {restaurant.contact_phone
                    ? "Bilgi, fiyat ve randevu için aşağıdaki düğmelerden işletmeye doğrudan ulaşabilirsiniz."
                    : "Bilgi için işletmeyi adresinde ziyaret edebilirsiniz."}
                </p>
                {hours || restaurant.mobile_service ? (
                  <dl className="mx-auto mt-4 flex max-w-md flex-wrap justify-center gap-x-6 gap-y-2 text-sm">
                    {hours ? (
                      <div className="flex items-center gap-1.5">
                        <dt className="text-muted-foreground">Çalışma saatleri</dt>
                        <dd className="font-semibold tabular-nums">{hours}</dd>
                      </div>
                    ) : null}
                    {restaurant.mobile_service ? (
                      <div className="flex items-center gap-1.5">
                        <dt className="text-muted-foreground">Hizmet</dt>
                        <dd className="font-semibold">Adrese gelir</dd>
                      </div>
                    ) : null}
                  </dl>
                ) : null}
                {/* Hizmet işletmesinde asıl işlem iletişimdir: düğmeler kartın
                    içinde de durur (sahibin isteği, 25 Aralık 2026). */}
                <CallButton
                  phone={restaurant.contact_phone}
                  businessName={restaurant.name}
                  className="mt-5 justify-center"
                  whatsapp
                  restaurantId={restaurant.id}
                />
                <div className="mt-4 flex justify-center">
                  <LocationButton
                    business={restaurant}
                    className="max-w-full text-sm text-muted-foreground"
                  />
                </div>
              </div>
            ) : (
              <CategoryAccordion
                groups={menuGroups}
                itemKey={(item) => item.id}
                itemsClassName="space-y-3"
                renderItem={(item) => (
                  <div className="flex items-center gap-3 rounded-3xl border border-border/70 bg-background p-4 sm:gap-4">
                    {item.image_url ? (
                      <button
                        type="button"
                        aria-label={`${item.name} fotoğrafını büyüt`}
                        onClick={() => setProductView({ id: item.id, photoOnly: true })}
                        className="relative shrink-0 overflow-hidden rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <img
                        src={item.image_url}
                        alt={item.name}
                        loading="lazy"
                        width={80}
                        height={80}
                        className="size-16 shrink-0 rounded-2xl object-cover sm:size-20"
                        />
                        <span className="absolute bottom-1 right-1 rounded-full bg-background/90 p-1 text-foreground"><ZoomIn className="size-3.5" /></span>
                      </button>
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-2">
                        {/* Ad kırpılmaz: sığmazsa alt satıra sarar, satır
                                yüksekliği gerektiği kadar uzar. `truncate`
                                (white-space: nowrap) gibi min-content genişliğini
                                şişirmediği için satırın sağındaki sepet butonu
                                ekranda kalmaya devam eder. */}
                        <h3 className="min-w-0 text-base font-semibold [overflow-wrap:anywhere]">
                          <button
                            type="button"
                            aria-label={`${item.name} ayrıntılarını göster`}
                            onClick={() => setProductView({ id: item.id, photoOnly: false })}
                            className="rounded-sm text-left underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {item.name}
                          </button>
                        </h3>
                        {item.is_popular ? (
                          <span className="shrink-0 rounded-full bg-warm px-2 py-0.5 text-[11px] font-semibold text-warm-foreground">
                            Popüler
                          </span>
                        ) : null}
                      </div>
                      {item.description ? (
                        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                          {item.description}
                        </p>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setProductView({ id: item.id, photoOnly: false })}
                        aria-label={`${item.name} ürün detayları`}
                        className="mt-1 rounded-sm text-xs font-medium text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        Ayrıntıları gör
                      </button>
                      <p className="mt-2 font-semibold">
                        {hasListedPrice(item.price)
                          ? formatPrice(Number(item.price))
                          : PRICE_ON_REQUEST_LABEL}
                      </p>
                      {item.in_stock === false ? (
                        <p className="mt-1 text-xs font-medium text-destructive">
                          Tükendi — şu an sipariş alınamıyor
                        </p>
                      ) : null}
                      {item.sizes && item.sizes.length > 0 ? (
                        <div
                          role="group"
                          aria-label={`${item.name} beden seçimi`}
                          className="mt-3 flex flex-wrap gap-2"
                        >
                          {item.sizes.map((size) => {
                            const selected = chosenSizes[item.id] === size.label;
                            return (
                              <button
                                key={size.label}
                                type="button"
                                disabled={!size.in_stock}
                                aria-pressed={selected}
                                aria-label={
                                  size.in_stock
                                    ? `${size.label} beden`
                                    : `${size.label} beden tükendi`
                                }
                                onClick={() =>
                                  setChosenSizes((prev) => ({ ...prev, [item.id]: size.label }))
                                }
                                className={`min-h-9 min-w-9 rounded-full border px-3 text-sm font-medium transition-colors ${
                                  selected
                                    ? "border-primary bg-primary text-primary-foreground"
                                    : size.in_stock
                                      ? "border-border bg-card text-foreground"
                                      : "border-dashed border-border text-muted-foreground line-through"
                                }`}
                              >
                                {size.label}
                              </button>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                    <Button
                      size="icon"
                      className="size-10 shrink-0 rounded-full"
                      disabled={
                        isOnsiteOnly ||
                        !open ||
                        item.in_stock === false ||
                        !hasListedPrice(item.price)
                      }
                      aria-label={`${item.name} sepete ekle`}
                      onClick={() => add(item)}
                    >
                      <Plus className="size-5" />
                    </Button>
                  </div>
                )}
              />
            )}
          </div>

          {/* Sipariş alınmayan (ürünsüz / yerinde hizmet) işletmede sepet
              kutusu hiç çizilmez. */}
          {isOnsiteOnly ? null : (
          <aside className="h-fit min-w-0 rounded-3xl border border-border/70 bg-card p-5 shadow-card lg:sticky lg:top-24">
            <h2 className="text-lg">Sepetim</h2>
            {cart.lines.length === 0 || cart.restaurant?.id !== restaurant.id ? (
              <p className="mt-3 text-sm text-muted-foreground">
                Sepetiniz bu işletme için henüz boş. Listeden ürün ekleyin.
              </p>
            ) : (
              <>
                <ul className="mt-4 space-y-3 text-sm">
                  {cart.lines.map((line) => (
                    <li key={lineKey(line)} className="flex justify-between gap-3">
                      <span className="min-w-0">
                        <span className="font-medium">{line.quantity}×</span>{" "}
                        {nameWithSize(line.name, line.size)}
                      </span>
                      <span className="shrink-0 font-medium">
                        {formatPrice(line.price * line.quantity)}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 space-y-1 border-t border-border pt-4 text-sm">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Ara toplam</span>
                    <span>{formatPrice(cart.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Teslimat</span>
                    <span>
                      {cart.restaurant?.deliveryType === "gel_al"
                        ? "Gel-al"
                        : cart.deliveryFee === 0
                          ? "Ücretsiz"
                          : formatPrice(cart.deliveryFee)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1 font-semibold">
                    <span>Toplam</span>
                    <span>{formatPrice(cart.total)}</span>
                  </div>
                </div>
                <Button asChild className="mt-5 w-full rounded-full">
                  <Link to="/sepet">
                    <ShoppingBag className="size-4" /> Sepete git
                  </Link>
                </Button>
              </>
            )}
          </aside>
          )}

          {/* Tek kopya: iki kez basılırsa iki harita örneği ve iki konum
              izleyicisi (watchPosition) aynı anda çalışır. */}
          <div>
            <BusinessMap business={restaurant} />
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-6xl px-4 pb-16">
        <ReviewsSection restaurantId={restaurant.id} reviews={reviews} />
      </div>
    </div>
  );
}

type RestaurantReview = {
  id: string;
  rating: number;
  comment: string | null;
  author_name: string;
  created_at: string;
  verified_order_id?: string | null;
  seller_reply?: string | null;
};

function ReviewsSection({
  restaurantId,
  reviews,
}: {
  restaurantId: string;
  reviews: RestaurantReview[];
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const getMyReviewFn = useServerFn(getMyReview);
  const submitReviewFn = useServerFn(submitReview);
  const deleteMyReviewFn = useServerFn(deleteMyReview);

  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState("");
  const [formOpen, setFormOpen] = useState(false);

  const myReviewQuery = useQuery({
    queryKey: ["my-review", restaurantId, user?.id ?? null],
    queryFn: () => getMyReviewFn({ data: { restaurantId } }),
    enabled: Boolean(user),
  });

  const myReview = myReviewQuery.data;

  function openForm() {
    setRating(myReview?.rating ?? 0);
    setComment(myReview?.comment ?? "");
    setFormOpen(true);
  }

  const submitMutation = useMutation({
    mutationFn: () =>
      submitReviewFn({ data: { restaurantId, rating, comment: comment.trim() || undefined } }),
    onSuccess: () => {
      toast.success(myReview ? "Yorumunuz güncellendi" : "Yorumunuz için teşekkürler");
      setFormOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["my-review", restaurantId] });
      void queryClient.invalidateQueries({ queryKey: ["restaurant"] });
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteMyReviewFn({ data: { restaurantId } }),
    onSuccess: () => {
      toast.success("Yorumunuz silindi");
      setFormOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["my-review", restaurantId] });
      void queryClient.invalidateQueries({ queryKey: ["restaurant"] });
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg">Değerlendirmeler ({reviews.length})</h2>
        {user ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-full"
            onClick={openForm}
          >
            {myReview ? "Yorumumu düzenle" : "Yorum yap"}
          </Button>
        ) : (
          <Button asChild variant="outline" size="sm" className="rounded-full">
            <Link to="/auth">Yorum yapmak için giriş yapın</Link>
          </Button>
        )}
      </div>

      {formOpen ? (
        <div className="mt-4 space-y-3 rounded-3xl border border-border/70 bg-card p-4 shadow-card">
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((value) => (
              <button
                key={value}
                type="button"
                aria-label={`${value} yıldız`}
                onMouseEnter={() => setHoverRating(value)}
                onMouseLeave={() => setHoverRating(0)}
                onClick={() => setRating(value)}
                className="p-0.5"
              >
                <Star
                  className={`size-6 ${
                    value <= (hoverRating || rating)
                      ? "fill-primary text-primary"
                      : "text-muted-foreground"
                  }`}
                />
              </button>
            ))}
          </div>
          <Textarea
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            placeholder="Deneyiminizi paylaşın (opsiyonel)"
            maxLength={600}
            className="rounded-2xl"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              className="rounded-full"
              disabled={rating === 0 || submitMutation.isPending}
              onClick={() => submitMutation.mutate()}
            >
              {submitMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              Gönder
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="rounded-full"
              onClick={() => setFormOpen(false)}
            >
              Vazgeç
            </Button>
            {myReview ? (
              <Button
                type="button"
                variant="ghost"
                className="ml-auto rounded-full text-destructive hover:text-destructive"
                disabled={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate()}
              >
                <Trash2 className="size-4" /> Yorumu sil
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {reviews.length === 0 ? (
        formOpen ? null : (
          <div
            className="mt-4 rounded-3xl border border-dashed border-border bg-card p-5 text-center"
            data-testid="first-review-invite"
          >
            <p className="font-semibold">Bu işletmeyi ilk siz değerlendirin</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
              Deneyiminizi paylaşmanız, doğru işletmeyi arayan komşularınıza yol gösterir.
            </p>
            {user ? (
              <Button type="button" className="mt-4 rounded-full" onClick={openForm}>
                İlk değerlendirmeyi yap
              </Button>
            ) : (
              <Button asChild className="mt-4 rounded-full">
                <Link to="/auth">Değerlendirmek için giriş yapın</Link>
              </Button>
            )}
          </div>
        )
      ) : (
        <ul className="mt-4 space-y-3">
          {reviews.map((review) => (
            <li
              key={review.id}
              className="rounded-3xl border border-border/70 bg-card p-4 shadow-card"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-semibold">
                  {review.author_name}
                  {review.verified_order_id ? (
                    <span className="ml-2 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                      Doğrulanmış sipariş
                    </span>
                  ) : null}
                </span>
                <span className="flex items-center gap-1 text-sm">
                  <Star className="size-4 fill-primary text-primary" />
                  {review.rating}
                </span>
              </div>
              {review.comment ? (
                <p className="mt-2 text-sm text-muted-foreground">{review.comment}</p>
              ) : null}
              {review.seller_reply ? (
                <p className="mt-2 rounded-2xl bg-muted p-3 text-sm">
                  <span className="font-semibold">İşletmenin cevabı: </span>
                  {review.seller_reply}
                </p>
              ) : null}
              <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>{formatDateTime(review.created_at)}</span>
                {user ? <ReportReviewButton reviewId={review.id} /> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const REPORT_REASONS = [
  ["insult", "Hakaret"],
  ["personal_data", "Kişisel veri içeriyor"],
  ["threat", "Tehdit"],
  ["misleading", "Yanıltıcı"],
  ["illegal", "Hukuka aykırı"],
  ["spam", "Spam"],
  ["other", "Diğer"],
] as const;

function ReportReviewButton({ reviewId }: { reviewId: string }) {
  const report = useServerFn(reportContent);
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  if (sent) return <span>Bildirildi</span>;
  if (!open)
    return (
      <button type="button" className="underline" onClick={() => setOpen(true)}>
        Bildir
      </button>
    );
  return (
    <select
      aria-label="Bildirim nedeni"
      className="rounded-lg border border-input bg-background px-2 py-1"
      defaultValue=""
      onChange={async (e) => {
        const reason = e.target.value as (typeof REPORT_REASONS)[number][0];
        if (!reason) return;
        try {
          await report({
            data: { targetType: "review", targetId: reviewId, reason, details: null },
          });
          setSent(true);
          toast.success("Bildiriminiz incelemeye alındı.");
        } catch (err) {
          toast.error(toPublicErrorMessage(err));
        }
      }}
    >
      <option value="">Neden seçin…</option>
      {REPORT_REASONS.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}
