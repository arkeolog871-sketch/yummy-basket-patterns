import { useState } from "react";
import { businessCoverSource, businessInitials } from "@/lib/business-visual";
import { cn } from "@/lib/utils";

export function BusinessCover({
  name, src, className, priority = false,
}: {
  name: string;
  src?: string | null;
  className?: string;
  priority?: boolean;
}) {
  const photo = businessCoverSource(src);
  // Görsel açılamazsa (ör. yayından kaldırılan işletmenin görseli sunulmaz)
  // kırık resim yerine standart kapak gösterilir.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (photo && failedSrc !== photo) return (
    <img src={photo} alt={`${name} kapak görseli`} width={1280} height={720}
      loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"}
      onError={() => setFailedSrc(photo)}
      className={cn("object-cover", className)} />
  );
  return (
    <div role="img" aria-label={`${name} standart kapak görseli`}
      data-testid="business-brand-cover"
      className={cn("relative isolate flex items-center justify-center overflow-hidden bg-primary text-primary-foreground [container-type:inline-size]", className)}>
      <div aria-hidden className="absolute -right-[12%] -top-[65%] size-[100cqw] rounded-full border-[1.5cqw] border-current opacity-10" />
      <div aria-hidden className="absolute -bottom-[80%] -left-[20%] size-[90cqw] rounded-full bg-current opacity-5" />
      <div className={cn("relative z-10 w-full px-[8%] py-[4%] text-center font-semibold leading-tight [overflow-wrap:anywhere]",
        name.length > 36 ? "[font-size:clamp(10px,4.5cqw,32px)]" : "[font-size:clamp(12px,6cqw,42px)]")}>
        {name}
      </div>
    </div>
  );
}

export function BusinessMonogram({ name, className }: { name: string; className?: string }) {
  return (
    <div role="img" aria-label={`${name} standart amblemi`}
      className={cn("flex shrink-0 items-center justify-center bg-primary text-primary-foreground font-semibold", className)}>
      {businessInitials(name)}
    </div>
  );
}