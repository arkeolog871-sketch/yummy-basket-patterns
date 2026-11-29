// Nitro/unwasm: "?module" son ekiyle içe aktarılan .wasm dosyası önceden
// derlenmiş WebAssembly.Module olarak gelir (Cloudflare Workers bunu ister).
declare module "*.wasm?module" {
  const wasmModule: WebAssembly.Module;
  export default wasmModule;
}
