/** An uploaded cover always takes precedence; defaults never change stored URLs. */
export function businessCoverSource(url: string | null | undefined) {
  return url?.trim() || null;
}

export function businessInitials(name: string) {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "").join("").toLocaleUpperCase("tr");
}