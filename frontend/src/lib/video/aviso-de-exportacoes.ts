/** Avisa que o vídeo exportado ficou pronto, em qualquer tela do HS.OS. Ligar duas vezes não avisa duas vezes. */
import { toast } from "sonner";
import { showNotification } from "@/lib/browser-notifications";
import { nomeDoArquivo } from "@/lib/video/exportar";
import { aoTerminarExportacao, iniciarVigiaDeExportacoes } from "@/lib/video/vigia-de-exportacoes";

/** O motor manda o arquivo com nome: `<a download>` não vale para outro endereço. */
export function baixarDoEstudio(url: string, nome: string) {
  abrirDownload(`${url}${url.includes("?") ? "&" : "?"}baixar=${encodeURIComponent(nomeDoArquivo(nome))}`);
}
/** Endereço que já traz o nome do arquivo (rota `/final` e cópia no R2). */
export function abrirDownload(url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.target = "_blank"; a.rel = "noopener noreferrer";
  document.body.appendChild(a); a.click(); a.remove();
}

let ligado = false;
export function ligarAvisosDeExportacao() {
  if (ligado) return;
  ligado = true;
  aoTerminarExportacao((e) => {
    if (e.fase === "erro") { toast.error(`"${e.nome}": a exportação não deu certo`, { description: e.erro, duration: 30_000 }); return; }
    if (e.fase !== "pronto" || !e.url) return;
    const url = e.url;
    toast.success(`"${e.nome}" está pronto`, { duration: 5 * 60_000, action: { label: "Baixar", onClick: () => baixarDoEstudio(url, e.nome) } });
    void showNotification({ title: "Vídeo pronto no Estúdio", body: e.nome, tag: `exportacao-${e.projeto}`, url: "/estudio" });
  });
  iniciarVigiaDeExportacoes();
}
