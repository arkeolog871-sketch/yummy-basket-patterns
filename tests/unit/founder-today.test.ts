import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { founderSectionBadges, istanbulDayStart } from "@/lib/founder-today";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

describe("Bugün ekranı", () => {
  it("gün İstanbul saatine göre başlıyor", () => {
    // İstanbul 01:30 (UTC 22:30, önceki gün) → İstanbul günü 4 Aralık.
    expect(istanbulDayStart(new Date("2026-12-03T22:30:00Z")).toISOString()).toBe(
      "2026-12-03T21:00:00.000Z",
    );
    // İstanbul 23:59 (UTC 20:59) → aynı gün.
    expect(istanbulDayStart(new Date("2026-12-04T20:59:00Z")).toISOString()).toBe(
      "2026-12-03T21:00:00.000Z",
    );
  });

  it("rozetler yalnız sahibin sıfırlayabileceği işleri sayıyor", () => {
    expect(founderSectionBadges({ applications: 3, deletions: 1, errors: 2 })).toEqual({
      bugun: 6,
      isletmeler: 3,
      kullanicilar: 1,
    });
    expect(founderSectionBadges(undefined)).toEqual({});
  });

  it("sunucu bugünkü sayıları ve açık hata sayısını döndürüyor", () => {
    const source = read("src/lib/founder.functions.ts");
    expect(source).toContain("today: { users: userToday, orders: orderToday }");
    expect(source).toMatch(/errors: openErrors/);
    expect(source).toMatch(/from\("app_errors"\)[\s\S]{0,120}\.eq\("resolved", false\)/);
  });

  it("her bekleyen iş tek dokunuşla doğru yere gidiyor; sıfır olan gizleniyor", () => {
    const panel = read("src/components/founder/TodayPanel.tsx");
    expect(panel).toContain('onOpen({ section: "isletmeler", tab: "basvurular" })');
    expect(panel).toContain('onOpen({ section: "kullanicilar", tab: "silme-talepleri" })');
    expect(panel).toContain('onOpen({ section: "siparisler" })');
    expect(panel).toContain('navigate({ to: "/sistem-hatalari" })');
    // Vitrini boş / cep numarası yok İşletmeler bölümüne taşındı.
    expect(panel).not.toContain("withoutWhatsApp");
    expect(panel).not.toContain("emptyCatalog");
    const gaps = read("src/components/founder/BusinessGapsBar.tsx");
    expect(gaps).toContain('metric: "emptyCatalog"');
    expect(gaps).toContain('metric: "withoutWhatsApp"');
    expect(read("src/routes/kurucu.tsx")).toContain("<BusinessGapsBar />");
    expect(panel).toContain(".filter((task) => task.count > 0)");
    expect(panel).toContain("Bekleyen iş yok.");
  });

  it("hızlı işlemler: Rehber (0850 pasif, WhatsApp Business) ve işletme ekle", () => {
    const panel = read("src/components/founder/TodayPanel.tsx");
    expect(panel).toContain('onOpen({ section: "kullanicilar", tab: "rehber" })');
    expect(panel).not.toContain("Duyuru gönder");
    // İşletme ekle doğrudan yeni işletme formunu açar.
    expect(panel).toContain('search: { bolum: "isletmeler", sekme: "isletmeler", yeni: "1" }');
  });

  it("hızlı işlemlerde Öne çıkanlar: pencere açılıyor, tek dokunuşla ekle/çıkar", () => {
    const panel = read("src/components/founder/TodayPanel.tsx");
    expect(panel).toContain('label="Öne çıkanlar"');
    expect(panel).toContain("onClick={() => setFeaturedOpen(true)}");
    expect(panel).toContain(
      "<FeaturedBusinessesDialog open={featuredOpen} onOpenChange={setFeaturedOpen} />",
    );
    const dialog = read("src/components/founder/FeaturedBusinessesDialog.tsx");
    expect(dialog).toContain("mutation.mutate({ id: business.id, featured: next })");
    expect(dialog).toContain('queryKey: ["admin-data"]');
  });

  it("Öne çıkanlar: sayı sınırı yok, il/ilçe/kategori filtresi var", () => {
    const dialog = read("src/components/founder/FeaturedBusinessesDialog.tsx");
    expect(dialog).not.toMatch(/slice\(0,|İlk 50/);
    expect(dialog).toContain("<BusinessListFilters");
    expect(dialog).toContain("filterBusinesses(candidates, list)");
    // Pencere kendi alanında kayar; işaret yoksa uygulamada devamı yüklenmez.
    expect(dialog).toContain("data-scroll-root");
    expect(dialog).toContain("<LoadMore");
    const source = read("src/lib/founder.functions.ts");
    const start = source.indexOf("export const listAdminData");
    const body = source.slice(start, source.indexOf("export const listAdminOrders"));
    expect(body).toContain("fetchAllPages(");
    expect(body).not.toContain(".limit(");
  });

  it("öne çıkarma işlemi yalnız kurucuya açık ve denetim kaydına yazılıyor", () => {
    const source = read("src/lib/founder.functions.ts");
    const start = source.indexOf("export const setBusinessFeatured");
    expect(start).toBeGreaterThan(-1);
    const body = source.slice(start, start + 1500);
    expect(body).toContain("requireSupabaseAuth");
    expect(body).toContain("await assertFounder(");
    expect(body).toContain('action: data.featured ? "business.feature" : "business.unfeature"');
    expect(body).toContain(".update({ is_featured: data.featured })");
  });

  it("panel Bugün'de bekleyen işleri ve genel durumu yalnız sahibe gösteriyor, menüde rozet var", () => {
    const route = read("src/routes/kurucu.tsx");
    expect(route).toContain("<TodayPanel onOpen={openView} />");
    expect(route).toContain("founderSectionBadges(overview.data?.queue)");
  });
});
