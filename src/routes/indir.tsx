import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * Eski indirme adresi. Uygulama Google Play ve App Store'da yayında olduğu
 * için burada APK dosyası sunulmaz; adres mağaza bağlantılarını gösteren
 * /uygulama sayfasına yönlendirir (eski bağlantılar ve yer imleri çalışsın).
 */
export const Route = createFileRoute("/indir")({
  beforeLoad: () => {
    throw redirect({ to: "/uygulama", statusCode: 301 });
  },
});
