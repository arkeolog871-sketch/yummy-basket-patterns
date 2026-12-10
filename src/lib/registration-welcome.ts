/**
 * Açılıştaki kayıt penceresi yalnızca giriş yapmamış ziyaretçiye gösterilir.
 * /auth zaten kayıt/giriş sayfasıdır; orada ikinci bir kayıt katmanı açılmaz.
 * Kapatma durumu yalnız bileşenin yaşam süresince tutulur: sayfa yeniden
 * açıldığında (yeni ziyaret) pencere yeniden gösterilir.
 */
export function shouldOpenRegistrationWelcome({
  authLoading,
  isAuthenticated,
  pathname,
  dismissed,
}: {
  authLoading: boolean;
  isAuthenticated: boolean;
  pathname: string;
  dismissed: boolean;
}): boolean {
  return !authLoading && !isAuthenticated && !dismissed && pathname !== "/auth";
}
