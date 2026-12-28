/**
 * İşletme hesaplarında kişisel Hesabım alanı yerine işletme paneli açılır.
 * Kurucu ve bölge yöneticisi bilinçli olarak muaf tutulur: aynı hesapla
 * kişisel hesabına, (varsa) işletme paneline ve yönetim paneline gidebilir.
 */
export type AccountNavigationAccess = {
  isVendor: boolean;
  isFounder: boolean;
  /** Kurucunun bölge yetkisi verdiği yönetici. */
  isPageManager: boolean;
};

export function usesBusinessPanelAsAccount(access: AccountNavigationAccess): boolean {
  return access.isVendor && !access.isFounder && !access.isPageManager;
}

export function accountPathForAccess(
  access: AccountNavigationAccess,
): "/hesabim" | "/vendor/dashboard" {
  return usesBusinessPanelAsAccount(access) ? "/vendor/dashboard" : "/hesabim";
}

/**
 * Panel yetkisi olanların (kurucu, bölge yöneticisi) Hesabım açılışı bölüm
 * seçtirir; sekme seçiliyse kişisel hesap açılır.
 */
export function shouldShowAccountChooser(
  access: Pick<AccountNavigationAccess, "isFounder" | "isPageManager">,
  tab: string | undefined,
): boolean {
  return (access.isFounder || access.isPageManager) && tab === undefined;
}
