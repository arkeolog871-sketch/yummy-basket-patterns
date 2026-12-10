import { describe, expect, it } from "vitest";
import { shouldOpenRegistrationWelcome } from "@/lib/registration-welcome";

const anonymousHome = {
  authLoading: false,
  isAuthenticated: false,
  pathname: "/",
  dismissed: false,
};

describe("açılış kayıt penceresi", () => {
  it("giriş yapmamış ziyaretçiye ana sayfada açılır", () => {
    expect(shouldOpenRegistrationWelcome(anonymousHome)).toBe(true);
  });

  it("oturum kontrolü bitmeden açılmaz", () => {
    expect(shouldOpenRegistrationWelcome({ ...anonymousHome, authLoading: true })).toBe(false);
  });

  it("giriş yapmış kullanıcıya açılmaz", () => {
    expect(shouldOpenRegistrationWelcome({ ...anonymousHome, isAuthenticated: true })).toBe(false);
  });

  it("kapatıldığında aynı gezintide yeniden açılmaz", () => {
    expect(shouldOpenRegistrationWelcome({ ...anonymousHome, dismissed: true })).toBe(false);
  });

  it("kayıt/giriş sayfasının üzerinde ikinci pencere açmaz", () => {
    expect(shouldOpenRegistrationWelcome({ ...anonymousHome, pathname: "/auth" })).toBe(false);
  });

  it("işletme başvurusunun kendi giriş ekranının üzerinde açılmaz", () => {
    expect(
      shouldOpenRegistrationWelcome({ ...anonymousHome, pathname: "/isletme-basvuru" }),
    ).toBe(false);
  });

  it("doğrudan işletme sayfasına gelen anonim ziyaretçiyi de karşılar", () => {
    expect(
      shouldOpenRegistrationWelcome({ ...anonymousHome, pathname: "/restoran/asil-bufe" }),
    ).toBe(true);
  });
});
