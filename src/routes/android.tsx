import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * Eski kurulum adresi. Uygulama Google Play ve App Store'da yayında olduğu
 * için burada APK dosyası ya da "ana ekrana ekle" anlatımı sunulmaz; adres
 * mağaza bağlantılarını gösteren /uygulama sayfasına yönlendirir (eski
 * bağlantılar ve yer imleri çalışsın).
 */
export const Route = createFileRoute("/android")({
  beforeLoad: () => {
    throw redirect({ to: "/uygulama", statusCode: 301 });
  },
});
