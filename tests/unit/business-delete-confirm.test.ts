import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { deleteBlockerMessage, namesMatchForDelete } from "@/lib/business-delete";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

/**
 * YAŞANDI: kurucu panelinde çöp kutusuna tek dokunuş, sipariş geçmişi
 * olmayan işletmeyi onaysız ve geri dönüşsüz siliyordu; "Asil Büfe"
 * yanlışlıkla silindi. Artık önce gizleme, kalıcı silme ayrı ve adı
 * yazılarak onaylanıyor.
 */
describe("işletme silme onayı", () => {
  it("ad eşleşmesi boşluk ve Türkçe büyük/küçük harf farkını yok sayar", () => {
    expect(namesMatchForDelete("ASİL BÜFE", "Asil Büfe")).toBe(true);
    expect(namesMatchForDelete("  asil   büfe ", "Asil Büfe")).toBe(true);
    expect(namesMatchForDelete("Asil", "Asil Büfe")).toBe(false);
    expect(namesMatchForDelete("", "Asil Büfe")).toBe(false);
    expect(namesMatchForDelete(undefined, "Asil Büfe")).toBe(false);
  });

  it("sunucu: varsayılan yalnızca gizler; kalıcı silme gizli işletme ve ad onayı ister", () => {
    const fns = read("src/lib/founder.functions.ts");
    const body = fns.slice(
      fns.indexOf("export const deleteBusiness"),
      fns.indexOf("export const moveRestaurant"),
    );
    expect(body).toContain('mode: z.enum(["hide", "permanent"]).default("hide")');
    expect(body).toContain(".update({ is_active: false })");
    expect(body).toContain('throw new Error("Kalıcı silmeden önce işletmeyi yayından kaldırın.")');
    expect(body).toContain("namesMatchForDelete(data.confirmName, business.name)");
    // Kalıcı silme yolu yalnızca bu kontrollerden sonra.
    expect(body.indexOf('.delete().eq("id", data.id)')).toBeGreaterThan(
      body.indexOf("namesMatchForDelete(data.confirmName"),
    );
  });

  it("panel: çöp kutusu doğrudan silmiyor, onay penceresi açıyor", () => {
    const panel = read("src/routes/kurucu.tsx");
    expect(panel).not.toContain("onClick={() => deleteMutation.mutate(business.id)}");
    expect(panel).toContain("<BusinessDeleteDialog");
    expect(panel).toContain('deleteMutation.mutate({ id, mode: "hide" })');
    const dialog = read("src/components/founder/BusinessDeleteDialog.tsx");
    expect(dialog).toContain("disabled={!canDelete || pending}");
  });
});

describe("işletme sayfasından silme ve doğru engel mesajı", () => {
  it("işletme sayfasının Bilgiler sekmesinde de yayından kaldır / kalıcı sil var", () => {
    const panel = read("src/routes/kurucu.tsx");
    expect(panel).toContain('data-testid="business-danger-zone"');
    expect(panel).toMatch(/view\.kind === "edit" && editTarget \? \(/);
  });

  it("sayfada gizleyince form da gizli olur (sonraki Kaydet yeniden yayınlamasın), silince listeye dönülür", () => {
    const panel = read("src/routes/kurucu.tsx");
    expect(panel).toContain(
      "if (result?.softHidden) setForm((prev) => ({ ...prev, is_active: false }));",
    );
    expect(panel).toContain("else onCloseForm();");
  });

  it("silmeyi engelleyen kayıt doğru adlandırılıyor", () => {
    const fk = (table: string) =>
      `update or delete on table "restaurants" violates foreign key constraint "${table}_restaurant_id_fkey" on table "${table}"`;
    expect(deleteBlockerMessage(fk("orders"))).toContain("sipariş geçmişi");
    expect(deleteBlockerMessage(fk("order_fee_lines"))).toContain("sipariş geçmişi");
    expect(deleteBlockerMessage(fk("refund_requests"))).toContain("iade talebi");
    expect(deleteBlockerMessage(fk("complaints"))).toContain("şikayet");
    expect(deleteBlockerMessage("bilinmeyen")).toContain("bağlı kayıtlar");
  });
});

describe("onay kutusu ne yazılacağını gösteriyor, klavye doldurmasına kapalı", () => {
  it("ad açıkça gösteriliyor, otomatik doldurma kapalı, eşleşmezse uyarı", () => {
    const dialog = read("src/components/founder/BusinessDeleteDialog.tsx");
    expect(dialog).toContain("Onaylamak için şunu yazın:");
    expect(dialog).toContain('autoComplete="off"');
    expect(dialog).toContain('autoCorrect="off"');
    expect(dialog).toContain("spellCheck={false}");
    expect(dialog).toContain("Ad eşleşmiyor.");
  });
});
