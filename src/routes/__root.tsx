import type { ErrorComponentProps } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { supabase } from "@/integrations/supabase/client";
import { AuthProvider } from "@/hooks/useAuth";
import { CartProvider } from "@/hooks/useCart";
import { SiteSettingsProvider } from "@/hooks/useSiteSettings";
import { Header } from "@/components/layout/Header";
import { BottomNavigation, showBottomNavigation } from "@/components/layout/BottomNavigation";
import { Footer } from "@/components/layout/Footer";
import { IosHomeScreenGuide } from "@/components/iphone/IosHomeScreenGuide";
import { Toaster } from "@/components/ui/sonner";
import { AppRealtimeBridge } from "@/hooks/useAppRealtime";
import { GoogleOAuthRelayBridge } from "@/components/auth/GoogleOAuthRelayBridge";
import { HomeAuthGate } from "@/components/auth/HomeAuthGate";
import { RegistrationWelcomeSheet } from "@/components/auth/RegistrationWelcomeSheet";
import { OpenInAppPrompt } from "@/components/app/OpenInAppPrompt";
import { LegalConsentGate } from "@/components/legal/LegalConsentGate";
import { ErrorCollector } from "@/components/system/ErrorCollector";
import { AppErrorBoundary } from "@/components/system/AppErrorBoundary";
import { getPublicSupabaseEnv, publicEnvInlineScript } from "@/lib/public-env";
import { markNativeShell, nativeShellMarkerInlineScript } from "@/lib/native-shell";
import { installIosFullScreen, iosShellMarkerInlineScript } from "@/lib/ios-full-screen";
import { textPrefsInlineScript } from "@/lib/text-prefs";
import { fcmTokenCatcherInlineScript } from "@/lib/native-push";
import { APP_SCROLL_ID } from "@/lib/app-scroll";
import { TextPrefsProvider } from "@/hooks/useTextPrefs";
import { installMapsSchemeGuard } from "@/lib/maps";
import { installTelSchemeGuard } from "@/lib/ios";
import { clearUserScopedQueries, installQueryPersistence } from "@/lib/query-persist";
import { whenRouteTreeHydrated } from "@/lib/route-hydration";
import {
  installStaleChunkReload,
  isStaleChunkError,
  reloadForStaleChunk,
} from "@/lib/stale-chunk-reload";

