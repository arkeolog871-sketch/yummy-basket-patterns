import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { applicationSchema } from "@/lib/business-applications.functions";
import { optimisticUpdate, patchRow, removeRow } from "@/lib/optimistic";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

const base = {
  slug: "ornek-usta",
  name: "Örnek Usta",
  tagline: "Her türlü tesisat işi",
  category: "Su tesisatçısı",
  sector: "tesisat",
  cuisines: [],
  delivery_minutes: 30,
  delivery_fee: 0,
  min_order: 0,
  cover_image_url: null,
  mobile_service: true,
  district: "Silvan",
  city: "Diyarbakır",
  contact_email: "usta@example.com",
  contact_phone: "0555 555 55 55",
  contact_person: "Ali Veli",
  opens_at: "09:00",
  closes_at: "18:00",
  is_open_manual: true,
};

describe("başvuruda vergi bilgileri isteğe bağlı", () => {
  it("vergi bilgisi olmadan başvuru geçer", () => {
    expect(applicationSchema.parse(base).seller).toBeNull();
  });

  it("girilen vergi bilgisi doğrulanır ve kabul edilir", () => {
    const parsed = applicationSchema.parse({
      ...base,
      seller: {
        legal_entity_type: "sahis",
        legal_name: "Ali Veli - Veli Tesisat",
        tax_office: "Silvan",
        tax_no: "1234567890",
        mersis_no: null,
      },
    });
    expect(parsed.seller?.legal_name).toBe("Ali Veli - Veli Tesisat");
    expect(() =>
      applicationSchema.parse({
        ...base,
        seller: {
          legal_entity_type: "sahis",
          legal_name: null,
          tax_office: null,
          tax_no: "123",
          mersis_no: null,
        },
      }),
    ).toThrow();
  });

  it("form alanları telefonun altında bilgi notu değil, isteğe bağlı alan", () => {
    const form = read("src/routes/isletme-basvuru.tsx");
    expect(form).toContain("<SellerIdentityFields");
    expect(form).toContain("seller: seller.legal_entity_type ? sellerIdentityInput(seller) : null");
    expect(form).not.toContain('panelindeki "İşletmem" sekmesinden ekleyebilirsiniz');
    expect(form).toContain("Vergi bilgileri dışındaki alanlar zorunludur.");
  });

  it("onayda vergi bilgileri işletmeye kopyalanır, WhatsApp bildirimi açık başlar", () => {
    const fn = read("src/lib/business-applications.functions.ts");
    expect(fn).toContain("legal_entity_type: application.legal_entity_type,");
    expect(fn).toContain("tax_no: application.tax_no,");
    expect(fn).toContain("whatsapp_order_alerts: isTurkishMobile(application.contact_phone),");
    // Başvuru listesi vergi/TC numarasını geri göndermez.
    const columns = fn.slice(fn.indexOf("const APPLICATION_COLUMNS"), fn.indexOf("/** Telefon"));
    expect(columns).not.toContain("tax_no");
    expect(read("drizzle/migrations/0011_add_application_seller_identity.sql")).toContain(
      "ADD COLUMN IF NOT EXISTS tax_no text",
    );
  });
});

describe("kurucu paneli işlemleri anında yansır", () => {
  it("iyimser güncelleme önbelleği hemen değiştirir, hata olursa geri alır", async () => {
    const client = new QueryClient();
    const key = ["business-applications"];
    client.setQueryData(key, [
      { id: "a", status: "pending" },
      { id: "b", status: "pending" },
    ]);
    const rollback = await optimisticUpdate(
      client,
      key,
      (rows: { id: string; status: string }[] | undefined) =>
        patchRow(rows, "a", { status: "approved" }),
    );
    expect(client.getQueryData(key)).toEqual([
      { id: "a", status: "approved" },
      { id: "b", status: "pending" },
    ]);
    rollback();
    expect(client.getQueryData(key)).toEqual([
      { id: "a", status: "pending" },
      { id: "b", status: "pending" },
    ]);
    expect(removeRow([{ id: "a" }, { id: "b" }], "a")).toEqual([{ id: "b" }]);
  });

  it("başvuru, silme talebi, kullanıcı ve işletme işlemleri beklemeden yansır", () => {
    const applications = read("src/components/founder/ApplicationsPanel.tsx");
    expect(applications).toContain(
      'optimisticUpdate(\n        queryClient,\n        ["business-applications"]',
    );
    expect(applications).toContain("context?.rollback();");
    const deletions = read("src/components/founder/DeletionRequestsPanel.tsx");
    expect(deletions).toContain('["deletion-requests"]');
    expect(deletions).toContain("context?.rollback();");
    const panel = read("src/routes/kurucu.tsx");
    expect(panel).toContain('["admin-users"]');
    expect(panel).toContain('["admin-data"]');
    // Her işlemden sonra Bugün rozetleri yenilenir.
    expect(read("src/router.tsx")).toContain('queryKey: ["founder-overview"]');
  });
});
