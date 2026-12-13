import type { User } from "@supabase/supabase-js";
import { fetchAllPages } from "./paged-fetch";

/**
 * Kurucu panelinin kullanıcı listeleri için tam okuma (yalnız sunucu).
 *
 * YAŞANDI (13 Aralık 2026): "Kayıtlı kullanıcılar" toplamı 1000'de takıldı
 * (kullanıcılar en fazla 5 × 200 sayfa okunuyordu) ve `profiles` tek istekte
 * okunuyordu; veritabanı tek istekte en fazla 1000 satır verdiği için
 * 1000'den sonraki kayıtların adı listede yokmuş gibi e-postasıyla
 * görünüyordu. İki okuma da burada sonuna kadar sayfalanır.
 */

const AUTH_PAGE_SIZE = 1000;
const MAX_AUTH_PAGES = 100;

/** Bütün oturum hesaplarını sayfa sayfa okur. */
export async function listAllAuthUsers(): Promise<User[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const users: User[] = [];
  for (let page = 1; page <= MAX_AUTH_PAGES; page += 1) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage: AUTH_PAGE_SIZE,
    });
    if (error) throw new Error(error.message);
    users.push(...data.users);
    if (data.users.length < AUTH_PAGE_SIZE) break;
  }
  return users;
}

export type ProfileContact = { id: string; full_name: string | null; phone: string | null };

/** Bütün profillerin ad ve telefonunu sayfa sayfa okur. */
export async function listAllProfileContacts(): Promise<ProfileContact[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return fetchAllPages(
    async (from, to) => {
      const { data, error } = await supabaseAdmin
        .from("profiles")
        .select("id, full_name, phone")
        .order("id")
        .range(from, to);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    1000,
    100_000,
  );
}
