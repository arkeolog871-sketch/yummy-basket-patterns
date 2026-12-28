import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  accountPathForAccess,
  shouldShowAccountChooser,
  usesBusinessPanelAsAccount,
} from "@/lib/account-navigation";

describe("İşletme hesabı yönlendirmesi", () => {
  it("kurucu olmayan işletme hesabını doğrudan işletme paneline gönderir", () => {
    const access = { isVendor: true, isFounder: false, isPageManager: false };
    expect(usesBusinessPanelAsAccount(access)).toBe(true);
    expect(accountPathForAccess(access)).toBe("/vendor/dashboard");
  });

  it("kurucu hesabının kişisel Hesabım alanını korur", () => {
    const access = { isVendor: true, isFounder: true, isPageManager: false };
    expect(usesBusinessPanelAsAccount(access)).toBe(false);
    expect(accountPathForAccess(access)).toBe("/hesabim");
  });

  it("müşteri ve işletmesiz sayfa yöneticisini kişisel hesabına gönderir", () => {
    expect(accountPathForAccess({ isVendor: false, isFounder: false, isPageManager: false })).toBe(
      "/hesabim",
    );
    expect(accountPathForAccess({ isVendor: false, isFounder: true, isPageManager: false })).toBe(
      "/hesabim",
    );
  });

  it("işletmesi de olan bölge yöneticisi Hesabım'da bölüm seçer, işletme paneline sıkışmaz", () => {
    const access = { isVendor: true, isFounder: false, isPageManager: true };
    expect(usesBusinessPanelAsAccount(access)).toBe(false);
    expect(accountPathForAccess(access)).toBe("/hesabim");
  });
});

describe("Panel yetkisi olanların Hesabım bölümleri", () => {
  it("kurucuya sekme seçilmeden üç bölümlü açılışı gösterir", () => {
    expect(shouldShowAccountChooser({ isFounder: true, isPageManager: false }, undefined)).toBe(
      true,
    );
  });

  it("kurucu kişisel hesap sekmesini seçtiğinde mevcut hesap içeriğini gösterir", () => {
    expect(shouldShowAccountChooser({ isFounder: true, isPageManager: false }, "profil")).toBe(
      false,
    );
    expect(shouldShowAccountChooser({ isFounder: true, isPageManager: false }, "siparisler")).toBe(
      false,
    );
  });

  it("bölge yöneticisi de bölüm seçer: panele giden kapı burada", () => {
    const manager = { isFounder: false, isPageManager: true };
    expect(shouldShowAccountChooser(manager, undefined)).toBe(true);
    expect(shouldShowAccountChooser(manager, "profil")).toBe(false);
    const page = readFileSync(resolve(__dirname, "../../src/routes/hesabim.tsx"), "utf8");
    expect(page).toContain('isFounder ? "Kurucu paneli" : "Yönetici paneli"');
  });

  it("diğer kullanıcıların kişisel hesap açılışını değiştirmez", () => {
    expect(shouldShowAccountChooser({ isFounder: false, isPageManager: false }, undefined)).toBe(
      false,
    );
  });
});
