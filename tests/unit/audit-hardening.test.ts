import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_FOUNDER_CONTACT } from "@/hooks/useSiteSettings";

const migration = readFileSync(
  "drizzle/migrations/0012_revoke_anon_writes_and_ad_tracking.sql",
  "utf8",
);

describe("güvenlik sıkılaştırması (tarama sonrası)", () => {
  it("reklam sayacını tarayıcıya kapatır, herkese açık banner fonksiyonlarına dokunmaz", () => {
    expect(migration).toMatch(
      /REVOKE EXECUTE ON FUNCTION public\.track_advertisement\(uuid, text\) FROM PUBLIC, anon, authenticated/,
    );
    expect(migration).not.toMatch(/REVOKE[^;]*get_active_banners/);
    expect(migration).not.toMatch(/REVOKE[^;]*expire_stale_advertisements/);
  });

  it("anonim yazma izinlerini kaldırır, okuma iznine dokunmaz", () => {
    expect(migration).toContain("REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES");
    expect(migration).not.toMatch(/REVOKE[^;]*SELECT/);
  });

  it("kodda yalnız kurumsal iletişim bilgisi var", () => {
    expect(DEFAULT_FOUNDER_CONTACT).toEqual({
      founder_contact_phone: "0850 885 43 98",
      founder_contact_email: "silvancebimde@gmail.com",
    });
  });
});

describe("sabit hatlı işletmeler siparişi telefonla alır", () => {
  it("sunucu uygulama içi siparişi reddeder, ödeme sayfası arama ekranı gösterir", () => {
    const orders = readFileSync("src/lib/orders.functions.ts", "utf8");
    expect(orders).toMatch(
      /if \(!canOrderViaWhatsApp\(restaurant\.contact_phone\)\) throw new Error\(PHONE_ORDER_ONLY_MESSAGE\)/,
    );
    const checkout = readFileSync("src/routes/odeme.tsx", "utf8");
    expect(checkout).toContain("const phoneOrderOnly = directContact.isSuccess && !direct;");
    expect(checkout).toContain('data-testid="checkout-phone-only"');
  });
});
