import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Pencil, Plus, Trash2, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toPublicErrorMessage } from "@/lib/public-error";
import {
  deleteWhatsAppQuickReply,
  listWhatsAppQuickReplies,
  saveWhatsAppQuickReply,
} from "@/lib/whatsapp.functions";

type QuickReply = { id: string; title: string; body: string; position: number };

const QUERY_KEY = ["whatsapp-quick-replies"];

function useQuickReplies() {
  const fetchReplies = useServerFn(listWhatsAppQuickReplies);
  return useQuery({ queryKey: QUERY_KEY, queryFn: () => fetchReplies() });
}

/**
 * Cevap kutusunun üstündeki hazır cevap düğmeleri. Dokununca metin kutuya
 * eklenir (gönderilmez; düzenleyip öyle gönderirsiniz).
 */
export function QuickReplyChips({
  disabled,
  onPick,
}: {
  disabled: boolean;
  onPick: (body: string) => void;
}) {
  const replies = useQuickReplies();
  const [editing, setEditing] = useState(false);
  const items = replies.data ?? [];

  return (
    <div className="mb-2 flex items-center gap-2" data-testid="whatsapp-quick-replies">
      <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-1">
        {items.map((reply) => (
          <button
            key={reply.id}
            type="button"
            disabled={disabled}
            onClick={() => onPick(reply.body)}
            title={reply.body}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-muted/50 px-3 py-1 text-xs font-medium transition hover:bg-muted disabled:opacity-50"
          >
            <Zap className="size-3 text-primary" />
            {reply.title}
          </button>
        ))}
        {replies.isSuccess && items.length === 0 ? (
          <span className="text-xs text-muted-foreground">Hazır cevap yok.</span>
        ) : null}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="shrink-0 rounded-full text-xs"
        onClick={() => setEditing(true)}
      >
        <Pencil className="size-3.5" /> Düzenle
      </Button>
      <QuickReplyEditor open={editing} onOpenChange={setEditing} replies={items} />
    </div>
  );
}

function QuickReplyEditor({
  open,
  onOpenChange,
  replies,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  replies: QuickReply[];
}) {
  const queryClient = useQueryClient();
  const save = useServerFn(saveWhatsAppQuickReply);
  const remove = useServerFn(deleteWhatsAppQuickReply);
  const [form, setForm] = useState<{ id?: string; title: string; body: string }>({
    title: "",
    body: "",
  });

  const reset = () => setForm({ title: "", body: "" });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: QUERY_KEY });

  const saveMutation = useMutation({
    mutationFn: () =>
      save({ data: { ...(form.id ? { id: form.id } : {}), title: form.title, body: form.body } }),
    onSuccess: () => {
      toast.success(form.id ? "Hazır cevap güncellendi." : "Hazır cevap eklendi.");
      reset();
      refresh();
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => {
      toast.success("Hazır cevap silindi.");
      reset();
      refresh();
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Hazır cevaplar</DialogTitle>
          <DialogDescription>
            Sık yazdığınız cevapları kaydedin; yazışmada tek dokunuşla kutuya gelir.
          </DialogDescription>
        </DialogHeader>

        <ul className="divide-y divide-border/60 rounded-2xl border border-border">
          {replies.map((reply) => (
            <li key={reply.id} className="flex items-start gap-2 p-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{reply.title}</p>
                <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{reply.body}</p>
              </div>
              <button
                type="button"
                aria-label={`${reply.title} cevabını düzenle`}
                onClick={() => setForm({ id: reply.id, title: reply.title, body: reply.body })}
                className="rounded-full p-1.5 text-muted-foreground hover:bg-muted"
              >
                <Pencil className="size-4" />
              </button>
              <button
                type="button"
                aria-label={`${reply.title} cevabını sil`}
                disabled={deleteMutation.isPending}
                onClick={() => {
                  if (window.confirm(`"${reply.title}" silinsin mi?`)) {
                    deleteMutation.mutate(reply.id);
                  }
                }}
                className="rounded-full p-1.5 text-destructive hover:bg-destructive/10"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
          {replies.length === 0 ? (
            <li className="p-3 text-sm text-muted-foreground">Henüz hazır cevap yok.</li>
          ) : null}
        </ul>

        <form
          className="space-y-2 rounded-2xl border border-border p-3"
          onSubmit={(event) => {
            event.preventDefault();
            saveMutation.mutate();
          }}
        >
          <p className="text-sm font-medium">{form.id ? "Cevabı düzenle" : "Yeni hazır cevap"}</p>
          <Input
            value={form.title}
            onChange={(event) => setForm({ ...form, title: event.target.value })}
            placeholder="Kısa ad (ör. Teslimat süresi)"
            maxLength={60}
            aria-label="Hazır cevap adı"
          />
          <Textarea
            value={form.body}
            onChange={(event) => setForm({ ...form, body: event.target.value })}
            placeholder="Gönderilecek metin"
            rows={3}
            maxLength={1000}
            aria-label="Hazır cevap metni"
          />
          <div className="flex justify-end gap-2">
            {form.id ? (
              <Button type="button" variant="ghost" className="rounded-full" onClick={reset}>
                Vazgeç
              </Button>
            ) : null}
            <Button
              type="submit"
              className="rounded-full"
              disabled={!form.title.trim() || !form.body.trim() || saveMutation.isPending}
            >
              {form.id ? (
                "Kaydet"
              ) : (
                <>
                  <Plus className="size-4" /> Ekle
                </>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
