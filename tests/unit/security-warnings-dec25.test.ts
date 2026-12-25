import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  canTakeOverDeviceToken,
  isComplaintFinal,
  isIncidentReopen,
  isOrderFinal,
  isRefundFinal,
  notInList,
  ORDER_FINAL_STATUSES,
} from "@/lib/record-finality";
import { maskIpAddress } from "@/lib/trusted-ip";

const read = (path: string) => readFileSync(path, "utf8");
const migration = read("drizzle/migrations/0021_close_dec25_security_warnings.sql");

describe("sonuçlanmış kayıtlar yeniden açılamaz", () => {
  it("teslim edilmiş ve iptal edilmiş sipariş kilitli, süren sipariş değil", () => {
    expect(isOrderFinal("delivered")).toBe(true);
    expect(isOrderFinal("cancelled")).toBe(true);
    expect(isOrderFinal("pending")).toBe(false);
    expect(isOrderFinal("on_the_way")).toBe(false);
    expect(notInList(ORDER_FINAL_STATUSES)).toBe("(delivered,cancelled)");
  });

  it("sonuçlanmış şikâyet ve karara bağlanmış iade kilitli", () => {
    expect(isComplaintFinal("RESOLVED")).toBe(true);
    expect(isComplaintFinal("REJECTED")).toBe(true);
    expect(isComplaintFinal("REFUNDED")).toBe(true);
    expect(isComplaintFinal("PLATFORM_REVIEW")).toBe(false);
    expect(isRefundFinal("approved")).toBe(true);
    expect(isRefundFinal("partially_approved")).toBe(true);
    expect(isRefundFinal("rejected")).toBe(true);
    expect(isRefundFinal("seller_review")).toBe(false);
  });

  it("kapatılmış güvenlik olayı yeniden açılamaz", () => {
    expect(isIncidentReopen("closed", "open")).toBe(true);
    expect(isIncidentReopen("closed", "contained")).toBe(true);
    expect(isIncidentReopen("closed", "closed")).toBe(false);
    expect(isIncidentReopen("contained", "open")).toBe(false);
  });

  it("sipariş durumu yalnız koşullu güncellemeyle değişir, stok iptal başına bir kez döner", () => {
    const vendor = read("src/lib/vendor.functions.ts");
    const founder = read("src/lib/founder.functions.ts");
    for (const source of [vendor, founder]) {
      expect(source).toMatch(/\.not\("status", "in", notInList\(ORDER_FINAL_STATUSES\)\)/);
    }
    expect(vendor).not.toContain("wasAlreadyCancelled");
  });

  it("şikâyet, iade ve olay kararları koşullu yazılır ve veritabanında da kilitlidir", () => {
    const fns = read("src/lib/compliance-review.functions.ts");
    expect(fns).toMatch(/notInList\(COMPLAINT_FINAL_STATUSES\)/);
    expect(fns).toMatch(/notInList\(REFUND_FINAL_STATUSES\)/);
    expect(fns).toMatch(/isIncidentReopen\(current\.status, data\.status\)/);
    expect(migration).toMatch(/complaints_final_status/);
    expect(migration).toMatch(/refund_requests_decision_locked/);
    expect(migration).toMatch(/security_incidents_closed_locked/);
  });
});

describe("kayıt sahibi inceleme alanlarını ve başka işletmenin verisini yazamaz", () => {
  it("başvuru, silme talebi ve belge eklerken inceleme alanları boş olmalı", () => {
    expect(migration).toMatch(
      /"Applicants create own applications"[\s\S]*?reviewed_at IS NULL[\s\S]*?reviewed_by IS NULL[\s\S]*?founder_note IS NULL/,
    );
    expect(migration).toMatch(
      /"Users can insert own deletion request"[\s\S]*?status = 'pending'[\s\S]*?reviewed_by IS NULL[\s\S]*?completed_at IS NULL/,
    );
    expect(migration).toMatch(
      /"bd vendor insert"[\s\S]*?starts_with\(storage_path, restaurant_id::text \|\| '\/'\)/,
    );
  });

  it("şikâyet geçmişinde rol, yazanın gerçek rolüne bağlı", () => {
    expect(migration).toMatch(/complaint_events\.actor_role = 'customer'/);
    expect(migration).toMatch(/complaint_events\.actor_role = 'seller'/);
  });

  it("belge yalnız işletmenin kendi klasöründen açılır", () => {
    const fns = read("src/lib/compliance-review.functions.ts");
    const open = fns.slice(fns.indexOf("export const openBusinessDocument"));
    expect(open.slice(0, 1200)).toMatch(/startsWith\(`\$\{doc\.restaurant_id\}\/`\)/);
  });

  it("ürün yalnız kendi işletmesinin kategorisine bağlanır", () => {
    expect(migration).toMatch(/menu_items_category_owner/);
    expect(migration).toMatch(/c\.restaurant_id = NEW\.restaurant_id/);
  });
});

describe("gizlenen kayıtlar ve kişisel veriler", () => {
  it("pasif kategori, pasif bölge ve satışa kapalı ürün herkese açık okunmaz", () => {
    expect(migration).toMatch(/app_categories_public_read[\s\S]*?USING \(is_active = true\)/);
    expect(migration).toMatch(/service_areas_public_read[\s\S]*?USING \(is_active = true\)/);
    expect(migration).toMatch(/menu_items_public_read[\s\S]*?is_available = true/);
  });

  it("işlem günlüğüne ve panele tam IP adresi gitmez", () => {
    expect(maskIpAddress("88.230.14.77")).toBe("88.230.14.0");
    expect(maskIpAddress("2a02:4e0:2d12:9f1::1")).toBe("2a02:4e0:2d12::");
    const audit = read("src/lib/audit.server.ts");
    expect(audit).toMatch(/ip: maskIpAddress\(/);
    expect(audit).not.toMatch(/ip: getRequestHeader/);
    expect(read("src/lib/audit.functions.ts")).toMatch(/ip: maskIpAddress\(ip\)/);
  });

  it("hâlâ yetkili olan birinin bildirim kaydı devralınamaz", () => {
    expect(canTakeOverDeviceToken(true)).toBe(false);
    expect(canTakeOverDeviceToken(false)).toBe(true);
    const push = read("src/lib/staff-push.functions.ts");
    expect(push).not.toMatch(/\.eq\("token", data\.token\)\s*\.neq\("user_id", context\.userId\);/);
    expect(push).toMatch(/canTakeOverDeviceToken\(await isStaffUser\(holder\.user_id\)\)/);
  });
});
