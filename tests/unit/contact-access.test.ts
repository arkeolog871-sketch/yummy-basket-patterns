import { describe, expect, it } from "vitest";
import { contactTargetsFor } from "@/lib/contact-access";

const links = { telHref: "tel:+905441455853", waHref: "https://wa.me/905441455853" };

describe("işletmeyi arama ve WhatsApp yalnız kayıtlı kullanıcıya", () => {
  it("giriş yapmamış ziyaretçiye arama ve WhatsApp bağlantısı verilmez", () => {
    expect(contactTargetsFor(false, links)).toEqual({ telHref: null, waHref: null });
  });

  it("giriş yapmış kullanıcı arama ve WhatsApp bağlantılarını alır", () => {
    expect(contactTargetsFor(true, links)).toEqual(links);
  });
});
