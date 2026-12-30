import type { QueryClient } from "@tanstack/react-query";

/**
 * Panelin çevresindeki ayar ve yetki sorguları: sayfada hep açıktır ama panel
 * sayılarını değiştirmez. "Yenile" bunları beklemez.
 */
const BACKGROUND_KEYS: ReadonlySet<unknown> = new Set([
  "site-settings",
  "my-roles",
  "access-context",
  "app-categories",
  "service-areas",
  "business-category-catalog",
]);

/** Açık panel bölümündeki etkin sorguları yeniler; kapalı sekmeler için istek atmaz. */
export function refreshActivePanelQueries(queryClient: QueryClient) {
  return queryClient.refetchQueries(
    { type: "active", predicate: (query) => !BACKGROUND_KEYS.has(query.queryKey[0]) },
    { throwOnError: true },
  );
}
