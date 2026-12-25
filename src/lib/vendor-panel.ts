/**
 * İşletme panelinin düzeni (24 Aralık 2026, sahibin isteği): sayfa yöneticisi
 * paneli gibi beş ana bölüm (telefonda altta sabit menü), listeler tablo
 * hâlinde, seyrek kullanılan sayfalar "ayarlar" gibi satır satır.
 *
 * Bölüm ve sayfa adresi `?bolum=…&sayfa=…` ile taşınır; telefonun geri tuşu
 * bir önceki ekrana döner.
 */

import { PLATFORM_WHATSAPP_ACTIVE } from "./whatsapp";

export type VendorSectionId = "ozet" | "siparisler" | "urunler" | "isletmem" | "hesap";

export type VendorSection = { id: VendorSectionId; label: string };

export const VENDOR_SECTIONS: VendorSection[] = [
  { id: "ozet", label: "Özet" },
  { id: "siparisler", label: "Siparişler" },
  { id: "urunler", label: "Ürünler" },
  { id: "isletmem", label: "İşletmem" },
  { id: "hesap", label: "Hesap" },
];

export type VendorPageId =
  "toplu" | "gorseller" | "bilgiler" | "kimlik" | "bildirim" | "sifre" | "sozlesme";

export type VendorPage = {
  id: VendorPageId;
  section: VendorSectionId;
  label: string;
  /** Satırın altında yazan, sayfada ne olduğunu söyleyen kısa cümle. */
  hint: string;
};

const ALL_PAGES: VendorPage[] = [
  {
    id: "toplu",
    section: "urunler",
    label: "Toplu ürün yükleme",
    hint: "Market gibi çok ürünlü işletmeler için dosyadan yükleme",
  },
  {
    id: "gorseller",
    section: "isletmem",
    label: "Logo ve görseller",
    hint: "Logo, kapak görseli ve galeri",
  },
  {
    id: "bilgiler",
    section: "isletmem",
    label: "İşletme bilgileri",
    hint: "Telefon, adres, çalışma saatleri ve teslimat",
  },
  {
    id: "kimlik",
    section: "isletmem",
    label: "Satıcı bilgileri",
    hint: "Müşteriye gösterilen resmî satıcı bilgileri",
  },
  {
    id: "bildirim",
    section: "hesap",
    label: "Sipariş bildirimleri",
    hint: "WhatsApp bildirim ayarı",
  },
  { id: "sifre", section: "hesap", label: "Şifre değiştir", hint: "Giriş şifrenizi yenileyin" },
  {
    id: "sozlesme",
    section: "hesap",
    label: "Sözleşme ve bedeller",
    hint: "Onayladığınız sözleşmeler ve hizmet bedelleri",
  },
];

/** 0850 hattı pasifken bildirim ayarı listede görünmez. */
export const VENDOR_PAGES: VendorPage[] = ALL_PAGES.filter(
  (page) => page.id !== "bildirim" || PLATFORM_WHATSAPP_ACTIVE,
);

export function vendorPagesOf(section: VendorSectionId): VendorPage[] {
  return VENDOR_PAGES.filter((page) => page.section === section);
}

export type VendorSearch = { bolum?: string; sayfa?: string };

export type VendorView = { section: VendorSectionId; page: VendorPage | null };

/** Adresteki değerleri geçerli bir bölüm/sayfaya çevirir; bilinmeyen değer Özet'e düşer. */
export function resolveVendorView(search: VendorSearch): VendorView {
  const section = VENDOR_SECTIONS.find((item) => item.id === search.bolum)?.id ?? "ozet";
  const page =
    VENDOR_PAGES.find((item) => item.id === search.sayfa && item.section === section) ?? null;
  return { section, page };
}

export type VendorTone = "ok" | "warn" | null;

/**
 * Ürünün satış durumu. Renk cümleden gelir: aynı cümle her satırda aynı renk
 * (bkz. overview-row-status.ts, sahibin 15 Aralık 2026 kararı).
 */
export function productSaleStatus(
  isAvailable: boolean,
  stock: number | null | undefined,
): { label: string; tone: VendorTone } {
  if (!isAvailable) return { label: "Satışa kapalı", tone: null };
  if (Number(stock ?? 0) <= 0) return { label: "Tükendi — sipariş alınamaz", tone: "warn" };
  return { label: "Satışta", tone: "ok" };
}

export function vendorToneClass(tone: VendorTone): string {
  if (tone === "ok") return "text-success";
  if (tone === "warn") return "text-destructive";
  return "text-muted-foreground";
}

export type VendorTask = {
  key: string;
  title: string;
  hint: string;
  target: { section: VendorSectionId; page?: VendorPageId };
};

/** Özet ekranındaki "Yapılacaklar": yalnız gerçekten eksik olan işler listelenir. */
export function vendorTasks(input: {
  newOrders: number;
  productCount: number;
  soldOutCount: number;
  hasHours: boolean;
  hasLogo: boolean;
  hasCover: boolean;
}): VendorTask[] {
  const tasks: VendorTask[] = [];
  if (input.newOrders > 0) {
    tasks.push({
      key: "yeni-siparis",
      title: `${input.newOrders} yeni sipariş`,
      hint: "Hazırlamaya başlayın ve durumunu güncelleyin",
      target: { section: "siparisler" },
    });
  }
  if (input.productCount === 0) {
    tasks.push({
      key: "urun-yok",
      title: "Henüz ürün eklenmemiş",
      hint: "İlk ürününüzü ekleyin, müşteriler sayfanızda görsün",
      target: { section: "urunler" },
    });
  }
  if (input.soldOutCount > 0) {
    tasks.push({
      key: "tukenen",
      title: `${input.soldOutCount} ürün tükendi`,
      hint: "Stok girin ya da ürünü satışa kapatın",
      target: { section: "urunler" },
    });
  }
  if (!input.hasHours) {
    tasks.push({
      key: "saat-yok",
      title: "Çalışma saati girilmemiş",
      hint: "Açılış ve kapanış saatinizi yazın",
      target: { section: "isletmem", page: "bilgiler" },
    });
  }
  if (!input.hasLogo) {
    tasks.push({
      key: "logo-yok",
      title: "Logo yüklenmemiş",
      hint: "Logonuz işletme kartında görünür",
      target: { section: "isletmem", page: "gorseller" },
    });
  }
  if (!input.hasCover) {
    tasks.push({
      key: "kapak-yok",
      title: "Kapak fotoğrafı yüklenmemiş",
      hint: "Şu an marka renginde adınız görünüyor; fotoğraf daha çok ilgi çeker",
      target: { section: "isletmem", page: "gorseller" },
    });
  }
  return tasks;
}

export type ProfileStep = { key: string; label: string; done: boolean };

/**
 * Özet ekranındaki "Profil doluluğu": müşterinin işletme sayfasında gördüğü
 * dört temel parça. Yüzde, tamamlanan adımların oranıdır.
 */
export function profileCompleteness(input: {
  hasLogo: boolean;
  hasCover: boolean;
  hasHours: boolean;
  productCount: number;
}): { percent: number; done: number; total: number; steps: ProfileStep[] } {
  const steps: ProfileStep[] = [
    { key: "logo", label: "Logo", done: input.hasLogo },
    { key: "kapak", label: "Kapak fotoğrafı", done: input.hasCover },
    { key: "saat", label: "Çalışma saatleri", done: input.hasHours },
    { key: "urun", label: "Ürün veya hizmet listesi", done: input.productCount > 0 },
  ];
  const done = steps.filter((step) => step.done).length;
  return { percent: Math.round((done / steps.length) * 100), done, total: steps.length, steps };
}
