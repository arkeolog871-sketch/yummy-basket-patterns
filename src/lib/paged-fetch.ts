/**
 * Bir listeyi sayfa sayfa sonuna kadar okur.
 *
 * İşletme listesi tek istekte en fazla 100 kayıt alıyordu; arama bu listenin
 * içinde yapıldığı için 101. işletme ne listede ne aramada görünüyordu.
 * Sayfa boyutundan kısa gelen ilk sayfa listenin sonudur; `maxRows` sunucu
 * belleğini korumak için üst sınırdır.
 */
export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => Promise<T[]>,
  pageSize = 500,
  maxRows = 5000,
): Promise<T[]> {
  const rows: T[] = [];
  while (rows.length < maxRows) {
    const from = rows.length;
    const to = Math.min(from + pageSize, maxRows) - 1;
    const page = await fetchPage(from, to);
    rows.push(...page);
    if (page.length < to - from + 1) break;
  }
  return rows;
}

/** Uzun kimlik listesini istek adresine sığacak parçalara böler. */
export function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}
