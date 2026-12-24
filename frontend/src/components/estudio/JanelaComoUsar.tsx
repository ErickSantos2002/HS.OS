/** O guia do Estúdio, aberto na própria tela. Cada frase aqui foi conferida na bateria de 24/12/2026 (#2801): mudou o jeito de usar, mude junto. */
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const PASSOS: [string, string][] = [
  ["Envie o vídeo", "Em \"Novo vídeo\", dê um nome, escolha os arquivos e diga o que quer: onde vai publicar, duração, tom. Pode mandar várias partes e fotos juntas."],
  ["Espere a análise", "Um minuto de gravação leva cerca de um minuto. Pode sair da página: a Cora avisa na conversa."],
  ["Confira o corte", "Ela tira erros, repetições e pausas e mostra um cartão. Olhe \"o que ficou de fora\" e os avisos em amarelo antes de aprovar."],
  ["Aprove", "\"Aprovar corte\" mostra o visual antes. \"Aprovar e ir direto ao final\" entrega o vídeo pronto, com legenda e capa."],
  ["Ajuste e baixe", "Peça a mudança por escrito ou mexa você em \"Editar\" (só no computador). Depois, \"Baixar\"."],
];
const PEDIDOS = [
  "Edite para Reels, até 40 segundos. Tire os erros e as repetições e me mostre o corte.",
  "Junte as duas partes e mostre a foto do detector enquanto falo dos sensores.",
  "A legenda escreveu \"agente\", o certo é \"agende\".",
  "Desfaça a última mudança.",
];
const DICAS = [
  "Diga sempre de qual vídeo está falando, pelo nome.",
  "Assista ao final inteiro antes de publicar: nome, número e norma são por sua conta.",
  "Baixe o que for guardar. A gravação original sai do Estúdio depois de um tempo parada, e a tela avisa antes.",
  "Vídeo apagado vai para a Lixeira e pode voltar.",
];

export function JanelaComoUsar({ aberta, aoFechar }: { aberta: boolean; aoFechar: () => void }) {
  return (
    <Dialog open={aberta} onOpenChange={(sim) => { if (!sim) aoFechar(); }}>
      <DialogContent className="max-h-[88dvh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Como usar o Estúdio</DialogTitle>
          <DialogDescription>Você manda a gravação, a Cora edita e nada sai sem você aprovar.</DialogDescription>
        </DialogHeader>
        <ol className="mt-3 grid gap-3">
          {PASSOS.map(([titulo, texto], i) => (
            <li key={titulo} className="flex gap-3 text-sm">
              <span aria-hidden className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[var(--action-tint)] text-xs font-semibold text-primary">{i + 1}</span>
              <span className="text-muted-foreground"><b className="block font-semibold text-foreground">{titulo}</b>{texto}</span>
            </li>
          ))}
        </ol>
        <section className="mt-5 grid gap-2">
          <h3 className="text-sm font-semibold">Pedidos que funcionam</h3>
          <ul className="grid gap-1.5">{PEDIDOS.map((p) => <li key={p} className="rounded-lg bg-secondary px-3 py-2 text-sm">{p}</li>)}</ul>
        </section>
        <section className="mt-5 grid gap-2">
          <h3 className="text-sm font-semibold">Vale saber</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{DICAS.map((d) => <li key={d}>{d}</li>)}</ul>
        </section>
      </DialogContent>
    </Dialog>
  );
}
