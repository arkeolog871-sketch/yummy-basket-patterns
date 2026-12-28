/**
 * Sayfa yöneticisi panelinin gezinme düzeni.
 *
 * Panelde 23 sekme gruplamasız yan yana duruyordu; her gün kullanılanlarla
 * bir kez ayarlanıp unutulanlar karışıktı. Artık 5 ana bölüm var (telefonda
 * altta sabit menü): Bugün, İşletmeler, Siparişler, Kullanıcılar, Ayarlar.
 * Ayarlar, telefon ayarları gibi gruplu bir liste.
 *
 * Sekme değerleri (gorunum, isletmeler…) paneldeki içeriklerin değerleriyle
 * birebir aynı; içerikler değişmedi, yalnız onlara nasıl gidildiği değişti.
 * Bölge yöneticisi aynı düzeni görür (28 Aralık 2026): Bugün, İşletmeler,
 * Siparişler ve Ayarlar. Ayarlar'ında yalnız Yetkilerim ve Bildirimler var;
 * bütün içerik kendi bölgesiyle sınırlı, sunucu her işlemde ayrıca denetler.
 */

import { PLATFORM_WHATSAPP_ACTIVE } from "./whatsapp";

export type FounderSectionId = "bugun" | "isletmeler" | "siparisler" | "kullanicilar" | "ayarlar";

export type FounderTab = {
  id: string;
  label: string;
  ownerOnly: boolean;
  /** Yalnız bölge yöneticisinde görünür (kurucuya anlamsız olan sekmeler). */
  managerOnly?: boolean;
};

export type FounderSettingsGroup = { title: string; tabs: FounderTab[] };

export type FounderSection = {
  id: FounderSectionId;
  label: string;
  ownerOnly: boolean;
  /** Bölüm içindeki sekmeler (Ayarlar'da gruplardan türetilir). */
  tabs: FounderTab[];
};

const tab = (id: string, label: string, ownerOnly = true): FounderTab => ({ id, label, ownerOnly });

export const FOUNDER_SETTINGS_GROUPS: FounderSettingsGroup[] = [
  {
    title: "Yetki",
    tabs: [{ id: "yetkilerim", label: "Yetkilerim", ownerOnly: false, managerOnly: true }],
  },
  {
    title: "Site görünümü",
    tabs: [
      tab("gorunum", "Görünüm"),
      tab("tipografi", "Tipografi"),
      tab("gorseller", "Görseller"),
      tab("anasayfa", "Alt bilgi"),
      tab("iletisim", "İletişim"),
      tab("harita", "Harita"),
    ],
  },
  {
    title: "Katalog",
    tabs: [tab("sektorler", "Kategoriler"), tab("bolgeler", "Bölgeler")],
  },
  {
    title: "Reklam",
    tabs: [tab("reklamlar", "Reklamlar")],
  },
  {
    // Yetkili bildirimleri: yeni başvuru ve hesap silme talebi (13 Aralık 2026).
    title: "Bildirimler",
    tabs: [tab("bildirimler", "Bildirimler", false)],
  },
  {
    title: "Güvenlik ve kayıtlar",
    tabs: [
      tab("guvenlik", "Güvenlik"),
      tab("uyum", "Hukuk ve Uyum"),
      tab("denetim", "Denetim kaydı"),
      tab("hatalar", "Sistem hataları"),
    ],
  },
];

export const FOUNDER_SECTIONS: FounderSection[] = [
  { id: "bugun", label: "Bugün", ownerOnly: false, tabs: [] },
  {
    id: "isletmeler",
    label: "İşletmeler",
    ownerOnly: false,
    // Menü, ürünler, toplu ürün ve bildirim bağlantısı artık işletmenin kendi
    // sayfasında (bkz. FOUNDER_BUSINESS_TABS); her sekmede işletmeyi yeniden
    // seçmek gerekmiyor.
    tabs: [tab("isletmeler", "İşletmeler", false), tab("basvurular", "Başvurular", false)],
  },
  {
    id: "siparisler",
    label: "Siparişler",
    ownerOnly: false,
    // WhatsApp gelen kutusu yalnız kurucunun: 0850 numarasına gelen
    // mesajlar platformun tamamına ait.
    // Yönlendirmeler: WhatsApp siparişleri ve arama dokunuşlarının raporu.
    // 0850 hattı pasifken (PLATFORM_WHATSAPP_ACTIVE) gelen kutusu sekmesi yok.
    tabs: [
      tab("siparisler", "Siparişler", false),
      tab("yonlendirmeler", "Yönlendirmeler"),
      ...(PLATFORM_WHATSAPP_ACTIVE ? [tab("whatsapp", "WhatsApp")] : []),
    ],
  },
  {
    id: "kullanicilar",
    label: "Kullanıcılar",
    ownerOnly: true,
    tabs: [
      tab("kullanicilar", "Kullanıcılar"),
      tab("yetkiler", "Yetkiler"),
      tab("silme-talepleri", "Silme talepleri"),
      // WhatsApp Business'a aktarmak için işletme ve müşteri numaraları.
      tab("rehber", "Rehber"),
    ],
  },
  {
    id: "ayarlar",
    label: "Ayarlar",
    ownerOnly: false,
    tabs: FOUNDER_SETTINGS_GROUPS.flatMap((group) => group.tabs),
  },
];

