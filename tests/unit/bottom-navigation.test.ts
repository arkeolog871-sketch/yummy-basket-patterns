import { describe, expect, it } from "vitest";
import { showBottomNavigation } from "@/components/layout/BottomNavigation";
import { isGatedPath } from "@/components/auth/HomeAuthGate";

describe("Müşteri alt gezinmesi", () => {
  it.each(["/", "/kategoriler", "/restoranlar", "/restoran/dallas", "/sepet", "/hesabim"])("%s müşteri gezinmesini gösterir", (path) => {
    expect(showBottomNavigation(path)).toBe(true);
  });
  it.each(["/vendor/dashboard", "/vendor/urunler", "/kurucu", "/kurucu-giris", "/reklam/ornek"])("%s kendi panelini korur", (path) => {
    expect(showBottomNavigation(path)).toBe(false);
  });
  it("kategoriler herkese açık kalır, sepet ve hesap giriş ister", () => {
    expect(isGatedPath("/kategoriler")).toBe(false);
    expect(isGatedPath("/sepet")).toBe(true);
    expect(isGatedPath("/hesabim")).toBe(true);
  });
});