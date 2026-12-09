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

  it("kurucunun e-posta adresi kodda gömülü değil", () => {
    expect(DEFAULT_FOUNDER_CONTACT.founder_contact_email).toBe("");
  });
});
