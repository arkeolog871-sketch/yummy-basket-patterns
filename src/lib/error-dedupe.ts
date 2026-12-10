/**
 * Aynı hata yeniden bildirildiğinde var olan kayıtta neyin değişeceği.
 *
 * Tarayıcıdan gelen bildirim giriş gerektirmez; bu yüzden var olan kaydın
 * içeriğini (sayfa, tarayıcı) değiştiremez, yalnız tekrar sayacını ve son
 * görülme zamanını ilerletir. Sunucunun kendi kayıtları güvenilir olduğu için
 * son sayfa/tarayıcı bilgisini güncelleyebilir.
 */
export type ErrorRepeatUpdate = {
  occurrences: number;
  last_seen_at: string;
  path?: string;
  user_agent?: string;
};

export function errorRepeatUpdate(input: {
  source: string;
  occurrences: number | null | undefined;
  path: string | null;
  userAgent: string | null | undefined;
  nowIso: string;
}): ErrorRepeatUpdate {
  const base: ErrorRepeatUpdate = {
    occurrences: (input.occurrences ?? 1) + 1,
    last_seen_at: input.nowIso,
  };
  if (input.source === "client") return base;
  return {
    ...base,
    ...(input.path ? { path: input.path } : {}),
    ...(input.userAgent ? { user_agent: input.userAgent } : {}),
  };
}
