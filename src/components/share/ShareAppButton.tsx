import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useHydrated, useRouterState } from "@tanstack/react-router";
import { Share, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShareSheet } from "@/components/share/ShareSheet";
import { restaurantDetailQuery } from "@/lib/catalog.queries";
import {
  appSharePayload,
  businessShareImage,
  businessSharePayload,
  businessSlugFromPath,
  type ShareableBusiness,
} from "@/lib/share";

/** iPhone/iPad (iPadOS kendini Mac gibi tanıtır; dokunmatik noktadan ayrılır). */
function isAppleTouchDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

/**
 * Üst menüdeki paylaş düğmesi. Bulunduğu sayfaya göre paylaşır:
 *
 * - İşletme sayfasında o işletmeyi: bağlantının önizlemesi işletmenin kartı
 *   (kapak görseli, logo, puan, saat, telefon, menü). YAŞANDI: düğme her
 *   sayfada uygulamanın tanıtımını paylaşıyordu; işletme sayfasında üstteki
 *   düğmeye basan kişi işletme yerine uygulama kartını gönderiyordu.
 * - Diğer sayfalarda uygulamanın kendisini: akıllı indirme adresi (/uygulama).
 *
 * İşletme verisi sayfanın kendi sorgusundan (aynı önbellek anahtarı) gelir;
 * ek istek yapılmaz. Veri henüz yoksa uygulama paylaşılır.
 *
 * Önceden bu yerde metin ayarları (T) düğmesi vardı; kullanıcı isteğiyle
 * kaldırıldı. Kaydedilmiş metin tercihleri (useTextPrefs) cihazda geçerli
 * kalmaya devam ediyor.
 */
export function ShareAppButton() {
  const [open, setOpen] = useState(false);
  const [apple, setApple] = useState(false);
  useEffect(() => setApple(isAppleTouchDevice()), []);
  const Icon = apple ? Share : Share2;

  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const slug = businessSlugFromPath(pathname);
  const detail = useQuery({
    ...restaurantDetailQuery(slug ?? ""),
    enabled: Boolean(slug),
  });
  // Sunucu işletme verisini biliyor, tarayıcı ilk çizimde henüz bilmiyor:
  // etiket bağlanana kadar iki tarafta da aynı (uygulama) kalsın.
  const hydrated = useHydrated();
  const business = (hydrated && slug ? detail.data?.restaurant : null) as
    | ShareableBusiness
    | null
    | undefined;

  return (
    <>
      <Button
        type="button"
        variant="default"
        size="icon"
        className="rounded-full shadow-sm"
        aria-label={business ? `${business.name} sayfasını paylaş` : "Uygulamayı paylaş"}
        title="Paylaş"
        onClick={() => setOpen(true)}
      >
        <Icon className="size-5" />
      </Button>
      {business ? (
        <ShareSheet
          open={open}
          onOpenChange={setOpen}
          payload={businessSharePayload(business)}
          previewImage={businessShareImage(business)}
          subtitle={business.tagline}
        />
      ) : (
        <ShareSheet
          open={open}
          onOpenChange={setOpen}
          payload={appSharePayload()}
          previewImage="/app-icon-192.png"
          subtitle="Uygulamayı arkadaşlarınla paylaş"
        />
      )}
    </>
  );
}
