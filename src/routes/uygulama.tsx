import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { APP_STORE_URL, PLAY_STORE_URL } from "@/lib/app-links";
import { isNativeShell } from "@/lib/native-shell";
import { APP_SHARE_DESCRIPTION, APP_SHARE_IMAGE, APP_SHARE_URL } from "@/lib/share";

/**
 * Uygulama indirme QR kodunun açtığı akıllı adres:
 * https://uygulamamcebimde.online/uygulama
 *
 * - Android → Google Play, iPhone/iPad → App Store (sayfa çizilmeden, belge
 *   başındaki betikle; QR okutan kişi bekletilmez).
 * - Bilgisayar → iki mağaza düğmesi ve telefonla okutulacak QR kod.
 * - Uygulamanın içinden açılırsa yönlendirilmez.
 *
 * Basılı QR'lar (public/qr/) bu adresi gösteriyor; adres DEĞİŞMEMELİ.
 */
// QR hedefi: https://uygulamamcebimde.online/uygulama

const PLAY_FROM_QR = `${PLAY_STORE_URL}&referrer=${encodeURIComponent("utm_source=qr&utm_medium=print")}`;

const redirectScript = `(function(){try{var w=window;if(w.SilvanNative||(w.Capacitor&&w.Capacitor.isNativePlatform&&w.Capacitor.isNativePlatform()))return;var u=navigator.userAgent||"";if(/Android/i.test(u)){location.replace(${JSON.stringify(PLAY_FROM_QR)});return;}if(/iPhone|iPad|iPod/i.test(u)||(/Macintosh/i.test(u)&&navigator.maxTouchPoints>1)){location.replace(${JSON.stringify(APP_STORE_URL)});}}catch(e){}})();`;

export const Route = createFileRoute("/uygulama")({
  head: () => ({
    meta: [
      { title: "SİLVAN CEBİMDE uygulamasını indir" },
      {
        name: "description",
        content:
          "SİLVAN CEBİMDE uygulamasını Google Play veya App Store'dan indirin. Silvan'ın yerel işletmeleri tek uygulamada.",
      },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "SİLVAN CEBİMDE" },
      { property: "og:url", content: APP_SHARE_URL },
      { property: "og:title", content: "SİLVAN CEBİMDE uygulamasını indir" },
      { property: "og:description", content: APP_SHARE_DESCRIPTION },
      { property: "og:image", content: APP_SHARE_IMAGE },
      { property: "og:image:type", content: "image/jpeg" },
      { property: "og:image:width", content: "1080" },
      { property: "og:image:height", content: "1350" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: APP_SHARE_IMAGE },
    ],
    scripts: [{ children: redirectScript }],
  }),
  component: UygulamaPage,
});

function StoreButton({ href, label, sub }: { href: string; label: string; sub: string }) {
  return (
    <a
      href={href}
      className="flex w-full items-center justify-center gap-3 rounded-2xl bg-foreground px-5 py-3.5 text-background shadow-card transition hover:opacity-90"
    >
      <span className="flex flex-col items-start leading-tight">
        <span className="text-[11px] opacity-80">{sub}</span>
        <span className="text-lg font-semibold">{label}</span>
      </span>
    </a>
  );
}

function UygulamaPage() {
  const [inApp, setInApp] = useState(false);
  useEffect(() => setInApp(isNativeShell()), []);

  return (
    <div className="mx-auto flex min-h-[70vh] w-full max-w-md flex-col items-center px-4 py-12 text-center">
      <img
        src="/app-icon-192.png"
        alt="SİLVAN CEBİMDE"
        width={88}
        height={88}
        className="size-22 rounded-[24px] shadow-card"
      />
      <h1 className="font-display mt-5 text-3xl font-semibold tracking-tight">
        SİLVAN CEBİMDE uygulaması
      </h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        Silvan'ın yerel işletmeleri tek uygulamada: ürünler, hizmetler, sipariş ve iletişim.
      </p>

      {inApp ? (
        <div className="mt-8 w-full rounded-3xl border border-border bg-card p-6">
          <p className="font-semibold">Zaten uygulamadasınız</p>
          <Link
            to="/"
            className="mt-3 inline-block text-sm text-primary underline-offset-4 hover:underline"
          >
            Ana sayfaya dön
          </Link>
        </div>
      ) : (
        <>
          <div className="mt-8 flex w-full flex-col gap-3">
            <StoreButton href={PLAY_FROM_QR} sub="Android için" label="Google Play" />
            <StoreButton href={APP_STORE_URL} sub="iPhone için" label="App Store" />
          </div>
          <div className="mt-10 rounded-3xl border border-border bg-white p-5 shadow-card">
            <img
              src="/qr/uygulama-qr.svg"
              alt="Uygulamayı indirmek için telefonunuzla okutun"
              width={220}
              height={220}
              className="size-[220px]"
            />
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Telefonunuzun kamerasıyla okutun; cihazınıza uygun mağaza açılır.
          </p>
        </>
      )}
    </div>
  );
}
