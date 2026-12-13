import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const migration = read(
  "drizzle/migrations/0018_second_step_for_all_staff_policies_and_ad_expiry.sql",
);

describe("yönetici ve admin kayıtları ikinci adım olmadan açılmaz", () => {
  it("kurucu ve admin rolüne dayanan her kural ikinci adımı şart koşar", () => {
    expect(migration).toContain("(founder|admin)");
    expect(migration).toContain("AND public.founder_second_step_ok())");
    expect(migration).toMatch(/schemaname IN \('public', 'storage'\)/);
  });

  it("süre dolumu dışarıdan çağrılamaz ve herkese açık okuma bir şey yazmaz", () => {
    expect(migration).toMatch(
      /REVOKE ALL ON FUNCTION public\.expire_stale_advertisements\(\) FROM PUBLIC, anon, authenticated/,
    );
    expect(read("src/routes/api/v1/banners.ts")).not.toContain("expire_stale_advertisements");
    const list = read("src/lib/advertisements.functions.ts");
    expect(list.indexOf("assertFounder(")).toBeLessThan(
      list.indexOf('supabaseAdmin.rpc("expire_stale_advertisements")'),
    );
  });
});

describe("sayaçlar yalnız doğrulanmış hesaptan ilerler", () => {
  it("reklam sayacı oturumsuz istekte yazmaz, hesap başına tekilleşir", () => {
    const route = read("src/routes/api/v1/banners.$id.track.ts");
    const guard = route.indexOf("if (!caller) return json({ ok: true });");
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(route.indexOf('rpc("track_advertisement"'));
    expect(route).toContain("allowRateLimitedForAccount(");
    expect(read("src/lib/advertisements.ts")).not.toContain("sendBeacon(");
  });

  it("yönlendirme kaydı oturumsuz istekte yazmaz", () => {
    const fn = read("src/lib/contact-events.functions.ts");
    const guard = fn.indexOf("if (!caller) return { ok: true as const };");
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(fn.indexOf('.from("contact_events").insert('));
  });

  it("oturumsuz hata bildiriminin metni günlüğe yazılmaz", () => {
    const server = read("src/lib/errors.server.ts");
    const body = server.slice(server.indexOf("export function logAnonymousClientError"));
    expect(body).not.toMatch(/message:|path:/);
  });
});
