import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  isValidTckn,
  isValidVkn,
  normalizeSellerIdentity,
  publicTaxNo,
  sellerIdentitySchema,
} from "@/lib/seller-identity";

describe("numara kontrolleri", () => {
  it("TC kimlik numarası kontrol haneleri", () => {
    expect(isValidTckn("10000000146")).toBe(true);
    expect(isValidTckn("10000000147")).toBe(false);
    expect(isValidTckn("01234567890")).toBe(false);
  });
  it("vergi numarası kontrol hanesi", () => {
    expect(isValidVkn("1234567890")).toBe(true);
    expect(isValidVkn("1234567891")).toBe(false);
  });
});

describe("şema", () => {
  const base = {
    legal_entity_type: null,
    legal_name: null,
    tax_office: null,
    tax_no: null,
    mersis_no: null,
  };
  it("hepsi boş bırakılabilir (isteğe bağlı)", () => {
    expect(sellerIdentitySchema.parse(base)).toEqual(base);
  });
  it("numaradaki boşluk ve tireler temizlenir", () => {
    const parsed = sellerIdentitySchema.parse({
      ...base,
      legal_entity_type: "sahis",
      tax_no: "100 000 001 46",
    });
    expect(parsed.tax_no).toBe("10000000146");
  });
  it("hatalı numara reddedilir", () => {
    expect(() => sellerIdentitySchema.parse({ ...base, tax_no: "12345" })).toThrow();
    expect(() => sellerIdentitySchema.parse({ ...base, mersis_no: "123" })).toThrow();
  });
  it("bilinmeyen alan reddedilir", () => {
    expect(() => sellerIdentitySchema.parse({ ...base, name: "x" })).toThrow();
  });
});

describe("türe göre temizleme ve gösterim", () => {
  const filled = {
    legal_entity_type: "kayitsiz" as const,
    legal_name: "Ahmet Yılmaz",
    tax_office: "Silvan",
    tax_no: "10000000146",
    mersis_no: "0123456789012345",
  };
  it("vergi kaydı yoksa vergi alanları kalmaz", () => {
    expect(normalizeSellerIdentity(filled)).toMatchObject({
      tax_office: null,
      tax_no: null,
      mersis_no: null,
    });
  });
  it("şirket değilse MERSİS kalmaz", () => {
    expect(normalizeSellerIdentity({ ...filled, legal_entity_type: "sahis" }).mersis_no).toBeNull();
  });
  it("müşteriye yalnız şirketin vergi numarası gösterilir", () => {
    expect(publicTaxNo("sirket", "1234567890")).toBe("1234567890");
    expect(publicTaxNo("sahis", "10000000146")).toBeNull();
    expect(publicTaxNo(null, "10000000146")).toBeNull();
  });
  it("satıcı kutusu sunucuda numarayı türe göre süzer", () => {
    const source = readFileSync("src/lib/compliance.functions.ts", "utf8");
    expect(source).toContain("publicTaxNo(r.legal_entity_type, tax_no)");
  });
});
