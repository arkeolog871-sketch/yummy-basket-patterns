import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Android uygulamasında "Siparişi WhatsApp'tan gönder" WhatsApp'ı açmadan ana
 * sayfaya dönüyordu: wa.me, yalnız harita adreslerini kabul eden yerel köprüye
 * (SilvanNative.openMaps) veriliyor, köprü onu sessizce yok sayıyordu.
 */
const HREF = "https://wa.me/905466963133?text=Merhaba%20d%C3%BCnya";
const MAPS = "https://www.google.com/maps/search/?api=1&query=Silvan";

function stubWindow(extra: Record<string, unknown> = {}, ua = "Mozilla/5.0") {
  const location = { href: "", assign: vi.fn() };
  const open = vi.fn(() => null as unknown);
  const openMaps = vi.fn();
  vi.stubGlobal("navigator", { userAgent: ua });
  vi.stubGlobal("window", { open, location, ...extra });
  return { location, open, openMaps };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("WhatsApp bağlantısı", () => {
  it("Android uygulamasında harita köprüsüne değil WebView yönlendirmesine gider", async () => {
    const openMaps = vi.fn();
    const { location, open } = stubWindow({ SilvanNative: { openMaps } });
    const { openWhatsAppHref } = await import("@/lib/open-contact");
    expect(openWhatsAppHref(HREF)).toBe(true);
    expect(location.href).toBe(HREF);
    expect(openMaps).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it("iPhone uygulamasında bir kez window.open ile açılır", async () => {
    const { location, open } = stubWindow({
      Capacitor: { isNativePlatform: () => true, getPlatform: () => "ios" },
    });
    const { openWhatsAppHref } = await import("@/lib/open-contact");
    expect(openWhatsAppHref(HREF)).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
    expect(location.href).toBe("");
    expect(location.assign).not.toHaveBeenCalled();
  });

  it("tarayıcıda yeni sekme açılırsa sayfa yerinde kalır, engellenirse aynı sekme", async () => {
    const win = { opener: {} as unknown };
    const first = stubWindow();
    first.open.mockReturnValue(win);
    const { openWhatsAppHref } = await import("@/lib/open-contact");
    expect(openWhatsAppHref(HREF)).toBe(true);
    expect(first.location.assign).not.toHaveBeenCalled();
    expect(win.opener).toBeNull();

    const blocked = stubWindow();
    expect(openWhatsAppHref(HREF)).toBe(true);
    expect(blocked.location.assign).toHaveBeenCalledWith(HREF);
  });

  it("wa.me dışındaki adresleri açmaz", async () => {
    const { open, location } = stubWindow();
    const { openWhatsAppHref } = await import("@/lib/open-contact");
    expect(openWhatsAppHref("https://evil.example/wa.me/905466963133")).toBe(false);
    expect(openWhatsAppHref("javascript:alert(1)")).toBe(false);
    expect(open).not.toHaveBeenCalled();
    expect(location.href).toBe("");
  });
});

describe("harici bağlantı Android köprüsü", () => {
  it("köprü yalnız harita adreslerinde kullanılır", async () => {
    const openMaps = vi.fn();
    const { location } = stubWindow({ SilvanNative: { openMaps } }, "SilvanCebimde Android");
    const { openExternalUrl } = await import("@/lib/maps");
    expect(openExternalUrl(MAPS)).toBe(true);
    expect(openMaps).toHaveBeenCalledWith(MAPS);

    expect(openExternalUrl("https://example.com/site")).toBe(true);
    expect(openMaps).toHaveBeenCalledTimes(1);
    expect(location.href).toBe("https://example.com/site");
  });
});
