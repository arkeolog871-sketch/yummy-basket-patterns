import { describe, expect, it } from "vitest";
import {
  accountPathForAccess,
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
