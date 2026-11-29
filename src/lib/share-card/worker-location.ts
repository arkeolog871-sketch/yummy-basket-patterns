/**
 * satori ve @jsquash/webp'in Emscripten yükleyicileri Workers ortamını
 * "web worker" sanıp başlarken `self.location.href` okuyor; Cloudflare
 * Workers'ta `location` yok ve başlatma "Cannot read properties of
 * undefined (reading 'href')" ile düşüyordu. Yalnızca başlatma süresince
 * geçici bir `location` verilir, sonra kaldırılır (diğer kod etkilenmez).
 */
export async function withWorkerLocation<T>(run: () => Promise<T>): Promise<T> {
  const scope = globalThis as { location?: unknown };
  if (scope.location !== undefined) return run();
  Object.defineProperty(scope, "location", {
    value: { href: "https://uygulamamcebimde.online/" },
    configurable: true,
    writable: true,
  });
  try {
    return await run();
  } finally {
    delete scope.location;
  }
}
