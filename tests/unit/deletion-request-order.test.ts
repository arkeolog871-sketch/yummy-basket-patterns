import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

/**
 * YAŞANDI (canlı, veritabanı incelemesiyle doğrulandı): bir hesap silme
 * talebi 25 Kasım'da onaylanmıştı — `account_deletion_requests.status`
 * 'approved', `completed_at` dolu. Ama asıl `auth.admin.deleteUser` çağrısı
 * (o zamanki bir FK kusuru yüzünden, bkz. 20261128230000 migration'ı)
 * başarısız olmuştu. Sıra şöyleydi: önce talep 'approved' işaretleniyor,
 * SONRA silme deneniyordu — silme başarısız olunca talep kalıcı olarak
 * "onaylanmış/tamamlanmış" görünüyor ama hesap hâlâ duruyordu. Yalnızca
 * 'pending' talepler işleme alınabildiği için kurucunun tekrar deneme
 * şansı hiç kalmıyordu.
 *
 * Artık sıra ters: hesap önce gerçekten silinir, talep yalnızca BAŞARILI
 * silme sonrasında 'approved' işaretlenir. Silme başarısız olursa talep
 * 'pending' kalır, "Onayla" güvenle tekrar denenebilir.
 */
describe("hesap silme talebi onayı: sıra artık hesap-önce, işaret-sonra", () => {
  const founderFns = read("src/lib/founder.functions.ts");
  const start = founderFns.indexOf("export const reviewDeletionRequest");
  const body = founderFns.slice(start, founderFns.indexOf("export const", start + 1));

  it("deleteUser çağrısı, talebi 'approved' işaretleyen UPDATE'ten ÖNCE geliyor", () => {
    const deleteIdx = body.indexOf("supabaseAdmin.auth.admin.deleteUser(request.user_id)");
    const markApprovedIdx = body.indexOf('status: "approved"');
    expect(deleteIdx).toBeGreaterThan(-1);
    expect(markApprovedIdx).toBeGreaterThan(-1);
    expect(deleteIdx).toBeLessThan(markApprovedIdx);
  });

  it("silme başarısız olursa fırlatılan hata, talebi 'approved' yapan bir yan etki bırakmadan geliyor", () => {
    const deleteErrorThrow = body.indexOf("if (deleteError) throw new Error(deleteError.message);");
    const markApprovedIdx = body.indexOf('status: "approved"');
    expect(deleteErrorThrow).toBeGreaterThan(-1);
    expect(deleteErrorThrow).toBeLessThan(markApprovedIdx);
  });

  it("onay sonrası not yazma başarısız olsa bile (hesap zaten silindiği için) hata fırlatılmıyor — asıl işlem tamamlandı sayılıyor", () => {
    const markErrorIdx = body.indexOf("if (markError) {");
    const afterMark = body.slice(markErrorIdx, markErrorIdx + 200);
    expect(markErrorIdx).toBeGreaterThan(-1);
    expect(afterMark).not.toContain("throw new Error(markError");
    expect(body).toContain("return { ok: true, deleted: true };");
  });
});
