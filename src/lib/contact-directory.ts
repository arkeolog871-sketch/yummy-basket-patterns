/**
 * Kurucu → Kullanıcılar → Rehber: işletme ve müşteri numaralarını telefon
 * rehberine (dolayısıyla WhatsApp Business'a) toplu aktarmak için dosya.
 *
 * 0850 hattı pasif (bkz. PLATFORM_WHATSAPP_ACTIVE); kurucu duyuruları kendi
 * WhatsApp Business hesabından gönderiyor. Yalnız WhatsApp kullanabilen cep
 * numaraları listeye girer (sabit hat ayrı sayılır), numara +90 biçimine
 * çevrilir ve tekrarlar ayıklanır.
 */

import { toWhatsAppId } from "./whatsapp";

export type DirectoryAudience = "businesses" | "customers";

export type DirectoryEntry = {
  name: string;
  /** +905XXXXXXXXX */
  phone: string;
  /** İşletmede işletme adı; müşteride boş. */
  organization: string | null;
  note: string | null;
  /** Ticari ileti (SMS/WhatsApp) izni: true/false, bilinmiyorsa null. */
  marketingConsent: boolean | null;
};

export type DirectoryBusinessInput = {
  name: string;
  contact_person: string | null;
  contact_phone: string | null;
  district: string | null;
  is_active: boolean;
};

export type DirectoryCustomerInput = {
  userId: string;
  name: string | null;
  phones: Array<string | null | undefined>;
  roles: string[];
  marketingConsent: boolean | null;
  ordered: boolean;
};

export const DIRECTORY_LABELS: Record<DirectoryAudience, string> = {
  businesses: "Silvan Cebimde İşletmeler",
  customers: "Silvan Cebimde Müşteriler",
};

/** WhatsApp'a uygun cep numarası (+905…) ya da null. */
export function directoryPhone(raw: string | null | undefined): string | null {
  const id = toWhatsAppId(raw);
  return id && /^905\d{9}$/.test(id) ? `+${id}` : null;
}

export function businessDirectory(rows: DirectoryBusinessInput[]): {
  entries: DirectoryEntry[];
  withoutMobile: string[];
} {
  const seen = new Set<string>();
  const entries: DirectoryEntry[] = [];
  const withoutMobile: string[] = [];
  for (const row of rows) {
    if (!row.is_active) continue;
    const phone = directoryPhone(row.contact_phone);
    if (!phone) {
      withoutMobile.push(row.name);
      continue;
    }
    if (seen.has(phone)) continue;
    seen.add(phone);
    const person = row.contact_person?.trim();
    entries.push({
      name: person ? `${row.name.trim()} (${person})` : row.name.trim(),
      phone,
      organization: row.name.trim(),
      note: "Silvan Cebimde işletmesi",
      marketingConsent: null,
    });
  }
  entries.sort((a, b) => a.name.localeCompare(b.name, "tr"));
  return { entries, withoutMobile };
}

/** İşletme/yönetici hesapları ve işletme numaraları müşteri listesine girmez. */
const STAFF_ROLES = new Set(["vendor", "admin", "founder"]);

export function customerDirectory(
  rows: DirectoryCustomerInput[],
  businessPhones: ReadonlySet<string>,
  options: { onlyConsented?: boolean } = {},
): DirectoryEntry[] {
  const byPhone = new Map<string, DirectoryEntry>();
  for (const row of rows) {
    if (row.roles.some((role) => STAFF_ROLES.has(role))) continue;
    if (options.onlyConsented && row.marketingConsent !== true) continue;
    const phone = row.phones.map(directoryPhone).find((value): value is string => Boolean(value));
    if (!phone || businessPhones.has(phone)) continue;
    const existing = byPhone.get(phone);
    if (existing) {
      // Aynı numaralı iki hesap: izin bilgisi olanı tut.
      if (existing.marketingConsent === null && row.marketingConsent !== null) {
        existing.marketingConsent = row.marketingConsent;
      }
      continue;
    }
    byPhone.set(phone, {
      name: row.name?.trim() || "Silvan Cebimde müşterisi",
      phone,
      organization: null,
      note: row.ordered ? "Silvan Cebimde müşterisi (sipariş verdi)" : "Silvan Cebimde müşterisi",
      marketingConsent: row.marketingConsent,
    });
  }
  return [...byPhone.values()].sort((a, b) => a.name.localeCompare(b.name, "tr"));
}

function vcardText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/([,;])/g, "\\$1");
}

/** vCard 3.0: Android ve iPhone rehberi doğrudan içe aktarır. */
export function buildVcf(entries: DirectoryEntry[], audience: DirectoryAudience): string {
  const label = DIRECTORY_LABELS[audience];
  return entries
    .map((entry) =>
      [
        "BEGIN:VCARD",
        "VERSION:3.0",
        `FN:${vcardText(entry.name)}`,
        `N:${vcardText(entry.name)};;;;`,
        ...(entry.organization ? [`ORG:${vcardText(entry.organization)}`] : []),
        `TEL;TYPE=CELL:${entry.phone}`,
        `CATEGORIES:${vcardText(label)}`,
        ...(entry.note ? [`NOTE:${vcardText(entry.note)}`] : []),
        "END:VCARD",
      ].join("\r\n"),
    )
    .join("\r\n")
    .concat(entries.length ? "\r\n" : "");
}

function csvCell(value: string): string {
  // Excel'de formül sayılmasın (=, +, -, @ ile başlayan hücre).
  const safe = /^[=+\-@]/.test(value) && !/^\+\d+$/.test(value) ? `'${value}` : value;
  return /[",\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function consentLabel(value: boolean | null): string {
  if (value === true) return "Var";
  if (value === false) return "Yok";
  return "Bilinmiyor";
}

/** Google Kişiler'in içe aktarma biçimi; Excel'de Türkçe karakterler için BOM'lu. */
export function buildCsv(entries: DirectoryEntry[], audience: DirectoryAudience): string {
  const label = DIRECTORY_LABELS[audience];
  const header = [
    "Name",
    "Organization 1 - Name",
    "Phone 1 - Type",
    "Phone 1 - Value",
    "Group Membership",
    "Notes",
    "Ticari ileti izni",
  ];
  const lines = entries.map((entry) =>
    [
      entry.name,
      entry.organization ?? "",
      "Mobile",
      entry.phone,
      `${label} ::: * myContacts`,
      entry.note ?? "",
      consentLabel(entry.marketingConsent),
    ]
      .map(csvCell)
      .join(","),
  );
  return `\uFEFF${[header.join(","), ...lines].join("\r\n")}\r\n`;
}
