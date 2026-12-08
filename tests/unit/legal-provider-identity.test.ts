import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fillLegalText, visibleLegalParagraphs } from "@/lib/legal";

const person = {
  legal_name: "Ad Soyad",
  address: "Silvan / Diyarbakır",
  phone: "0850 885 43 98",
  email: "iletisim@example.com",
  kvkk_contact: null,
  mersis_no: null,
  tax_office: null,
  tax_no: null,
  kep_address: null,
};

describe("künye: gerçek kişi", () => {
  const shown = visibleLegalParagraphs("provider", person).map((p) => fillLegalText(p, person));

  it("şirkete özgü boş satırlar gösterilmez", () => {
    expect(shown.some((p) => /^(MERSİS|KEP|Vergi dairesi|Vergi \/ TC kimlik no):/.test(p))).toBe(
      false,
    );
    expect(shown.join("\n")).not.toContain("Eksik");
  });

  it("gerçek kişi / deneme dönemi açıklaması görünür, işaret metne sızmaz", () => {
    expect(shown.some((p) => p.startsWith("Platform şu an bir gerçek kişi tarafından"))).toBe(true);
    expect(shown.join("\n")).not.toContain("[şirket-yok]");
  });

  it("dolu alanlar kalır", () => {
    expect(shown).toContain("Unvan / ad-soyad: Ad Soyad");
    expect(shown).toContain("Telefon: 0850 885 43 98");
    expect(shown).toContain("KVKK başvuru adresi: iletisim@example.com");
  });
});

describe("künye: şirket kurulunca", () => {
  const company = {
    ...person,
    mersis_no: "0123456789012345",
    tax_office: "Silvan",
    tax_no: "1234567890",
  };
  const shown = visibleLegalParagraphs("provider", company).map((p) => fillLegalText(p, company));

  it("kayıt numaraları görünür, gerçek kişi açıklaması kalkar", () => {
    expect(shown).toContain("MERSİS: 0123456789012345");
    expect(shown).toContain("Vergi dairesi: Silvan");
    expect(shown.some((p) => p.startsWith("Platform şu an bir gerçek kişi"))).toBe(false);
    // KEP girilmediyse satırı yine görünmez.
    expect(shown.some((p) => p.startsWith("KEP:"))).toBe(false);
  });
});

describe("yasal sayfalar kimliği sunucuda yükler", () => {
  it.each([
    "src/routes/hizmet-saglayici-bilgileri.tsx",
    "src/routes/kvkk.tsx",
    "src/routes/gizlilik-politikasi.tsx",
    "src/routes/kullanim-kosullari.tsx",
    "src/routes/iptal-ve-iade.tsx",
    "src/routes/yasal.$slug.tsx",
  ])("%s", (path) => {
    expect(readFileSync(path, "utf8")).toContain("preloadPlatformIdentity(context.queryClient)");
  });
});
