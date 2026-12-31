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

export type BusinessDeleteTarget = { id: string; name: string; is_active: boolean };

/**
 * İşletme silme onayı (bkz. founder.functions.ts → deleteBusiness).
 *
 * - Yayındaki işletme: yalnızca "Yayından kaldır" sunulur; geri alınabilir.
 * - Zaten gizli işletme: kalıcı silme, onay kutucuğu işaretlenince açılır
 *   (ad yazma zorunluluğu sahibin isteğiyle kaldırıldı, 31 Aralık 2026).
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
  onDeletePermanently: (id: string) => void;
}) {
  const [confirmed, setConfirmed] = useState(false);
  // Pencere her açılışta işaretsiz başlar; önceki onay başka işletmeye taşınmaz.
  useEffect(() => setConfirmed(false), [target]);

  const hidden = target ? !target.is_active : false;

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
                  silinmez, gizli kalır.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-destructive/30 p-4 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={pending}
                  onChange={(event) => setConfirmed(event.target.checked)}
                  className="size-5 shrink-0 accent-destructive"
                />
                Kalıcı olarak silmek istediğimden eminim
              </label>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={pending}>Vazgeç</AlertDialogCancel>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={!confirmed || pending}
                  onClick={() => onDeletePermanently(target.id)}
                >
                  Sil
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
