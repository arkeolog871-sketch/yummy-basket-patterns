/** Store only coarse diagnostic categories, never the raw fingerprintable header. */
export function diagnosticBrowser(value: string | null | undefined): string | null {
  if (!value) return null;
  const browser = /Edg(?:e|A|iOS)?\//i.test(value) ? "Edge"
    : /(?:Firefox|FxiOS)\//i.test(value) ? "Firefox"
    : /(?:Chrome|CriOS)\//i.test(value) ? "Chrome"
    : /Safari\//i.test(value) ? "Safari" : "Other";
  const platform = /Android/i.test(value) ? "Android"
    : /(?:iPhone|iPad|iPod)/i.test(value) ? "iOS"
    : /Windows/i.test(value) ? "Windows"
    : /Macintosh|Mac OS/i.test(value) ? "macOS"
    : /Linux/i.test(value) ? "Linux" : "Other";
  return `${browser} / ${platform}`;
}