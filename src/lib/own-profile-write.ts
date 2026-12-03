import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type ProfileFields = { full_name?: string | null; phone?: string | null };

/**
 * Kullanıcının kendi profil satırını kendi oturumuyla yazar.
 *
 * YAŞANDI: profil `upsert(..., { onConflict: "id" })` ile yazılıyordu.
 * PostgREST bunu `ON CONFLICT (id) DO UPDATE SET id = EXCLUDED.id, ...`
 * olarak çalıştırıyor, yani `id` sütununu da güncelliyor. Kullanıcı rolünün
 * profillerde yalnızca ad, telefon ve güncellenme zamanı için güncelleme
 * yetkisi var; `id` için yok. Profil satırı kayıtta tetikleyiciyle zaten
 * açıldığı için her yazma "permission denied for table profiles" ile
 * reddediliyordu (canlıda doğrulandı). Sonuç: Google/Apple adı paylaşmayan
 * kullanıcılar ad soyad ekranında sonsuza kadar takılıyor, Apple'ın yalnız
 * ilk girişte verdiği ad kayboluyor, Hesabım'da ad/telefon kaydedilmiyordu.
 *
 * Artık önce yalnız izinli sütunlar güncelleniyor; satır yoksa (tetikleyici
 * çalışmadıysa) ekleniyor. İkisi de kullanıcı rolüne açık.
 */
export async function writeOwnProfile(
  client: SupabaseClient<Database>,
  userId: string,
  fields: ProfileFields,
): Promise<{ error: { message: string } | null }> {
  const updated = await client.from("profiles").update(fields).eq("id", userId).select("id");
  if (updated.error) return { error: updated.error };
  if ((updated.data ?? []).length > 0) return { error: null };
  const inserted = await client.from("profiles").insert({ id: userId, ...fields });
  return { error: inserted.error };
}
