import { randomUUID } from "crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  defaultAdDates,
  isUuid,
  parseActionType,
  sanitizeActionValue,
  type AdActionType,
} from "@/lib/advertisements";
import { BANNERS_BUCKET, contentTypeForBrandPath, MAX_AD_MEDIA_BYTES } from "@/lib/upload-limits";

const SAFE_EXT = /^(png|jpg|jpeg|webp|gif|avif|bmp|svg|ico|heic|heif|mp4|mov|webm)$/i;

function createSupabaseFetch(supabaseKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );
    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }
    if (
      (supabaseKey.startsWith("sb_publishable_") || supabaseKey.startsWith("sb_secret_")) &&
      headers.get("Authorization") === `Bearer ${supabaseKey}`
    ) {
      headers.delete("Authorization");
    }
    headers.set("apikey", supabaseKey);
    return fetch(input, { ...init, headers });
  };
}

function bearerToken(request: Request): string {
  const authHeader = request.headers.get("authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return "";
  const token = authHeader.slice("Bearer ".length).trim();
  return token.split(".").length === 3 ? token : "";
}

export async function founderClientFromRequest(request: Request) {
  const url = process.env["SUPABASE_URL"] || process.env["VITE_SUPABASE_URL"];
  const key =
    process.env["SUPABASE_PUBLISHABLE_KEY"] || process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Supabase ortam değişkenleri eksik");

  const token = bearerToken(request);
  if (!token) throw new Error("Unauthorized: No authorization header provided");

  const supabase = createClient<Database>(url, key, {
    global: {
      fetch: createSupabaseFetch(key),
      headers: { Authorization: `Bearer ${token}` },
    },
    auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
  });
  const { data, error } = await supabase.auth.getClaims(token);
  if (error || !data?.claims?.sub) throw new Error("Unauthorized: Invalid token");

  const { assertFounder } = await import("@/lib/founder.server");
  const claims = (data.claims ?? {}) as Record<string, unknown>;
  const userId = typeof claims["sub"] === "string" ? claims["sub"] : "";
  if (!userId) throw new Error("Unauthorized: Invalid token");
  await assertFounder(supabase, userId, data.claims as never);
  const emailRaw = claims["email"];
  return {
    supabase,
    userId,
    email: typeof emailRaw === "string" ? emailRaw : null,
  };
}

function extensionOf(fileName: string, contentType: string): string {
  const base = fileName.split(/[/\\]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  const ext = dot >= 0 ? base.slice(dot + 1).toLowerCase() : "";
  if (SAFE_EXT.test(ext)) return ext === "jpeg" ? "jpg" : ext;
  const mime = contentType.trim().toLowerCase();
  if (mime === "image/jpeg" || mime === "image/jpg") return "jpg";
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  if (mime === "image/gif") return "gif";
  if (mime === "image/heic") return "heic";
  if (mime === "image/heif") return "heif";
  if (mime === "video/mp4") return "mp4";
  if (mime === "video/webm") return "webm";
  if (mime === "video/quicktime") return "mov";
  if (mime.startsWith("image/")) {
    const subtype = mime.slice("image/".length).split("+")[0] ?? "";
    if (subtype === "svg") return "svg";
    if (SAFE_EXT.test(subtype)) return subtype;
  }
  throw new Error("Yalnızca görsel veya video yükleyin (PNG, JPEG, MP4, MOV, WEBM…)");
}

export function bytesFromBase64(base64: string): Uint8Array {
  return new Uint8Array(Buffer.from(base64, "base64"));
}

export async function uploadFounderBannerFile(input: {
  bytes: Uint8Array;
  fileName: string;
  contentType: string;
}): Promise<{ url: string; path: string }> {
  if (input.bytes.byteLength === 0) throw new Error("Dosya boş");
  if (input.bytes.byteLength > MAX_AD_MEDIA_BYTES) {
    throw new Error(`Dosya ${Math.round(MAX_AD_MEDIA_BYTES / (1024 * 1024))} MB sınırını aşıyor`);
  }
  const extension = extensionOf(input.fileName, input.contentType);
  const path = `ads/${randomUUID()}.${extension}`;
  const contentType = contentTypeForBrandPath(path);

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const body = Buffer.from(input.bytes);
  const { error } = await supabaseAdmin.storage.from(BANNERS_BUCKET).upload(path, body, {
    cacheControl: "3600",
    upsert: true,
    contentType,
  });
  if (error) {
    console.error("[banners.upload]", error.message);
    throw new Error(storageUploadMessage(error.message));
  }
  // Kova özel (private); dosyalar sunucu üzerinden proxy edilir.
  const url = `/api/public/media/${BANNERS_BUCKET}/${path}`;
  return { url, path };
}

function storageUploadMessage(raw: string): string {
  const text = raw.trim();
  if (!text) return "Dosya yüklenemedi";
  const lower = text.toLowerCase();
  if (
    lower.includes("mime") ||
    lower.includes("not allowed") ||
    lower.includes("invalid content")
  ) {
    return "Yalnızca görsel veya video yükleyin (PNG, JPEG, MP4, MOV, WEBM…)";
  }
  if (lower.includes("payload") || lower.includes("too large") || lower.includes("maximum")) {
    return `Dosya ${Math.round(MAX_AD_MEDIA_BYTES / (1024 * 1024))} MB sınırını aşıyor`;
  }
  if (
    lower.includes("row-level security") ||
    lower.includes("unauthorized") ||
    lower.includes("403")
  ) {
    return "Yükleme yetkisi yok. Sayfa yöneticisi hesabıyla giriş yapın.";
  }
  return "Dosya yüklenemedi";
}

function formText(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function formBool(form: FormData, key: string, fallback: boolean): boolean {
  const value = form.get(key);
  if (typeof value !== "string") return fallback;
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  return fallback;
}

function formInt(form: FormData, key: string, fallback: number): number {
  const n = Number(formText(form, key));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(9999, Math.max(0, Math.round(n)));
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type AdvertisementSaveFields = {
  id?: string;
  title: string;
  client_name: string;
  client_phone: string;
  image_url: string;
  action_type: AdActionType;
  action_value: string;
  display_order: number;
  is_active: boolean;
  start_date: string;
  end_date: string;
  /** Gönderilmezse (eski JSON yolu) mevcut değerler korunur. */
  business_id?: string | null;
  page_title?: string;
  page_body?: string;
  page_phone?: string;
  page_whatsapp?: string;
  page_website?: string;
};

export async function persistFounderAdvertisement(input: {
  userId: string;
  email: string | null;
  fields: AdvertisementSaveFields;
  file?: { bytes: Uint8Array; fileName: string; contentType: string };
}): Promise<{ url: string; path: string; id: string | null }> {
  let imageUrl = input.fields.image_url.trim();
  let path = "";
  if (input.file) {
    const uploaded = await uploadFounderBannerFile(input.file);
    imageUrl = uploaded.url;
    path = uploaded.path;
  }
  if (!imageUrl) throw new Error("Galeriden bir görsel veya video seçin");

  const values = {
    title: input.fields.title,
    client_name: input.fields.client_name,
    client_phone: input.fields.client_phone,
    image_url: imageUrl.slice(0, 500),
    action_type: input.fields.action_type,
    action_value: input.fields.action_value,
    display_order: input.fields.display_order,
    is_active: input.fields.is_active,
    start_date: input.fields.start_date,
    end_date: input.fields.end_date,
    ...(input.fields.business_id !== undefined ? { business_id: input.fields.business_id } : {}),
    ...(input.fields.page_title !== undefined ? { page_title: input.fields.page_title } : {}),
    ...(input.fields.page_body !== undefined ? { page_body: input.fields.page_body } : {}),
    ...(input.fields.page_phone !== undefined ? { page_phone: input.fields.page_phone } : {}),
    ...(input.fields.page_whatsapp !== undefined
      ? { page_whatsapp: input.fields.page_whatsapp }
      : {}),
    ...(input.fields.page_website !== undefined ? { page_website: input.fields.page_website } : {}),
  };
  const id = input.fields.id ?? "";

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { audited } = await import("@/lib/audit.server");
  return audited(
    {
      actorId: input.userId,
      actorEmail: input.email,
      action: id ? "advertisement.update" : "advertisement.create",
      entity: "advertisements",
      entityId: id || null,
      detail: { title: values.title, action_type: values.action_type },
    },
    async () => {
      if (id) {
        const { error } = await supabaseAdmin.from("advertisements").update(values).eq("id", id);
        if (error) throw new Error(error.message);
        return { url: imageUrl, path, id };
      }
      const { data: inserted, error } = await supabaseAdmin
        .from("advertisements")
        .insert(values)
        .select("id")
        .maybeSingle();
      if (error) throw new Error(error.message);
      const insertedId = inserted && typeof inserted["id"] === "string" ? inserted["id"] : null;
      return { url: imageUrl, path, id: insertedId };
    },
  );
}

function isUploadBlob(value: FormDataEntryValue | null): value is File {
  if (value == null || typeof value === "string") return false;
  return typeof value.arrayBuffer === "function" && value.size > 0;
}

function fieldsFromForm(form: FormData, imageUrl: string): AdvertisementSaveFields {
  const title = formText(form, "title").slice(0, 120);
  if (!title) throw new Error("Başlık girin");

  const actionType = parseActionType(
    formText(form, "action_type") || "internal_route",
  ) as AdActionType;
  const businessIdRaw = formText(form, "business_id");
  const businessId = isUuid(businessIdRaw) ? businessIdRaw.toLowerCase() : null;
  // İşletmeye git: hedef, seçilen işletme.
  const actionValue =
    actionType === "business"
      ? (businessId ?? "")
      : sanitizeActionValue(actionType, formText(form, "action_value")) ||
        (actionType === "internal_route" ? "/" : "");
  if (!actionValue) {
    throw new Error(
      actionType === "business"
        ? "Listeden bir işletme seçin."
        : "Aksiyon hedefi geçersiz (telefon, /rota veya https:// bağlantı).",
    );
  }
  const page = pageFieldsFromForm(form, actionType);

  const clientPhone = formText(form, "client_phone").slice(0, 30);
  if (clientPhone && !/^[0-9+()\s-]{10,30}$/.test(clientPhone)) {
    throw new Error("Geçerli bir telefon girin");
  }

  const dates = defaultAdDates();
  const start = new Date(formText(form, "start_date") || dates.start_date);
  const end = new Date(formText(form, "end_date") || dates.end_date);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    throw new Error("Bitiş tarihi başlangıçtan sonra olmalıdır.");
  }

  const idRaw = formText(form, "id");
  const id = UUID_RE.test(idRaw) ? idRaw : undefined;
  return {
    ...(id ? { id } : {}),
    title,
    client_name: formText(form, "client_name").slice(0, 80),
    client_phone: clientPhone,
    image_url: imageUrl.slice(0, 500),
    action_type: actionType,
    action_value: actionValue,
    display_order: formInt(form, "display_order", 0),
    is_active: formBool(form, "is_active", true),
    start_date: start.toISOString(),
    end_date: end.toISOString(),
    // Telefon / harici bağlantıda işletme bağı tutulmaz.
    business_id: actionType === "business" || actionType === "ad_page" ? businessId : null,
    ...page,
  };
}

const PHONE_FIELD = /^[0-9+()\s-]{10,30}$/;

/**
 * Reklam sayfası alanları. Yalnız "Reklam sayfası" seçiliyken doğrulanır;
 * diğer türlerde de saklanır (tür değiştirilip geri dönülürse içerik kaybolmasın).
 */
function pageFieldsFromForm(form: FormData, actionType: AdActionType) {
  const page_title = formText(form, "page_title").slice(0, 120);
  const page_body = formText(form, "page_body").slice(0, 2000);
  const page_phone = formText(form, "page_phone").slice(0, 30);
  const page_whatsapp = formText(form, "page_whatsapp").slice(0, 30);
  const websiteRaw = formText(form, "page_website");
  const page_website = websiteRaw ? sanitizeActionValue("external_link", websiteRaw) : "";
  if (actionType === "ad_page") {
    if (!page_title) throw new Error("Reklam sayfası için bir başlık girin.");
    if (page_phone && !PHONE_FIELD.test(page_phone)) {
      throw new Error("Reklam sayfasındaki telefon geçersiz.");
    }
    if (page_whatsapp && !PHONE_FIELD.test(page_whatsapp)) {
      throw new Error("Reklam sayfasındaki WhatsApp numarası geçersiz.");
    }
    if (websiteRaw && !page_website) {
      throw new Error("Web sitesi https:// ile başlayan geçerli bir adres olmalı.");
    }
  }
  return { page_title, page_body, page_phone, page_whatsapp, page_website };
}

export async function uploadAndSaveFounderBanner(request: Request): Promise<{
  url: string;
  path: string;
  id: string | null;
}> {
  const { userId, email } = await founderClientFromRequest(request);
  const form = await request.formData();
  const uploaded = form.get("file");
  let file: { bytes: Uint8Array; fileName: string; contentType: string } | undefined;
  if (isUploadBlob(uploaded)) {
    const bytes = new Uint8Array(await uploaded.arrayBuffer());
    file = {
      bytes,
      fileName: typeof uploaded.name === "string" ? uploaded.name : "reklam",
      contentType: uploaded.type || "application/octet-stream",
    };
  }
  const fields = fieldsFromForm(form, formText(form, "image_url"));
  return persistFounderAdvertisement({ userId, email, fields, ...(file ? { file } : {}) });
}
