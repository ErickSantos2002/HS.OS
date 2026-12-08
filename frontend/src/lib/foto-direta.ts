/*
 * Foto pela porta `/storage/foto/…` (sem o 302 do R2), para quando o navegador
 * precisa LER a imagem — "baixar como imagem" do organograma. Ver o porquê em
 * `backend/app/routers/storage.py` (`baixar_foto`). Qualquer URL que não seja
 * foto do nosso storage volta igual.
 */
export function fotoDireta(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/^(.*\/storage)\/agent-files\/(avatars\/[^?#]+)/);
  return m ? `${m[1]}/foto/agent-files/${m[2]}` : url;
}
