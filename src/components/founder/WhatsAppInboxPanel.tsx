import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCheck,
  Copy,
  MessageCircle,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/format";
import { toPublicErrorMessage } from "@/lib/public-error";
import {
  formatWhatsAppId,
  templateStateLabel,
  type WhatsAppConversation,
  type WhatsAppMessageRow,
} from "@/lib/whatsapp";
import {
  getWhatsAppSetup,
  getWhatsAppThread,
  listWhatsAppConversations,
  listWhatsAppTemplateStatus,
  sendWhatsAppReply,
} from "@/lib/whatsapp.functions";
import { QuickReplyChips } from "@/components/founder/WhatsAppQuickReplies";
import { PhoneVerificationPanel } from "@/components/founder/PhoneVerificationPanel";

const TEMPLATE_LABELS: Record<string, string> = {
  isletme_yeni_siparis: "İşletmeye yeni sipariş",
  musteri_siparis_onaylandi: "Sipariş onaylandı",
  musteri_siparis_yolda: "Sipariş yolda",
  musteri_siparis_hazir_gel_al: "Gel-al hazır",
  musteri_siparis_iptal: "Sipariş iptal",
  telefon_dogrulama: "Telefon doğrulama kodu",
};

function StatusMark({ message }: { message: WhatsAppMessageRow }) {
  if (message.direction !== "out") return null;
  if (message.status === "failed") {
    return <AlertTriangle className="size-3.5 text-destructive" aria-label="Gönderilemedi" />;
  }
  if (message.status === "read") {
    return <CheckCheck className="size-3.5 text-sky-500" aria-label="Okundu" />;
  }
  if (message.status === "delivered") {
    return <CheckCheck className="size-3.5" aria-label="İletildi" />;
  }
  if (message.status === "sent") return <Check className="size-3.5" aria-label="Gönderildi" />;
  return <span className="text-[10px]">gönderiliyor…</span>;
}

/** Eksik gizli ayar varsa kurulum adımlarını gösterir. */
function SetupNotice() {
  const fetchSetup = useServerFn(getWhatsAppSetup);
  const setup = useQuery({ queryKey: ["whatsapp-setup"], queryFn: () => fetchSetup() });
  if (!setup.data) return null;
  const missing = [
    !setup.data.accessToken ? "WHATSAPP_ACCESS_TOKEN (mesaj göndermek için)" : null,
    !setup.data.appSecret ? "WHATSAPP_APP_SECRET (gelen mesajları almak için)" : null,
    !setup.data.verifyToken ? "WHATSAPP_VERIFY_TOKEN (web kancası kurulumu için)" : null,
  ].filter((item): item is string => item !== null);
  if (missing.length === 0) return null;
  return (
    <div
      className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100"
      data-testid="whatsapp-setup-notice"
    >
      <p className="font-semibold">WhatsApp bağlantısı tamamlanmadı</p>
      <p className="mt-1">Lovable → Cloud → Secrets bölümüne eklenmesi gerekenler:</p>
      <ul className="mt-1 list-disc pl-5">
        {missing.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <p className="mt-2">Meta'daki "Geri çağrı URL'si":</p>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard
            ?.writeText(setup.data.webhookUrl)
            .then(() => toast.success("Adres kopyalandı."))
            .catch(() => undefined);
        }}
        className="mt-1 inline-flex max-w-full items-center gap-2 rounded-lg bg-background/70 px-2 py-1 font-mono text-xs"
      >
        <span className="truncate">{setup.data.webhookUrl}</span>
        <Copy className="size-3.5 shrink-0" />
      </button>
    </div>
  );
}

/**
 * Otomatik sipariş mesajlarının şablonları ve Meta'daki son durumları.
 * Meta onay/ret haberini web kancasıyla gönderiyor; burada görünür.
 */
