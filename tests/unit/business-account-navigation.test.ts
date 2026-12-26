import { describe, expect, it } from "vitest";
import {
  accountPathForAccess,
  shouldShowFounderAccountChooser,
  usesBusinessPanelAsAccount,
} from "@/lib/account-navigation";

describe("İşletme hesabı yönlendirmesi", () => {
  it("kurucu olmayan işletme hesabını doğrudan işletme paneline gönderir", () => {
    const access = { isVendor: true, isFounder: false };
    expect(usesBusinessPanelAsAccount(access)).toBe(true);
    expect(accountPathForAccess(access)).toBe("/vendor/dashboard");
  });

  it("kurucu hesabının kişisel Hesabım alanını korur", () => {
    const access = { isVendor: true, isFounder: true };
    expect(usesBusinessPanelAsAccount(access)).toBe(false);
    expect(accountPathForAccess(access)).toBe("/hesabim");
  });

  it("müşteri ve işletmesiz sayfa yöneticisini kişisel hesabına gönderir", () => {
    expect(accountPathForAccess({ isVendor: false, isFounder: false })).toBe("/hesabim");
    expect(accountPathForAccess({ isVendor: false, isFounder: true })).toBe("/hesabim");
  });
});


describe("Kurucu Hesabım bölümleri", () => {
  it("kurucuya sekme seçilmeden üç bölümlü açılışı gösterir", () => {
    expect(shouldShowFounderAccountChooser({ isFounder: true }, undefined)).toBe(true);
  });

  it("kurucu kişisel hesap sekmesini seçtiğinde mevcut hesap içeriğini gösterir", () => {
    expect(shouldShowFounderAccountChooser({ isFounder: true }, "profil")).toBe(false);
    expect(shouldShowFounderAccountChooser({ isFounder: true }, "siparisler")).toBe(false);
  });

  it("diğer kullanıcıların kişisel hesap açılışını değiştirmez", () => {
    expect(shouldShowFounderAccountChooser({ isFounder: false }, undefined)).toBe(false);
  });
});
