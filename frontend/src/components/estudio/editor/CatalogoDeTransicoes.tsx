/* Aba Transições (04/10): cada transição com uma amostra animada (passa o mouse para ver).
   Clicar põe no corte selecionado (ou no mais perto da agulha); arrastar para um trecho da
   faixa Vídeo põe na entrada dele; "em todos os cortes" aplica no vídeo inteiro. */
import { useEffect, useRef, useState } from "react";
import { ORDEM_DAS_TRANSICOES, TRANSICOES, comporPassagem } from "@/lib/video/transicoes";
import { ehPro } from "@/lib/video/efeitos";
import { Button } from "@/components/ui/button";
import { lacoDeAmostra } from "@/lib/video/relogio";

const W = 108, H = 192;

/** Os dois quadros da amostra: o vídeo (quando há) e um quadro azul com "B". */
function quadros(fundo: string | null): Promise<[CanvasImageSource, CanvasImageSource]> {
  const pintar = (cor1: string, cor2: string, letra: string) => {
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d")!, g = x.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, cor1); g.addColorStop(1, cor2); x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.fillStyle = "rgba(255,255,255,.85)"; x.font = "700 44px Sora, Inter, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(letra, W / 2, H / 2);
    return c;
  };
  const b = pintar("#3D61FF", "#1B2A7A", "B");
  if (!fundo) return Promise.resolve([pintar("#2A2F45", "#11141F", "A"), b]);
  return new Promise((ok) => {
    const i = new Image();
    i.onload = () => { const c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d")!;
      const k = Math.max(W / i.width, H / i.height); x.drawImage(i, (W - i.width * k) / 2, (H - i.height * k) / 2, i.width * k, i.height * k); ok([c, b]); };
    i.onerror = () => ok([pintar("#2A2F45", "#11141F", "A"), b]);
    i.src = fundo;
  });
}

function Amostra({ tipo, imgs, viva }: { tipo: string; imgs: [CanvasImageSource, CanvasImageSource] | null; viva: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current, ctx = c?.getContext("2d");
    if (!c || !ctx || !imgs) return;
    const desenhar = (p: number) => { ctx.clearRect(0, 0, W, H); if (tipo === "corte") ctx.drawImage(p <= 0.5 ? imgs[0] : imgs[1], 0, 0, W, H); else comporPassagem(ctx, tipo, p, imgs[0], imgs[1], W, H); };
    if (!viva || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { desenhar(0.5); return; }
    const t0 = performance.now();
    desenhar(0.5);
    // fora da tela ou com a prévia tocando, fica parada (06/12)
    return lacoDeAmostra(c, (agora) => {
      // 0,4 s no A, 0,9 s passando, 0,5 s no B
      const ciclo = ((agora - t0) / 1000) % 1.8;
      desenhar(ciclo < 0.4 ? 0 : ciclo < 1.3 ? (ciclo - 0.4) / 0.9 : 1);
    });
  }, [tipo, imgs, viva]);
  return <canvas ref={ref} width={W} height={H} className="estudio-transicao__tela" aria-hidden />;
}

export function CatalogoDeTransicoes({ fundo, emUso, onAplicar, onAplicarEmTodos, alvo }: {
  fundo: string | null;
  /** quantos cortes usam cada transição */
  emUso: Record<string, number>;
  onAplicar: (tipo: string) => void;
  onAplicarEmTodos: (tipo: string) => void;
  /** onde o clique vai pôr (texto curto), ou null se não há corte */
  alvo: string | null;
}) {
  const [imgs, setImgs] = useState<[CanvasImageSource, CanvasImageSource] | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  const [escolhida, setEscolhida] = useState<string | null>(null);
  useEffect(() => { let vivo = true; void quadros(fundo).then((q) => { if (vivo) setImgs(q); }); return () => { vivo = false; }; }, [fundo]);
  return (
    <div className="estudio-transicoes">
      <p className="estudio-dica">{alvo ? `Clique para pôr ${alvo}, ou arraste até um trecho da faixa Vídeo.` : "Precisa de pelo menos dois trechos no vídeo."}</p>
      {[["Com efeito", ORDEM_DAS_TRANSICOES.filter((id) => TRANSICOES[id].deEfeito)], ["Clássicas", ORDEM_DAS_TRANSICOES.filter((id) => !TRANSICOES[id].deEfeito)]].map(([titulo, ids]) => (
      <div key={titulo as string} className="estudio-transicoes__grupo">
      <div className="estudio-presets__titulo">{titulo as string}</div>
      <div className="estudio-transicoes__grade">
        {(ids as string[]).map((id) => {
          const t = TRANSICOES[id];
          return (
            <button key={id} type="button" className={`estudio-transicao ${escolhida === id ? "is-on" : ""}`} draggable disabled={!alvo}
              onDragStart={(e) => e.dataTransfer.setData("text/transicao", id)}
              onMouseEnter={() => setSobre(id)} onMouseLeave={() => setSobre((s) => (s === id ? null : s))} onFocus={() => setSobre(id)} onBlur={() => setSobre(null)}
              onClick={() => { setEscolhida(id); onAplicar(id); }} title={t.descricao}>
              <Amostra tipo={id} imgs={imgs} viva={sobre === id} />
              <b>{t.nome}{ehPro(t) && <em className="estudio-transicao__pro">✦ Pro</em>}</b>
              {emUso[id] ? <small>em {emUso[id]} {emUso[id] === 1 ? "corte" : "cortes"}</small> : <small>{t.duracao ? `${t.duracao.toFixed(2).replace(".", ",")} s` : "sem passagem"}</small>}
            </button>
          );
        })}
      </div>
      </div>
      ))}
      {escolhida && alvo && (
        <Button size="sm" variant="outline" className="h-8 w-full text-xs" onClick={() => onAplicarEmTodos(escolhida)}>
          Usar {TRANSICOES[escolhida].nome} em todos os cortes
        </Button>
      )}
    </div>
  );
}
