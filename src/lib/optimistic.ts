import type { QueryClient, QueryKey } from "@tanstack/react-query";

/**
 * Panel işleminin sonucunu sunucu cevabını beklemeden önbelleğe yazar
 * (iyimser güncelleme): tıklanan başvuru/talep listeden hemen düşer. Dönen
 * fonksiyon işlem başarısız olursa eski hali geri yükler. Sunucudaki gerçek
 * hal, işlem bitince ilgili sorgu yeniden çekilerek alınır.
 */
export async function optimisticUpdate<T>(
  queryClient: QueryClient,
  queryKey: QueryKey,
  update: (current: T) => T,
): Promise<() => void> {
  // Yolda olan eski bir yükleme iyimser hali ezmesin.
  await queryClient.cancelQueries({ queryKey });
  const previous = queryClient.getQueryData<T>(queryKey);
  if (previous !== undefined) queryClient.setQueryData<T>(queryKey, update(previous));
  return () => queryClient.setQueryData<T>(queryKey, previous);
}

/** Listedeki tek satırın alanlarını değiştirir (ör. status: "approved"). */
export function patchRow<T extends { id: string }>(
  rows: T[] | undefined,
  id: string,
  patch: Partial<T>,
): T[] | undefined {
  return rows?.map((row) => (row.id === id ? { ...row, ...patch } : row));
}

/** Listeden tek satırı çıkarır. */
export function removeRow<T extends { id: string }>(rows: T[] | undefined, id: string) {
  return rows?.filter((row) => row.id !== id);
}
