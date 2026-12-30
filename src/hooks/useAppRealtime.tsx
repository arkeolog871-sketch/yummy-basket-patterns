import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

/**
 * Müşteri listeleri sunucuda kısa süre hazır tutulur (catalog-list.server.ts,
 * CATALOG_TTL_MS). Değişiklikten hemen sonra istemek eski listeyi getirirdi;
 * bu süre dolunca bir kez istenir, arka arkaya değişiklikler tek isteğe iner.
 */
const PUBLIC_LIST_KEYS = [["home-businesses"], ["restaurants"], ["categories"]] as const;
const PUBLIC_LIST_DELAY_MS = 32_000;

const CATALOG_KEYS = [
  ["restaurant"],
  ["app-categories"],
  ["service-areas"],
  ["vendor-dashboard"],
  ["admin-data"],
] as const;

const MEMBERSHIP_KEYS = [
  ["access-context"],
  ["my-roles"],
  ["admin-users"],
  ["admin-data"],
] as const;

const ORDER_KEYS = [["orders"], ["order"], ["vendor-dashboard"], ["admin-orders"]] as const;

function invalidateAll(
  queryClient: ReturnType<typeof useQueryClient>,
  keys: readonly (readonly string[])[],
) {
  for (const queryKey of keys) {
    void queryClient.invalidateQueries({ queryKey: [...queryKey] });
  }
}

/** Üyelik, katalog, sipariş ve ayar değişikliklerini anında yansıtır. */
export function AppRealtimeBridge() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  useEffect(() => {
    let listTimer: ReturnType<typeof setTimeout> | undefined;
    const refreshCatalog = () => {
      invalidateAll(queryClient, CATALOG_KEYS);
      listTimer ??= setTimeout(
        () => {
          listTimer = undefined;
          invalidateAll(queryClient, PUBLIC_LIST_KEYS);
        },
        // Bütün telefonlar aynı anda istemesin.
        PUBLIC_LIST_DELAY_MS + Math.random() * 10_000,
      );
    };
    try {
      const channel = supabase
        .channel("app-live")
        .on("postgres_changes", { event: "*", schema: "public", table: "restaurants" }, () => {
          refreshCatalog();
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "app_categories" }, () => {
          refreshCatalog();
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "menu_items" }, () => {
          refreshCatalog();
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "menu_categories" }, () => {
          refreshCatalog();
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "site_settings" }, () => {
          void queryClient.invalidateQueries({ queryKey: ["site-settings"] });
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "user_roles" }, () => {
          invalidateAll(queryClient, MEMBERSHIP_KEYS);
        })
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "vendor_assignments" },
          () => {
            invalidateAll(queryClient, MEMBERSHIP_KEYS);
            refreshCatalog();
          },
        )
        .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => {
          invalidateAll(queryClient, ORDER_KEYS);
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "order_items" }, () => {
          invalidateAll(queryClient, ORDER_KEYS);
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "addresses" }, () => {
          void queryClient.invalidateQueries({ queryKey: ["addresses"] });
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, () => {
          invalidateAll(queryClient, MEMBERSHIP_KEYS);
        })
        .subscribe();

      return () => {
        clearTimeout(listTimer);
        void supabase.removeChannel(channel);
      };
    } catch (error) {
      console.error("[realtime]", error);
      return undefined;
    }
  }, [queryClient, user?.id]);

  return null;
}
