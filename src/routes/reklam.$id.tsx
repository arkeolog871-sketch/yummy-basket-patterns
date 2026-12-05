import { createFileRoute, Link } from "@tanstack/react-router";
import { AdPageView } from "@/components/ads/AdPageView";
import { getAdPage } from "@/lib/ad-page.functions";
import { PRODUCTION_OAUTH_ORIGIN } from "@/lib/google-oauth";
import { Button } from "@/components/ui/button";

/** og:image tam adres olmalı: WhatsApp/Facebook göreli adresi yok sayıyor. */
function absoluteImage(raw: string): string {
  if (/^https?:\/\//i.test(raw)) return raw;
  return `${PRODUCTION_OAUTH_ORIGIN}${raw.startsWith("/") ? "" : "/"}${raw}`;
}

/**
 * Reklam sayfası: ana sayfadaki reklama dokununca (tür "Reklam sayfası")
 * açılır. Kayıt duvarının dışında: WhatsApp'tan paylaşılan bağlantıyı
 * hesabı olmayan da görür; "İşletmeye git" ise normal akışa (girişe) döner.
 */
export const Route = createFileRoute("/reklam/$id")({
  loader: async ({ params }) => {
    try {
      const ad = await getAdPage({ data: { id: params.id } });
      return { ad };
    } catch {
      // Geçersiz kimlik ya da geçici hata: "yayında değil" ekranı.
      return { ad: null };
    }
  },
  head: ({ loaderData }) => {
    const ad = loaderData?.ad;
    if (!ad) {
      return {
        meta: [
          { title: "Kampanya bulunamadı — SİLVAN CEBİMDE" },
          { name: "robots", content: "noindex" },
        ],
      };
    }
    const description = (ad.body.trim() || ad.business?.name || "Silvan'da kampanya").slice(0, 160);
    const image = absoluteImage(ad.image_url);
    return {
      meta: [
        { title: `${ad.title} — SİLVAN CEBİMDE` },
        { name: "description", content: description },
        { property: "og:title", content: ad.title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { property: "og:url", content: `${PRODUCTION_OAUTH_ORIGIN}/reklam/${ad.id}` },
        { property: "og:image", content: image },
        { name: "twitter:card", content: "summary_large_image" },
      ],
    };
  },
  component: AdRoute,
});

function AdRoute() {
  const { ad } = Route.useLoaderData();
  if (!ad) {
    return (
      <div className="mx-auto max-w-lg px-4 py-24 text-center">
        <h1 className="text-2xl">Bu kampanya artık yayında değil</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Süresi dolmuş ya da kaldırılmış olabilir. Güncel işletmeler ve kampanyalar ana sayfada.
        </p>
        <Button asChild className="mt-6 rounded-full">
          <Link to="/">Ana sayfaya dön</Link>
        </Button>
      </div>
    );
  }
  return <AdPageView ad={ad} />;
}
