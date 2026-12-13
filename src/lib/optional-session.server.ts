import { getRequestHeader } from "@tanstack/react-start/server";

export type VerifiedCaller = { userId: string; email: string | null };

/**
 * İsteği yapanın oturumunu doğrular; oturum yoksa ya da geçersizse null.
 * Kimlik istemcinin gönderdiği veriden değil, oturum anahtarından okunur.
 */
export async function readVerifiedCaller(): Promise<VerifiedCaller | null> {
  try {
    const header = getRequestHeader("authorization") ?? "";
    if (!header.startsWith("Bearer ")) return null;
    const token = header.slice("Bearer ".length).trim();
    if (token.split(".").length !== 3) return null;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data.user) return null;
    return { userId: data.user.id, email: data.user.email ?? null };
  } catch {
    return null;
  }
}
