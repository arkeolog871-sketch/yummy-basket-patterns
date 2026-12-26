/**
 * İşletme hesaplarında kişisel Hesabım alanı yerine işletme paneli açılır.
 * Kurucu bilinçli olarak muaf tutulur: aynı hesapla kişisel hesabına,
 * işletme paneline ve sayfa yöneticisi paneline gidebilir.
 */
export type AccountNavigationAccess = {
  isVendor: boolean;
  isFounder: boolean;
};

export function usesBusinessPanelAsAccount(access: AccountNavigationAccess): boolean {
  return access.isVendor && !access.isFounder;
}

export function accountPathForAccess(
  access: AccountNavigationAccess,
): "/hesabim" | "/vendor/dashboard" {
  return usesBusinessPanelAsAccount(access) ? "/vendor/dashboard" : "/hesabim";
}

/** Kurucunun Hesabım açılışı üç bölümü gösterir; sekme seçiliyse kişisel hesap açılır. */
export function shouldShowFounderAccountChooser(
  access: Pick<AccountNavigationAccess, "isFounder">,
  tab: string | undefined,
): boolean {
  return access.isFounder && tab === undefined;
}
