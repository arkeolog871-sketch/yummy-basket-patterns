import { useEffect, type ReactNode } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/hooks/useAuth";
import { useAccess } from "@/hooks/useAccess";
import { getMyProfile } from "@/lib/profile.functions";
import { rememberPostLoginIntent } from "@/lib/post-login-intent";
import { hasCompleteFullName } from "@/lib/name-validation";

// Müşterinin gezinebildiği, kayıt zorunluluğu olan yollar. Yasal sayfalar,
// işletme başvurusu, indirme/tanıtım sayfaları ve /kurucu, /vendor/dashboard
// gibi kendi girişini zaten zorunlu kılan paneller bilerek dışarıda —
// "beyaz liste" (yalnızca burada sayılanlar kilitli), ters değil: yeni bir
// genel sayfa eklendiğinde yanlışlıkla kilitlenmez, yanlışlıkla açık kalır.
const GATED_EXACT_PATHS = new Set([
  "/",
  "/restoranlar",
  "/sepet",
  "/odeme",
  "/adreslerim",
  "/siparislerim",
  "/hesabim",
  "/bildirimler",
]);
const GATED_PATH_PREFIXES = ["/restoran/", "/siparis/"];

export function isGatedPath(pathname: string): boolean {
  if (GATED_EXACT_PATHS.has(pathname)) return true;
  return GATED_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

/**
 * Kayıt olmadan anasayfaya (ve diğer müşteri sayfalarına) erişimi engeller.
 * Hazır olma koşulu /auth sayfasının giriş-sonrası yönlendirme koşuluyla
 * birebir aynı: hesap var, e-posta doğrulanmış, müşteri hesabıysa ad soyad
 * tamamlanmış. Bu üçü sağlanmadan kullanıcı hiç bu sayfayı görmez — /auth'a
 * yönlendirilir, oradaki akış tamamlanınca buraya geri döner.
 */
export function HomeAuthGate({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { user, loading: authLoading } = useAuth();
  const access = useAccess();
  const navigate = useNavigate();
  const fetchProfile = useServerFn(getMyProfile);
  const gated = isGatedPath(pathname);
  const isCustomerAccount = !access.isVendor && !access.isFounder && !access.isPageManager;

  const profileQuery = useQuery({
    queryKey: ["my-profile-gate", user?.id ?? "anon"],
    enabled: gated && Boolean(user) && isCustomerAccount,
    queryFn: () => fetchProfile(),
  });

  const loading =
    gated &&
    (authLoading ||
      (Boolean(user) && (access.loading || (isCustomerAccount && profileQuery.isLoading))));

  const ready =
    !gated ||
    (Boolean(user?.email_confirmed_at) &&
      (!isCustomerAccount || hasCompleteFullName(profileQuery.data?.full_name)));

  useEffect(() => {
    if (!gated || loading || ready) return;
    rememberPostLoginIntent(pathname);
    void navigate({ to: "/auth", search: { redirect: pathname }, replace: true });
  }, [gated, loading, ready, pathname, navigate]);

  if (gated && (loading || !ready)) {
    return (
      <div className="mx-auto max-w-lg px-4 py-24 text-center text-sm text-muted-foreground">
        Yükleniyor…
      </div>
    );
  }

  return <>{children}</>;
}
