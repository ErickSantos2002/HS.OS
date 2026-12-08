/*
 * Foto de perfil reduzida no envio (PK-27, item 3.4).
 *
 * O avatar aparece com 30–40 px e era guardado como saía do recorte (512×512
 * PNG, centenas de KB) — a lista de 23 Guardis pintava aos poucos. O DN.OS
 * resolve pedindo miniatura ao Supabase (`/render/image/`); o nosso storage é
 * R2 atrás de redirecionamento e não reduz nada. Então reduzimos ANTES de
 * subir: 256 px cobre tela retina no maior tamanho em que a foto aparece.
 * PNG continua PNG porque o recorte é redondo (fundo transparente).
 */
export const LADO_DA_FOTO = 256;

/** Lado final: nunca amplia, só reduz. */
export function ladoReduzido(largura: number, altura: number, max = LADO_DA_FOTO): { w: number; h: number } {
  const maior = Math.max(largura, altura);
  if (maior <= max) return { w: largura, h: altura };
  const f = max / maior;
  return { w: Math.round(largura * f), h: Math.round(altura * f) };
}

/** Reduz a imagem; em qualquer falha (navegador sem canvas) devolve a original. */
export async function reduzirFoto(blob: Blob, max = LADO_DA_FOTO): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(blob);
    const { w, h } = ladoReduzido(bmp.width, bmp.height, max);
    if (w === bmp.width && h === bmp.height) return blob;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return blob;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, 0, 0, w, h);
    const tipo = blob.type === "image/jpeg" ? "image/jpeg" : "image/png";
    const menor = await new Promise<Blob | null>((r) => canvas.toBlob(r, tipo, 0.9));
    return menor && menor.size < blob.size ? menor : blob;
  } catch {
    return blob;
  }
}
