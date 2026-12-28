/** "SİLVAN" → "Silvan". Türkçe yerel ayarı i/ı ayrımını doğru yapar. */
export function titleCaseTr(value: string): string {
  return value
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.slice(0, 1).toLocaleUpperCase("tr") + word.slice(1).toLocaleLowerCase("tr"))
    .join(" ");
}
