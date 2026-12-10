import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { runServerFn } from "./public-error";
import { IMPORT_UNITS } from "./product-import";
import {
  assertImportAccess,
  contributeToCatalog,
  lookupCatalog,
  normalizeName,
  resolveCategories,
} from "./product-import.server";

/**
 * Market ürün listesinin veritabanına işlenmesi.
 *
 * Dosya istemcide ayrıştırılıp (product-import.ts) buraya parça parça gelir:
 * 5.000 satırlık bir liste tek istekte gönderilse hem istek boyutu hem de
 * sunucu süresi sınırlarına takılır. Her parça kendi işleminde birleştirilir;
 * `importId` ile hepsi tek bir aktarım günlüğüne yazılır.
 */

const IMPORT_CHUNK_MAX = 500;

const rowSchema = z.object({
  line: z.number().int().min(1).max(1_000_000),
  barcode: z.string().trim().max(32).nullable(),
  externalId: z.string().trim().max(64).nullable(),
  name: z.string().trim().max(80).nullable(),
  price: z.number().min(0).max(100_000),
  stock: z.number().int().min(0).max(1_000_000).nullable(),
  vatRate: z.number().min(0).max(100).nullable(),
  unit: z.enum(IMPORT_UNITS).nullable(),
  category: z.string().trim().max(60).nullable(),
});

const skippedSchema = z.object({
  line: z.number().int().min(1).max(1_000_000),
  reason: z.string().trim().max(200),
  raw: z.string().trim().max(120),
});

const importSchema = z.object({
  restaurantId: z.string().uuid(),
  /** İlk parçada null; sunucu günlüğü açıp kimliğini döner. */
  importId: z.string().uuid().nullable().default(null),
  fileName: z.string().trim().max(160).nullable().default(null),
  rows: z.array(rowSchema).max(IMPORT_CHUNK_MAX),
  /** Ayrıştırmada elenen satırlar; işletme neyi düzelteceğini görsün diye. */
  skipped: z.array(skippedSchema).max(IMPORT_CHUNK_MAX).default([]),
  totalRows: z.number().int().min(0).max(1_000_000).default(0),
});

export type ImportChunkResult = {
  importId: string;
  created: number;
  updated: number;
  skipped: number;
  /** Ortak katalogdan adı/görseli doldurulan ürün sayısı. */
  enriched: number;
};

export const importProducts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => importSchema.parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      await assertImportAccess(
        { supabase: context.supabase, userId: context.userId, claims: context.claims },
        data.restaurantId,
      );
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      const categoryNames = [
        ...new Set(
          data.rows.map((row) => row.category).filter((name): name is string => Boolean(name)),
        ),
      ];
      const categories = await resolveCategories(data.restaurantId, categoryNames);

      const barcodes = data.rows
        .map((row) => row.barcode)
        .filter((barcode): barcode is string => Boolean(barcode));
      const catalog = await lookupCatalog(barcodes);

      let enriched = 0;
      const payload = data.rows.map((row) => {
        const entry = row.barcode ? catalog.get(row.barcode) : undefined;
        // Ad önceliği: ortak katalog > dosyadaki ad. Katalog adı insan eliyle
        // düzeltilmiş "Coca-Cola 1 L" iken market listesi "COCA COLA 1LT PET"
        // yazar; vitrinde okunabilir olanı göstermek istiyoruz.
        const name = entry?.name ?? row.name;
        if (entry && (entry.name || entry.image_url)) enriched += 1;
        return {
          barcode: row.barcode,
          external_id: row.externalId,
          name,
          price: row.price,
          stock: row.stock,
          vat_rate: row.vatRate ?? entry?.default_vat_rate ?? null,
          unit: row.unit ?? entry?.unit ?? null,
          category_id: row.category ? (categories.get(normalizeName(row.category)) ?? null) : null,
          image_url: entry?.image_url ?? null,
        };
      });

      let created = 0;
      let updated = 0;
      if (payload.length > 0) {
        const { data: result, error } = await supabaseAdmin.rpc("import_menu_items", {
          p_restaurant_id: data.restaurantId,
          p_rows: payload,
        });
        if (error) throw new Error(error.message);
        const first = Array.isArray(result) ? result[0] : result;
        created = Number(first?.created_count ?? 0);
        updated = Number(first?.updated_count ?? 0);
        await contributeToCatalog(data.restaurantId, data.rows);
      }

      // Aktarım günlüğü: ilk parça açar, sonraki parçalar sayaçları büyütür.
      let importId = data.importId;
      if (!importId) {
        const { data: log, error } = await supabaseAdmin
          .from("product_imports")
          .insert({
            restaurant_id: data.restaurantId,
            actor_id: context.userId,
            source: "csv",
            file_name: data.fileName,
            total_rows: data.totalRows,
            created_count: created,
            updated_count: updated,
            skipped_count: data.skipped.length,
            skipped: data.skipped.length > 0 ? data.skipped : null,
          })
          .select("id")
          .single();
        if (error) throw new Error(error.message);
        importId = log.id;
      } else {
        const current = await supabaseAdmin
          .from("product_imports")
          .select("created_count, updated_count, skipped_count, skipped")
          .eq("id", importId)
          .eq("restaurant_id", data.restaurantId)
          .single();
        if (current.error) throw new Error(current.error.message);
        const previousSkipped = Array.isArray(current.data.skipped) ? current.data.skipped : [];
        const { error } = await supabaseAdmin
          .from("product_imports")
          .update({
            created_count: current.data.created_count + created,
            updated_count: current.data.updated_count + updated,
            skipped_count: current.data.skipped_count + data.skipped.length,
            // Günlük sonsuz büyümesin: ilk 200 elenen satır yeter, gerisi sayıda.
            skipped: [...previousSkipped, ...data.skipped].slice(0, 200),
          })
          .eq("id", importId)
          .eq("restaurant_id", data.restaurantId);
        if (error) throw new Error(error.message);
      }

      return {
        importId,
        created,
        updated,
        skipped: data.skipped.length,
        enriched,
      } satisfies ImportChunkResult;
    }),
  );

