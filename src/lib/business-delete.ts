/**
 * İşletmeyi kalıcı silme onayı: kullanıcı işletmenin adını yazar. Baş/son
 * boşluk, çoklu boşluk ve Türkçe büyük/küçük harf farkı yok sayılır
 * ("ASİL BÜFE" = "asil büfe"). Panel düğmeyi buna göre açar, sunucu aynı
 * kuralı ayrıca uygular.
 */
export function namesMatchForDelete(typed: string | undefined | null, actual: string): boolean {
  const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toLocaleLowerCase("tr-TR");
  return Boolean(typed?.trim()) && normalize(typed ?? "") === normalize(actual);
}