function TemplateStatusCard() {
  const fetchStatus = useServerFn(listWhatsAppTemplateStatus);
  const status = useQuery({
    queryKey: ["whatsapp-template-status"],
    queryFn: () => fetchStatus(),
    refetchInterval: 60_000,
  });
  if (!status.data) return null;
  const pending = status.data.filter((item) => templateStateLabel(item).tone !== "ok").length;
  return (
    <details
      className="rounded-2xl border border-border bg-card"
      open={pending > 0}
      data-testid="whatsapp-template-status"
    >
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
        Otomatik mesaj şablonları{" "}
        <span className="font-normal text-muted-foreground">
          {pending === 0 ? "· hepsi onaylı" : `· ${pending} şablon onaylı değil`}
        </span>
      </summary>
      <ul className="divide-y divide-border/60 border-t border-border">
        {status.data.map((item) => {
          const { label, tone } = templateStateLabel(item);
          return (
            <li key={item.name} className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span className="min-w-0">
                <span className="block truncate text-sm">
                  {TEMPLATE_LABELS[item.name] ?? item.name}
                </span>
                <span className="block truncate font-mono text-[11px] text-muted-foreground">
                  {item.name}
                  {item.reason ? ` · sebep: ${item.reason}` : ""}
                </span>
              </span>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                  tone === "ok"
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200"
                    : tone === "warn"
                      ? "bg-destructive/10 text-destructive"
                      : "bg-muted text-muted-foreground"
                }`}
              >
                {label}
              </span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

function ConversationList({
  conversations,
  selected,
  onSelect,
}: {
  conversations: WhatsAppConversation[];
  selected: string | null;
  onSelect: (waId: string) => void;
}) {
  if (conversations.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
        Henüz WhatsApp mesajı yok. Müşteriler 0850 885 43 98 numarasına yazınca ve sistem sipariş
        mesajı gönderince burada görünür.
      </div>
    );
  }
  return (
    <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border bg-card">
      {conversations.map((item) => (
        <li key={item.waId}>
          <button
            type="button"
            data-testid="whatsapp-conversation"
            onClick={() => onSelect(item.waId)}
            className={`flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-muted/60 ${
              selected === item.waId ? "bg-muted/60" : ""
            }`}
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
              <MessageCircle className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-medium">
                  {item.name ?? formatWhatsAppId(item.waId)}
                </span>
                <span className="shrink-0 text-[11px] text-muted-foreground">
                  {formatDateTime(item.lastAt)}
                </span>
              </span>
              {item.name ? (
                <span className="block text-xs text-muted-foreground">
                  {formatWhatsAppId(item.waId)}
                </span>
              ) : null}
              <span className="mt-0.5 flex items-center justify-between gap-2">
                <span className="truncate text-xs text-muted-foreground">
                  {item.lastDirection === "out" ? "Siz: " : ""}
                  {item.lastBody.replace(/\s+/g, " ")}
                </span>
                {item.unread > 0 ? (
                  <span className="shrink-0 rounded-full bg-emerald-600 px-1.5 text-[11px] font-semibold text-white">
                    {item.unread}
                  </span>
                ) : null}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Thread({ waId, onBack }: { waId: string; onBack: () => void }) {
  const queryClient = useQueryClient();
  const fetchThread = useServerFn(getWhatsAppThread);
  const reply = useServerFn(sendWhatsAppReply);
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement | null>(null);
  const thread = useQuery({
    queryKey: ["whatsapp-thread", waId],
    queryFn: () => fetchThread({ data: { waId } }),
    refetchInterval: 10_000,
  });

  const send = useMutation({
    mutationFn: () => reply({ data: { waId, body: draft } }),
    onSuccess: () => {
      setDraft("");
      void queryClient.invalidateQueries({ queryKey: ["whatsapp-thread", waId] });
      void queryClient.invalidateQueries({ queryKey: ["whatsapp-conversations"] });
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  const count = thread.data?.messages.length ?? 0;
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
    // Yeni mesaj gelince ve ilk açılışta en alta in.
    void queryClient.invalidateQueries({ queryKey: ["whatsapp-conversations"] });
  }, [count, queryClient]);

  return (
    <div className="flex min-h-[420px] flex-col rounded-2xl border border-border bg-card">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <button
          type="button"
          onClick={onBack}
          className="rounded-full p-1.5 text-muted-foreground hover:bg-muted lg:hidden"
          aria-label="Listeye dön"
        >
          <ArrowLeft className="size-4" />
        </button>
        <span className="text-sm font-medium">{formatWhatsAppId(waId)}</span>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3" style={{ maxHeight: 520 }}>
        {thread.isLoading ? (
          <p className="text-sm text-muted-foreground">Yükleniyor…</p>
        ) : (
          (thread.data?.messages ?? []).map((message) => (
            <div
              key={message.id}
              className={`flex ${message.direction === "out" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${
                  message.direction === "out"
                    ? "bg-emerald-100 text-emerald-950 dark:bg-emerald-900/60 dark:text-emerald-50"
                    : "bg-muted"
                }`}
              >
                {message.template_name ? (
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide opacity-70">
                    Otomatik · {TEMPLATE_LABELS[message.template_name] ?? message.template_name}
                  </p>
                ) : null}
                <p className="whitespace-pre-line break-words">{message.body}</p>
                {message.status === "failed" && message.error ? (
                  <p className="mt-1 text-xs text-destructive">{message.error}</p>
                ) : null}
                <p className="mt-1 flex items-center justify-end gap-1 text-[11px] opacity-70">
                  {formatDateTime(message.created_at)}
                  <StatusMark message={message} />
                </p>
              </div>
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      <div className="border-t border-border p-3">
        {thread.data && !thread.data.canReply ? (
          <p className="mb-2 text-xs text-muted-foreground">
            Bu kişi son 24 saatte yazmadığı için WhatsApp serbest mesaja izin vermiyor. Kişi yeniden
            yazınca cevap verebilirsiniz.
          </p>
        ) : null}
        <QuickReplyChips
          disabled={!thread.data?.canReply || send.isPending}
          onPick={(body) => setDraft((current) => (current.trim() ? `${current}\n${body}` : body))}
        />
        <div className="flex items-end gap-2">
          <Textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Cevabınızı yazın"
            rows={2}
            maxLength={4000}
            disabled={!thread.data?.canReply || send.isPending}
            className="min-h-0 flex-1 rounded-2xl"
          />
          <Button
            type="button"
            size="icon"
            className="rounded-full"
            aria-label="Gönder"
            disabled={!thread.data?.canReply || !draft.trim() || send.isPending}
            onClick={() => send.mutate()}
          >
            <Send className="size-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * Kurucu paneli → Siparişler → WhatsApp. Müşterilerin 0850 numarasına
 * yazdıkları ve sistemin gönderdiği sipariş mesajları burada.
 */
export function WhatsAppInboxPanel() {
  const fetchConversations = useServerFn(listWhatsAppConversations);
  const [selected, setSelected] = useState<string | null>(null);
  const conversations = useQuery({
    queryKey: ["whatsapp-conversations"],
    queryFn: () => fetchConversations(),
    refetchInterval: 15_000,
  });

  return (
    <div className="space-y-4" data-testid="whatsapp-inbox">
      <div>
        <h2 className="text-xl">WhatsApp</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          0850 885 43 98 platformun bildirim hattıdır; müşteri ile işletme doğrudan, kendi
          telefonlarından konuşur. Bir müşteri bu numaraya yazarsa sistem ona son siparişinin
          işletmesinin telefonunu ve WhatsApp bağlantısını otomatik gönderir, mesaj okunmuş görünür.
          İşletmelerden ve tanınmayan numaralardan gelen mesajlar size kalır; yazdıktan sonraki 24
          saat içinde buradan cevap verebilirsiniz.
        </p>
      </div>
      <SetupNotice />
      <TemplateStatusCard />
      <PhoneVerificationPanel />
      {conversations.isError ? (
        <p className="text-sm text-destructive">Mesajlar yüklenemedi.</p>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className={selected ? "hidden lg:block" : ""}>
          {conversations.isLoading ? (
            <p className="text-sm text-muted-foreground">Yükleniyor…</p>
          ) : (
            <ConversationList
              conversations={conversations.data ?? []}
              selected={selected}
              onSelect={setSelected}
            />
          )}
        </div>
        {selected ? (
          <Thread key={selected} waId={selected} onBack={() => setSelected(null)} />
        ) : (
          <div className="hidden items-center justify-center rounded-2xl border border-dashed border-border p-6 text-sm text-muted-foreground lg:flex">
            Bir yazışma seçin.
          </div>
        )}
      </div>
    </div>
  );
}
