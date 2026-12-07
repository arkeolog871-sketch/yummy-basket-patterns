import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");
const migration = read("drizzle/migrations/0005_restrict_public_settings_and_menu_categories.sql");

describe("halka açık veri erişimi", () => {
  it("site ayarları tablosuna anonim doğrudan okumayı kapatır", () => {
    expect(migration).toContain("DROP POLICY IF EXISTS site_settings_public_read");
    expect(migration).toContain("REVOKE SELECT ON public.site_settings FROM anon;");
  });

  it("halka açık site ayarlarını yalnızca sabit alan listesiyle sunar", () => {
    expect(migration).toContain("RETURNS jsonb");
    expect(migration).toContain("SECURITY DEFINER");
    expect(migration).toContain("SET search_path = public, pg_temp");
    expect(migration).toContain("'brand_name', s.brand_name");
    expect(migration).toContain("'typography', s.typography");
    expect(migration).toContain("'founder_contact_phone', s.founder_contact_phone");
    expect(migration).not.toContain("to_jsonb(s)");
    expect(migration).toContain(
      "GRANT EXECUTE ON FUNCTION public.get_public_site_settings() TO anon, authenticated, service_role;",
    );
  });

  it("halka açık menü kategorilerini yayında olan işletmelerle sınırlar", () => {
    expect(migration).toContain("DROP POLICY IF EXISTS menu_categories_public_read");
    expect(migration).toContain("WHERE r.id = menu_categories.restaurant_id");
    expect(migration).toContain("AND r.is_active = true");
  });

  it("işletme sahibinin kendi kategorilerini okumasını korur", () => {
    expect(migration).toContain("CREATE POLICY menu_categories_vendor_select_own");
    expect(migration).toContain("USING (public.is_vendor_of(auth.uid(), restaurant_id));");
  });

  it("site görünümü doğrudan tablo yerine güvenli okuma işlevini kullanır", () => {
    const provider = read("src/hooks/useSiteSettings.tsx");
    expect(provider).toContain('supabase.rpc("get_public_site_settings")');
    expect(provider).not.toContain('.from("site_settings")');
  });
});
