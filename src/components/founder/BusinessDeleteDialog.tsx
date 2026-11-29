import { useEffect, useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { namesMatchForDelete } from "@/lib/business-delete";

export type BusinessDeleteTarget = { id: string; name: string; is_active: boolean };

/**
 * İşletme silme onayı (bkz. founder.functions.ts → deleteBusiness).
 *
 * - Yayındaki işletme: yalnızca "Yayından kaldır" sunulur; geri alınabilir.
 * - Zaten gizli işletme: kalıcı silme, işletmenin adı yazılınca açılır.
 *
 * YAŞANDI: çöp kutusu onaysız ve geri dönüşsüz siliyordu; "Asil Büfe"
 * yanlışlıkla silindi.
 */
export function BusinessDeleteDialog({
  target,
  pending,
  onCancel,
  onHide,
  onDeletePermanently,
}: {
  target: BusinessDeleteTarget | null;
  pending: boolean;
  onCancel: () => void;
  onHide: (id: string) => void;
  onDeletePermanently: (id: string, confirmName: string) => void;
}) {
  const [typed, setTyped] = useState("");
  useEffect(() => setTyped(""), [target?.id]);

  const hidden = target ? !target.is_active : false;
  const canDelete = target ? namesMatchForDelete(typed, target.name) : false;

  return (
    <AlertDialog open={target !== null} onOpenChange={(open) => (open ? null : onCancel())}>
      <AlertDialogContent>
        {target ? (
          hidden ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>"{target.name}" kalıcı olarak silinsin mi?</AlertDialogTitle>
                <AlertDialogDescription>
                  İşletme, menüsü, görsel kayıtları, yorumları ve sahibiyle bağlantısı kalıcı olarak
                  silinir. <strong>Bu işlem geri alınamaz.</strong> Sipariş geçmişi olan işletme
                  silinmez, gizli kalır. Onaylamak için işletmenin adını yazın.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <Input
                autoFocus
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                placeholder={target.name}
                aria-label="Onay için işletmenin adı"
              />
              <AlertDialogFooter>
                <AlertDialogCancel disabled={pending}>Vazgeç</AlertDialogCancel>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={!canDelete || pending}
                  onClick={() => onDeletePermanently(target.id, typed)}
                >
                  Kalıcı olarak sil
                </Button>
              </AlertDialogFooter>
            </>
          ) : (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>"{target.name}" yayından kaldırılsın mı?</AlertDialogTitle>
                <AlertDialogDescription>
                  Müşteriler işletmeyi artık göremez. Menü, görseller ve sipariş geçmişi yerinde
                  kalır; düzenle ekranındaki "Yayında" anahtarıyla geri açabilirsiniz. Kalıcı silme,
                  işletme gizlendikten sonra ayrıca sorulur.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={pending}>Vazgeç</AlertDialogCancel>
                <Button type="button" disabled={pending} onClick={() => onHide(target.id)}>
                  Yayından kaldır
                </Button>
              </AlertDialogFooter>
            </>
          )
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}
