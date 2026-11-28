import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

/**
 * YAŞANDI (canlı): kurucu panelinde "sayfa yöneticisi" rolü almış ve bir
 * yönetim işlemi yapmış bir test hesabı silinemiyordu — "Database error
 * deleting user". Kök neden iki katmanlıydı:
 *
 * 1) audit_logs (değiştirilemez/append-only tablo) actor_id'yi auth.users'a
 *    "ON DELETE SET NULL" ile bağlıyordu. Kullanıcı silinince Postgres'in
 *    otomatik "actor_id'yi NULL yap" güncellemesi audit_logs'un kendi
 *    değiştirilemezlik tetikleyicisine (prevent_mutation) takılıp TÜM silme
 *    işlemini geri alıyordu.
 * 2) account_deletion_requests.reviewed_by hiç "ON DELETE" davranışı
 *    belirtmeden auth.users'a bağlıydı (varsayılan: engeller) — kardeş
 *    sütunlar (business_applications.reviewed_by, page_manager_roles.
 *    granted_by) zaten ON DELETE SET NULL kullanıyordu.
 */
describe("kullanıcı silme: FK engelleri kapatıldı", () => {
  const migration = read("supabase/migrations/20261128230000_fix_user_deletion_fk_blockers.sql");

  it("audit_logs.actor_id'nin FK'si tamamen kaldırılıyor (actor_email zaten kalıcı yedek)", () => {
    expect(migration).toContain(
      "ALTER TABLE public.audit_logs DROP CONSTRAINT IF EXISTS audit_logs_actor_id_fkey;",
    );
  });

  it("account_deletion_requests.reviewed_by artık kardeş sütunlarla aynı şekilde ON DELETE SET NULL", () => {
    expect(migration).toMatch(
      /ADD CONSTRAINT account_deletion_requests_reviewed_by_fkey[\s\S]*ON DELETE SET NULL/,
    );
  });

  it("audit_logs tablosu hâlâ actor_email ile kalıcı insan-okunur kayıt tutuyor", () => {
    const original = read(
      "supabase/migrations/20260820095525_170b8254-fc64-456d-b67f-f17626f97c30.sql",
    );
    expect(original).toContain("actor_email text");
  });
});
