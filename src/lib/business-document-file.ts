/** İşletme belgesi yalnız PDF ya da fotoğraf olarak açılır; başka tür betik çalıştıramaz. */
const SAFE_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export function documentContentType(path: string, stored: string | null | undefined): string {
  const allowed = new Set(Object.values(SAFE_TYPES));
  if (stored && allowed.has(stored)) return stored;
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return SAFE_TYPES[ext] ?? "application/octet-stream";
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
