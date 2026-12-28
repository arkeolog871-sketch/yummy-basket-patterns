import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/hooks/useAuth";
import { getMyAccessContext } from "@/lib/vendor.functions";
import { accountPathForAccess } from "@/lib/account-navigation";

export type AccessRole = "founder" | "page_manager" | "vendor" | "customer" | "guest";

/** Rol tabanlı yönlendirme ve panel korumaları için tek doğruluk kaynağı. */
export function useAccess() {
  const { user, loading } = useAuth();
  const fetchAccess = useServerFn(getMyAccessContext);

  const query = useQuery({
    queryKey: ["access-context", user?.id ?? "anon"],
    enabled: Boolean(user),
    queryFn: () => fetchAccess(),
    staleTime: 5_000,
    refetchOnWindowFocus: true,
  });

  const role: AccessRole = !user ? "guest" : (query.data?.role ?? "customer");

  const homePath: "/kurucu" | "/vendor/dashboard" | "/" =
    query.data?.isFounder || query.data?.isPageManager
      ? "/kurucu"
      : query.data?.isVendor
        ? "/vendor/dashboard"
        : "/";

  const accountPath = accountPathForAccess({
    isVendor: query.data?.isVendor ?? false,
    isFounder: query.data?.isFounder ?? false,
    isPageManager: query.data?.isPageManager ?? false,
  });

  return {
    loading: loading || (Boolean(user) && query.isLoading),
    role,
    isFounder: query.data?.isFounder ?? false,
    isPageManager: query.data?.isPageManager ?? false,
    regions: query.data?.regions ?? [],
    /** Panele erişebilen her yetki (sahip veya bölge yöneticisi). */
    canManagePage: Boolean(query.data?.isFounder || query.data?.isPageManager),
    isVendor: query.data?.isVendor ?? false,
    emailVerified: query.data?.emailVerified ?? false,
    restaurantId: query.data?.restaurantId ?? null,
    /** Rolün varsayılan giriş sonrası hedefi. */
    homePath,
    /** Hesabım bağlantısının hedefi; kurucu ve bölge yöneticisi kişisel hesabını korur. */
    accountPath,
  };
}
