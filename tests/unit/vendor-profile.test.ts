import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  formToProfile,
  normalizeVendorProfile,
  vendorProfileSchema,
  type VendorProfileForm,
} from "@/lib/vendor-profile";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

const form: VendorProfileForm = {
  tagline: "Taş fırında lahmacun",
  cuisines: "lahmacun, pide, lahmacun",
  contact_person: "Ahmet Yılmaz",
  contact_phone: "0532 000 00 00",
  mobile_service: false,
  address: "Cumhuriyet Mah. 12",
  district: "Silvan",
  city: "Diyarbakır",
  latitude: "38,1393",
  longitude: "41.0012",
  maps_url: "",
  opens_at: "17:30",
  closes_at: "02:00",
  onsite_only: false,
  delivery_type: "kurye",
  delivery_fee: "10,50",
  min_order: "150",
  delivery_minutes: "30",
};

function parsed(overrides: Partial<VendorProfileForm> = {}) {
  const result = formToProfile({ ...form, ...overrides });
  if (typeof result === "string") throw new Error(result);
  return normalizeVendorProfile(vendorProfileSchema.parse(result));
}

describe("işletmenin kendi bilgilerini düzenlemesi", () => {
  it("isim, kategori, e-posta ve yayın durumu gönderilemez (şema katı)", () => {
    const valid = formToProfile(form);
    if (typeof valid === "string") throw new Error(valid);
    expect(vendorProfileSchema.safeParse(valid).success).toBe(true);
    for (const key of ["name", "category", "sector", "slug", "contact_email", "is_active"]) {
      const attempt = vendorProfileSchema.safeParse({ ...valid, [key]: "x" });
      expect(attempt.success, key).toBe(false);
    }
  });

  it("Türkçe virgüllü sayılar okunur, tekrarlı etiket bir kez kalır", () => {
    const profile = parsed();
    expect(profile.latitude).toBeCloseTo(38.1393);
    expect(profile.delivery_fee).toBe(10.5);
    expect(profile.cuisines).toEqual(["lahmacun", "pide"]);
    expect(profile.opens_at).toBe("17:30");
    expect(profile.closes_at).toBe("02:00");
  });

  it("iş yeri yoksa adres ve konum temizlenir", () => {
    const profile = parsed({ mobile_service: true, address: "" });
    expect(profile.address).toBeNull();
    expect(profile.latitude).toBeNull();
    expect(profile.longitude).toBeNull();
    expect(profile.maps_url).toBeNull();
  });

  it("yerinde hizmette ücret ve min. sepet 0; gel-al'da ücret 0", () => {
    expect(parsed({ onsite_only: true })).toMatchObject({ delivery_fee: 0, min_order: 0 });
    expect(parsed({ delivery_type: "gel_al" })).toMatchObject({ delivery_fee: 0, min_order: 150 });
  });

  it("anlaşılır Türkçe hatalar: eksik adres, yarım saat, bozuk sayı", () => {
    expect(formToProfile({ ...form, address: " " })).toBe("Açık adresi girin");
    expect(formToProfile({ ...form, closes_at: "" })).toMatch(/ikisini de/);
    expect(formToProfile({ ...form, delivery_fee: "on lira" })).toMatch(/Teslimat ücreti/);
    expect(formToProfile({ ...form, latitude: "38.1, 41.0" })).toMatch(/Enlem/);
  });

  it("sunucu yalnız oturumun işletmesini günceller, telefon çakışmasını reddeder", () => {
    const source = read("src/lib/vendor-profile.functions.ts");
    expect(source).toContain("assertVendor(context.supabase, context.userId)");
    expect(source).toContain('.eq("id", restaurantId)');
    expect(source).toContain("vendorProfileSchema.parse(input)");
    expect(source).toContain("isPhoneTaken");
    expect(source).not.toMatch(/data\.(id|restaurantId)/);
  });
});

describe("sade işletme paneli", () => {
  const dashboard = read("src/routes/vendor.dashboard.tsx");

  it("bölümler: Özet, Siparişler, Ürünler, İşletmem, Hesap (Duyurular kaldırıldı)", () => {
    const nav = read("src/lib/vendor-panel.ts");
    for (const label of ["Özet", "Siparişler", "Ürünler", "İşletmem", "Hesap"]) {
      expect(nav).toContain(`label: "${label}"`);
    }
    expect(nav).not.toContain('label: "Duyurular"');
    expect(dashboard).toContain("<VendorSectionNav");
    expect(dashboard).toContain("<VendorProfileForm");
  });

  it("dağınık üst kartlar kalktı: min. sepet ve teslimat formu İşletmem'de", () => {
    expect(dashboard).not.toContain("setVendorMinOrder");
    expect(dashboard).not.toContain("setVendorDelivery");
    const formSource = read("src/components/vendor/VendorProfileForm.tsx");
    expect(formSource).toContain("Minimum sepet");
    expect(formSource).toContain("İsim ve kategori değişikliği için sayfa yöneticisine yazın");
  });
});