/** Bölge yöneticisinin yapabildikleri (Ayarlar → Yetkilerim). Sunucudaki izinlerle aynı. */
export const MANAGER_PERMISSIONS = [
  {
    title: "İşletmeler",
    detail: "Bölgenizdeki işletmeleri ekleyin, düzenleyin, sıralayın, silin.",
  },
  {
    title: "Menü ve ürünler",
    detail: "Kategori ve ürün ekleyin, fiyatları güncelleyin, toplu yükleyin.",
  },
  {
    title: "İşletme başvuruları",
    detail: "Bölgenize yapılan başvuruları onaylayın veya reddedin.",
  },
  {
    title: "Siparişler",
    detail: "Bölgenizdeki işletmelerin siparişlerini görün, durumunu değiştirin.",
  },
  {
    title: "İşletme panel hesabı",
    detail: "İşletme sahibini kendi paneline bağlayan kodu oluşturun.",
  },
  { title: "Bildirimler", detail: "Bölgenizden yeni başvuru gelince telefonunuza bildirim alın." },
] as const;

function tabVisible(item: FounderTab, isOwner: boolean): boolean {
  return isOwner ? !item.managerOnly : !item.ownerOnly;
}

/** Ayarlar listesindeki gruplar; boş kalan grup gösterilmez. */
export function visibleSettingsGroups(isOwner: boolean): FounderSettingsGroup[] {
  return FOUNDER_SETTINGS_GROUPS.map((group) => ({
    ...group,
    tabs: group.tabs.filter((item) => tabVisible(item, isOwner)),
  })).filter((group) => group.tabs.length > 0);
}

/** Bu kullanıcının görebileceği bölümler. */
export function visibleFounderSections(isOwner: boolean): FounderSection[] {
  return FOUNDER_SECTIONS.filter((section) => isOwner || !section.ownerOnly).map((section) => ({
    ...section,
    tabs: section.tabs.filter((item) => tabVisible(item, isOwner)),
  }));
}

export type FounderView = { section: FounderSectionId; tab: string | null };

/**
 * Adres çubuğundaki `bolum` / `sekme` değerlerini geçerli bir görünüme
 * çevirir. Bilinmeyen ya da yetkisiz değer sessizce varsayılana düşer:
 * Bugün.
 *
 * - Bugün'ün sekmesi yok (tab: null).
 * - Ayarlar'da sekme seçilmemişse gruplu liste gösterilir (tab: null).
 * - Diğer bölümlerde sekme verilmemişse ilk sekme açılır.
 */
export function resolveFounderView(
  input: { bolum?: string | null; sekme?: string | null },
  isOwner: boolean,
): FounderView {
  const sections = visibleFounderSections(isOwner);
  const fallback = sections[0]!;
  // Eski bağlantılar yalnız sekmeyle gelebilir (ör. ?sekme=hatalar): bölüm bulunur.
  const bySekme = input.sekme
    ? sections.find((section) => section.tabs.some((item) => item.id === input.sekme))
    : undefined;
  const section =
    sections.find((item) => item.id === input.bolum) ??
    (input.bolum ? undefined : bySekme) ??
    fallback;
  const requested = section.tabs.find((item) => item.id === input.sekme);
  if (requested) return { section: section.id, tab: requested.id };
  if (section.id === "bugun" || section.id === "ayarlar") return { section: section.id, tab: null };
  return { section: section.id, tab: section.tabs[0]?.id ?? null };
}

/** Bir sekmenin görünen adı (Ayarlar'daki "← Ayarlar" başlığı için). */
export function founderTabLabel(id: string): string {
  for (const section of FOUNDER_SECTIONS) {
    const found = section.tabs.find((item) => item.id === id);
    if (found) return found.label;
  }
  return id;
}

/**
 * İşletme sayfasının alt sekmeleri (İşletmeler listesinde bir işletmeye
 * dokununca). Bölge yöneticisi de görür: işletme listesi zaten kendi
 * bölgesiyle sınırlı, sunucu da her işlemde bölgeyi ayrıca denetliyor.
 */
export const FOUNDER_BUSINESS_TABS = [
  { id: "bilgiler", label: "Bilgiler" },
  { id: "menu", label: "Menü" },
  { id: "urunler", label: "Ürünler" },
  { id: "toplu", label: "Toplu ürün" },
  // Kimlik "bildirim" eski bağlantılar bozulmasın diye korunuyor.
  { id: "bildirim", label: "Panel hesabı" },
] as const;

export type FounderBusinessTab = (typeof FOUNDER_BUSINESS_TABS)[number]["id"];

/** Adresteki `alt` değerini geçerli bir işletme sekmesine çevirir (varsayılan: Bilgiler). */
export function resolveBusinessTab(value: string | null | undefined): FounderBusinessTab {
  return FOUNDER_BUSINESS_TABS.find((item) => item.id === value)?.id ?? "bilgiler";
}