function supabasePreconnect(): Array<{ rel: string; href: string; crossOrigin: "anonymous" }> {
  try {
    const origin = new URL(getPublicSupabaseEnv().VITE_SUPABASE_URL).origin;
    return [{ rel: "preconnect", href: origin, crossOrigin: "anonymous" }];
  } catch {
    return [];
  }
}

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Sayfa bulunamadı</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Aradığınız sayfa yok veya taşınmış olabilir.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Ana sayfaya dön
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  // Yeni sürüm yayınlandıktan sonra eski sayfa dosyası bulunamadı: sayfa bir
  // kez yenilenip yeni sürüme geçer (bkz. stale-chunk-reload.ts).
  const staleChunk = isStaleChunkError(error);
  useEffect(() => {
    if (staleChunk && reloadForStaleChunk()) return;
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error, staleChunk]);

  if (staleChunk) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <p className="text-sm text-muted-foreground">Uygulama güncelleniyor…</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">Sayfa yüklenemedi</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Bir şeyler ters gitti. Sayfayı yenileyebilir veya ana sayfaya dönebilirsiniz.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Tekrar dene
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Ana sayfaya dön
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      // Google Search Console site ownership verification; removing it drops the verification.
      {
        name: "google-site-verification",
        content: "R9lKYGQaY-RnD221gTUSxMJq0PXKpnXEd9L71M-88v0",
      },
      { title: "SİLVAN CEBİMDE — Silvan'ın yerel işletmeleri tek uygulamada" },
      {
        name: "description",
        content: "Silvan'daki yerel işletmeleri tek yerde bulun: yemek, market, giyim, usta, taksi ve daha fazlası. İşletmeyi arayın, WhatsApp'tan yazın veya sipariş verin.",
      },
      // Sayfa zemini (krem); tema yüklenince useSiteSettings koyu/açık zemine çeker.
      { name: "theme-color", content: "#f4edda" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { name: "apple-mobile-web-app-title", content: "SİLVAN CEBİMDE" },
      { name: "format-detection", content: "telephone=yes" },
      { property: "og:title", content: "SİLVAN CEBİMDE — Silvan'ın yerel işletmeleri tek uygulamada" },
      {
        property: "og:description",
        content: "Silvan'daki yerel işletmeleri tek yerde bulun: yemek, market, giyim, usta, taksi ve daha fazlası. İşletmeyi arayın, WhatsApp'tan yazın veya sipariş verin.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", type: "image/png", href: "/favicon.png" },
      { rel: "preload", as: "image", href: "/logo-mark.png" },
      { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "preconnect", href: "https://maps.googleapis.com" },
      // Açılıştaki ayar/kategori sorguları doğrudan veritabanına gidiyor;
      // bağlantı (DNS + TLS) sayfa yüklenirken önceden açılsın.
      ...supabasePreconnect(),
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600;9..144,700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    // suppressHydrationWarning: native kabukta satır içi betik, React
    // bağlanmadan önce <html>'e data-native-shell ekliyor.
    <html lang="tr" suppressHydrationWarning>
      <head>
        {/* Native kabuk işareti İLK betik: düzen ilk boyamadan önce kurulsun. */}
        <script
          dangerouslySetInnerHTML={{ __html: nativeShellMarkerInlineScript() }}
          suppressHydrationWarning
        />
        {/* iPhone kabuğu işareti: AYRI betik, yukarıdaki işaretlemeye dokunmaz.
            Alt boşluk düzeltmesi yalnız bu işaretle çalışır (ios-full-screen.ts). */}
        <script
          dangerouslySetInnerHTML={{ __html: iosShellMarkerInlineScript() }}
          suppressHydrationWarning
        />
        {/* Yazı ayarı (boyut, yazı tipi, karşıtlık) ilk boyamadan önce. */}
        <script
          dangerouslySetInnerHTML={{ __html: textPrefsInlineScript() }}
          suppressHydrationWarning
        />
        <script
          dangerouslySetInnerHTML={{ __html: publicEnvInlineScript() }}
          suppressHydrationWarning
        />
        {/* Android uygulaması bildirim jetonunu React'ten önce gönderebiliyor;
            jeton yalnız bellekte tutulur, yetkili açmadıkça sunucuya gitmez. */}
        <script
          dangerouslySetInnerHTML={{ __html: fcmTokenCatcherInlineScript() }}
          suppressHydrationWarning
        />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function AppChrome() {
  const [framed, setFramed] = useState(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const bottomNavigation = showBottomNavigation(pathname);

  useEffect(() => {
    setFramed(window.self !== window.top);
    markNativeShell();
  }, []);

  // iPhone uygulamasında sayfa ekranın altına kadar insin; başka her yerde
  // (tarayıcı, Android) hiçbir şey yapmaz. Bkz. ios-full-screen.ts.
  useEffect(() => installIosFullScreen(), []);

  return (
    <div
      className="flex min-h-screen w-full max-w-full flex-col overflow-x-clip"
      data-app-frame={framed ? "true" : undefined}
      data-app-shell
    >
      <Header />
      {/*
        İçerik alanı. Tarayıcıda sıradan bir sarmalayıcı: belge kayar, başlık
        yapışkan kalır. iOS ve Android uygulamasında (html[data-native-shell])
        KAYAN ALAN budur: belge sabit durur, başlık akışta en üstte kalır.
        Bkz. styles.css, native-shell.ts.

        id + data-scroll-restoration-id: router yeni sayfada bu alanı başa
        alır, geri dönüşte eski konumunu geri yükler (router.tsx →
        scrollToTopSelectors).
      */}
      <div
        id={APP_SCROLL_ID}
        data-app-scroll
        data-scroll-restoration-id={APP_SCROLL_ID}
        className={`flex w-full min-w-0 flex-1 flex-col${bottomNavigation ? " customer-bottom-content" : ""}`}
      >
        {/* min-w-0: flex öğesinin min-genişliği "auto" olduğundan, içindeki geniş
            intrinsic görseller (ör. width=1280 kapak) sayfayı viewport'un dışına
            taşırıyordu. min-w-0 ile ana içerik viewport'a küçülür, yatay kaydırma
            oluşmaz. */}
        <main className="w-full min-w-0 flex-1">
          <HomeAuthGate>
            <Outlet />
          </HomeAuthGate>
        </main>
        {framed ? null : <Footer />}
      </div>
      {bottomNavigation ? <BottomNavigation /> : null}
      {framed ? null : <IosHomeScreenGuide />}
      <RegistrationWelcomeSheet />
    </div>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const standaloneChrome =
    pathname.startsWith("/kurucu") ||
    pathname === "/sifre-sifirlama" ||
    pathname === "/android" ||
    pathname === "/iphone";

  // Son bilinen yetki/profil/ayar/işletme listesi telefondan hemen yüklenir;
  // sayfa sunucuyu beklemeden çizilir, veriler arka planda tazelenir (bkz.
  // query-persist.ts). Sayfa bileşeni bu düzenden SONRA bağlanır; önbelleğe
  // ondan önce yazmak sunucunun bastığından farklı içerik çizdirir (React
  // #418), bu yüzden en alttaki sayfa bağlanınca çalışır.
  useLayoutEffect(() => {
    let stop: (() => void) | undefined;
    const cancel = whenRouteTreeHydrated(() => {
      stop = installQueryPersistence(queryClient);
    });
    return () => {
      cancel();
      stop?.();
    };
  }, [queryClient]);

  useEffect(() => {
    try {
      const { data } = supabase.auth.onAuthStateChange((event) => {
        if (event === "SIGNED_OUT") clearUserScopedQueries();
        if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
        router.invalidate();
        if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
      });
      return () => data.subscription.unsubscribe();
    } catch (error) {
      console.error("[auth-bridge]", error);
      return undefined;
    }
  }, [router, queryClient]);

  useEffect(() => installStaleChunkReload(), []);

  useEffect(() => {
    const stopMaps = installMapsSchemeGuard();
    const stopTel = installTelSchemeGuard();
    return () => {
      stopMaps();
      stopTel();
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <AppErrorBoundary>
        <TextPrefsProvider>
          <AuthProvider>
            <SiteSettingsProvider>
              <CartProvider>
                <AppErrorBoundary>
                  {standaloneChrome ? (
                    <div className="min-h-screen">
                      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
                      <Outlet />
                    </div>
                  ) : (
                    <AppChrome />
                  )}
                </AppErrorBoundary>
                <AppRealtimeBridge />
                <OpenInAppPrompt />
                <GoogleOAuthRelayBridge />
                <LegalConsentGate />
                <ErrorCollector />
                <Toaster />
              </CartProvider>
            </SiteSettingsProvider>
          </AuthProvider>
        </TextPrefsProvider>
      </AppErrorBoundary>
    </QueryClientProvider>
  );
}
