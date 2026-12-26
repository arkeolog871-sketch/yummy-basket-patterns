/** Private history; caller identity is supplied only by verified auth middleware. */
export async function readCustomerHistory(userId: string, page: number) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const start = page * 20;
  const [contacts, orders] = await Promise.all([
    supabaseAdmin
      .from("contact_events")
      .select("id, kind, items, items_total, created_at, restaurants(name, slug)")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(start, start + 19),
    supabaseAdmin
      .from("orders")
      .select(
        "id, status, total, created_at, restaurants(name, slug), order_items(name, quantity, unit_price, size_label)",
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(start, start + 19),
  ]);
  if (contacts.error || orders.error)
    throw new Error("Geçmiş işlemler alınamadı. Lütfen yeniden deneyin.");
  return {
    contacts: contacts.data ?? [],
    orders: orders.data ?? [],
    hasMore: (contacts.data?.length ?? 0) === 20 || (orders.data?.length ?? 0) === 20,
  };
}
