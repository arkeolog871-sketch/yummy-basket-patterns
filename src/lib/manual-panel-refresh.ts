import type { QueryClient } from "@tanstack/react-query";

/** Açık panel bölümündeki etkin sorguları yeniler; kapalı sekmeler için istek atmaz. */
export function refreshActivePanelQueries(queryClient: QueryClient) {
  return queryClient.refetchQueries({ type: "active" }, { throwOnError: true });
}