/** İşletmenin son aktarımları — panelde "en son ne zaman, kaç ürün" için. */
export const listProductImports = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ restaurantId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      await assertImportAccess(
        { supabase: context.supabase, userId: context.userId, claims: context.claims },
        data.restaurantId,
      );
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: rows, error } = await supabaseAdmin
        .from("product_imports")
        .select(
          "id, file_name, total_rows, created_count, updated_count, skipped_count, skipped, created_at",
        )
        .eq("restaurant_id", data.restaurantId)
        .order("created_at", { ascending: false })
        .limit(10);
      if (error) throw new Error(error.message);
      return { imports: rows ?? [] };
    }),
  );

export type ImportCategory = {
  id: string | null;
  name: string;
  itemCount: number;
};

/**
 * Toplu silme için işletmenin kategorileri + her birindeki ürün sayısı.
 * Kategorisiz ürünler `id: null` satırıyla gelir; onlar da silinebilsin
 * diye (aktarımda kategori sütunu boş bırakılan ürünler burada toplanır).
 */
export const listImportCategories = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ restaurantId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      await assertImportAccess(
        { supabase: context.supabase, userId: context.userId, claims: context.claims },
        data.restaurantId,
      );
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      const [categories, items] = await Promise.all([
        supabaseAdmin
          .from("menu_categories")
          .select("id, name, position")
          .eq("restaurant_id", data.restaurantId)
          .order("position")
          .limit(1000),
        supabaseAdmin
          .from("menu_items")
          .select("category_id")
          .eq("restaurant_id", data.restaurantId)
          .limit(10_000),
      ]);
      const firstError = categories.error ?? items.error ?? null;
      if (firstError) throw new Error(firstError.message);

      const countByCategory = new Map<string | null, number>();
      for (const item of items.data ?? []) {
        const key = item.category_id ?? null;
        countByCategory.set(key, (countByCategory.get(key) ?? 0) + 1);
      }

      const result: ImportCategory[] = (categories.data ?? []).map((category) => ({
        id: category.id,
        name: category.name,
        itemCount: countByCategory.get(category.id) ?? 0,
      }));
      const uncategorized = countByCategory.get(null) ?? 0;
      if (uncategorized > 0) {
        result.push({ id: null, name: "Kategorisiz ürünler", itemCount: uncategorized });
      }
      return { categories: result };
    }),
  );

const deleteSchema = z.object({
  restaurantId: z.string().uuid(),
  /** null = kategorisiz ürünler. */
  categoryId: z.string().uuid().nullable(),
});

/**
 * Bir kategorideki TÜM ürünleri siler. Kategori kaydı kalır; boş kategori
 * Ürünler panelinden kaldırılabilir. Sipariş geçmişi etkilenmez:
 * order_items.menu_item_id ON DELETE SET NULL.
 */
export const deleteProductsByCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => deleteSchema.parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      await assertImportAccess(
        { supabase: context.supabase, userId: context.userId, claims: context.claims },
        data.restaurantId,
      );
      const { audited } = await import("./audit.server");
      return audited(
        {
          actorId: context.userId,
          actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
          action: "menu_items.bulk_delete_by_category",
          entity: "menu_items",
          entityId: data.categoryId,
          detail: { restaurantId: data.restaurantId },
        },
        async () => {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          let query = supabaseAdmin
            .from("menu_items")
            .delete({ count: "exact" })
            .eq("restaurant_id", data.restaurantId);
          query = data.categoryId
            ? query.eq("category_id", data.categoryId)
            : query.is("category_id", null);
          const { error, count } = await query;
          if (error) throw new Error(error.message);
          return { deleted: count ?? 0 };
        },
      );
    }),
  );

export { IMPORT_CHUNK_MAX };
