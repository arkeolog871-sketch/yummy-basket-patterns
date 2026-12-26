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
