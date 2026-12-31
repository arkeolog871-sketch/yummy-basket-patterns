/**
 * Kalıcı silmeyi engelleyen kayıt (yabancı anahtar 23503) için kullanıcıya
 * gösterilecek açıklama. Eskiden her engel "sipariş geçmişi var" diye
 * gösteriliyordu; iade talebi ya da şikayet olduğunda yanıltıcıydı.
 */
export function deleteBlockerMessage(raw: string): string {
  const text = raw.toLowerCase();
  const tail =
    "Kayıtlar korunmak zorunda olduğu için kalıcı silinemez; işletme gizli kalmaya devam ediyor.";
  if (text.includes("refund_requests")) return `Bu işletmenin iade talebi kaydı var. ${tail}`;
  if (text.includes("complaints")) return `Bu işletme hakkında şikayet kaydı var. ${tail}`;
  if (text.includes("order_fee_lines") || text.includes("orders"))
    return `Bu işletmenin sipariş geçmişi var. ${tail}`;
  return `Bu işletmeye bağlı kayıtlar var. ${tail}`;
}
