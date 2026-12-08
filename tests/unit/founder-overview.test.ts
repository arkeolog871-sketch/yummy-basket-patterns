import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../..");

function read(relative: string): string {
  return readFileSync(join(ROOT, relative), "utf8");
}

function codeOnly(relative: string): string {
  return read(relative)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

const functions = codeOnly("src/lib/founder.functions.ts");
const panel = codeOnly("src/components/founder/OverviewPanel.tsx");
const route = codeOnly("src/routes/kurucu.tsx");
const detailFunctions = codeOnly("src/lib/founder-overview-detail.functions.ts");
const detailDialog = codeOnly("src/components/founder/OverviewDetailDialog.tsx");

/**
 * Özet, toplam kullanıcı ve cihaz sayısı gibi hesap geneli bilgiyi
 * gösteriyor. Bölge yöneticisinin yetkisi kendi bölgesiyle sınırlı, bu
 * yüzden hem sunucu hem arayüz tarafında sahibe kapatılmış olmalı.
 */
describe("kurucu özeti yetkiyle sınırlı", () => {
  it("sunucu fonksiyonu sahiplik doğruluyor", () => {
    const start = functions.indexOf("export const getFounderOverview");
    expect(start).toBeGreaterThan(-1);
    const body = functions.slice(start, start + 600);
    expect(body).toContain("requireSupabaseAuth");
    expect(body).toContain("assertFounder");
  });

  it("panel yalnızca sahibe çiziliyor", () => {
    expect(route).toContain("<OverviewPanel />");
    // Özet "Bugün" bölümünde ve yine yalnız sahibe (Bugün bölümü de yalnız sahibe açık).
    expect(route).toMatch(
      /activeSection\.id === "bugun" && isOwner \?[\s\S]{0,120}<OverviewPanel \/>/,
    );
  });
});

describe("kurucu özeti harekete geçiriyor", () => {
  it("vitrini boş ve WhatsApp bildirimi kapalı işletmeleri ayrı ayrı hesaplıyor", () => {
    expect(functions).toContain("emptyCatalog");
    expect(functions).toContain("withoutWhatsApp");
  });

  it("uyarılar işletme adlarını taşıyor, yalnızca sayı değil", () => {
    // "3 işletme boş" bir şey yaptırmaz; hangileri olduğu yaptırır.
    expect(functions).toMatch(/emptyCatalog: emptyCatalog\.map\(\(row\) => row\.name\)/);
    expect(functions).toMatch(/withoutWhatsApp: withoutWhatsApp\.map\(\(row\) => row\.name\)/);
  });

  it("Genel durum açılır pencerede değil, Bugün ekranında doğrudan görünüyor", () => {
    expect(panel).not.toContain("menuOpen");
    expect(panel).not.toContain("<DialogContent");
    expect(panel).toContain("Genel durum");
  });

  it("Bekleyen işler'de olanlar Genel durum'da tekrar edilmiyor", () => {
    // Açık sipariş, vitrini boş ve bildirim alamayan işletme yapılacak iş olarak
    // Bugün > Bekleyen işler'de; burada yalnız dört genel sayı kalıyor.
    const metrics = [...panel.matchAll(/metric: "(\w+)"/g)].map((match) => match[1]);
    expect(metrics).toEqual(["users", "whatsapp", "businesses", "orders"]);
    expect(panel).not.toContain("Açık sipariş");
    expect(panel).not.toContain("emptyCatalog");
    expect(panel).not.toContain("withoutWhatsApp");
  });

  it("az yer tutuyor: tek satırda dört sütun", () => {
    expect(panel).toContain("grid grid-cols-4");
  });

  it("sütuna dokununca ayrıntı listesi açılıyor", () => {
    expect(panel).toContain("onOpen={() => setDetail(cell.metric)}");
    expect(panel).toContain("<OverviewDetailDialog metric={detail}");
  });

  it("açılır pencere türü ve sunucu doğrulayıcısı yeni iki listeyi tanıyor", () => {
    expect(detailDialog).toMatch(/"emptyCatalog"/);
    expect(detailDialog).toMatch(/"withoutWhatsApp"/);
    expect(detailFunctions).toMatch(/"emptyCatalog"/);
    expect(detailFunctions).toMatch(/"withoutWhatsApp"/);
  });

  it("özet yüklenemezse panelin geri kalanı ayakta kalıyor", () => {
    expect(panel).toContain("Panelin geri kalanı çalışmaya devam ediyor");
  });
});

describe("kurucu özeti WhatsApp kapsamını doğru sayıyor", () => {
  /**
   * WhatsApp'tan doğrudan sipariş: siparişin işletmeye gitmesi için cep
   * numarası yeterli, 0850 bildirim ayarı sayılmaz (ayarı açtığı halde sayaç
   * düşmüyor şikâyeti). Sabit hatlı işletme WhatsApp kapsamında sayılmaz.
   */
  it("WhatsApp kapsamı yalnız cep numarasına bakar", () => {
    expect(functions).toContain(
      "const withoutWhatsApp = active.filter((row) => !toWhatsAppId(row.contact_phone));",
    );
    expect(functions).not.toContain("!row.whatsapp_order_alerts ||");
    expect(functions).not.toMatch(/fcm_tokens|push_subscriptions/);
  });
});
