/**
 * HS.Estúdio (#2801): os vídeos em pastas, a lixeira e o envio de vídeo novo.
 * O que a pessoa vê quem decide é a API; aqui só se desenha. O vídeo aberto fica
 * no endereço (`?video=`), para o "voltar" do celular fechar o detalhe.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, CircleHelp, Clapperboard, Clock, LayoutGrid, List, Loader2, Plus, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { DetalheDoVideo } from "@/components/estudio/DetalheDoVideo";
import { JanelaComoUsar } from "@/components/estudio/JanelaComoUsar";
import { JanelaNovoVideo } from "@/components/estudio/JanelaNovoVideo";
import { Confirmar, JanelaDaPasta, JanelaDeExportar, JanelaDeNome, QuemUsaOEstudio } from "@/components/estudio/JanelasDoEstudio";
import { LixeiraDoEstudio } from "@/components/estudio/LixeiraDoEstudio";
import { Aviso, Cabecalho } from "@/components/estudio/partes";
import { MarcaDaPasta, TrilhoDoEstudio, type PedidoDePasta, type VisaoDaTela } from "@/components/estudio/TrilhoDoEstudio";
import { VideosDoEstudio, type AcoesDoVideo } from "@/components/estudio/VideosDoEstudio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAcessoAoEstudio } from "@/hooks/use-acesso-estudio";
import { useAcoesDoEstudio, useEstudio } from "@/hooks/use-estudio";
import { useIsMobile } from "@/hooks/use-mobile";
import { acima, comSubpastas, contar, diasParaSair, emArvore, falarDias, filtrar, type Pasta, type ProjetoNaLista } from "@/lib/estudio-projetos";
import { api } from "@/lib/api";
import { linkNovoDe } from "@/lib/estudio-links";
import { abrirDownload, ligarAvisosDeExportacao } from "@/lib/video/aviso-de-exportacoes";
import { CORA, enviando, useEnvioDeVideo } from "@/lib/video/novo-video";
import { registrarExportacao } from "@/lib/video/vigia-de-exportacoes";
import { cn } from "@/lib/utils";

const MODO = "hsos-estudio-modo";
const lerModo = () => { try { return localStorage.getItem(MODO) === "lista" ? "lista" : "capas"; } catch { return "capas"; } };
const TITULOS = { todos: "Todos os vídeos", recentes: "Recentes", sem_pasta: "Sem pasta", arquivados: "Arquivados" };
const LEGENDAS = { todos: "do mais recente ao mais antigo", recentes: "mexidos nos últimos 7 dias", sem_pasta: "só quem enviou e o administrador veem", arquivados: "fora da lista, nada apagado" };
type JanelaDeVideo = { tipo: "exportar" | "renomear" | "apagar"; video: ProjetoNaLista };

export default function EstudioPage() {
  const acesso = useAcessoAoEstudio();
  if (!acesso) return <p className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 size={16} className="animate-spin" />Abrindo o Estúdio…</p>;
  return acesso.pode ? <Estudio admin={acesso.admin} /> : <Navigate to="/chat" replace />;
}

/** O mesmo que o banco faz (migração 070): apagar pasta nunca aumenta quem vê. */
function paraOnde(p: Pasta, pastas: Pasta[]): string {
  const deCima = p.visibilidade === "equipe" ? pastas.find((x) => x.id === p.pai_id) : undefined;
  return deCima
    ? `Os vídeos dela não são apagados: sobem para a pasta "${deCima.nome}".`
    : "Os vídeos dela não são apagados: vão para Sem pasta, onde só quem enviou e o administrador veem.";
}

async function baixarFinal(v: ProjetoNaLista) {
  try { abrirDownload((await api<{ url: string }>(`/estudio/projetos/${encodeURIComponent(v.projeto)}/final`)).url); }
  catch (e) { toast.error("Não consegui baixar agora", { description: e instanceof Error ? e.message : "Tente de novo em instantes." }); }
}

function Estudio({ admin }: { admin: boolean }) {
  const navegar = useNavigate();
  const celular = useIsMobile();
  const [params, setParams] = useSearchParams();
  const { videos, guardarDias, carregando, fora, desatualizado, pastas, pessoas, eu, recarregar } = useEstudio(true);
  const acoes = useAcoesDoEstudio();
  const envio = useEnvioDeVideo();
  const [visao, setVisao] = useState<VisaoDaTela>({ tipo: "todos" });
  const [busca, setBusca] = useState("");
  const [modo, setModo] = useState<"capas" | "lista">(lerModo);
  const [novo, setNovo] = useState(false);
  const [guia, setGuia] = useState(false);
  const [acesso, setAcesso] = useState(false);
  const [daPasta, setDaPasta] = useState<PedidoDePasta | null>(null);
  const [doVideo, setDoVideo] = useState<JanelaDeVideo | null>(null);

  const fecharNovo = useCallback(() => setNovo(false), []);
  useEffect(ligarAvisosDeExportacao, []);
  useEffect(() => { try { localStorage.setItem(MODO, modo); } catch { /* sem storage: vale nesta visita */ } }, [modo]);

  const pasta = visao.tipo === "pasta" ? pastas.find((p) => p.id === visao.id) ?? null : null;
  const sumiu = visao.tipo === "pasta" && !pasta && !carregando;
  useEffect(() => { if (sumiu) setVisao({ tipo: "todos" }); }, [sumiu]);

  const contagem = useMemo(() => contar(videos, Date.now(), pastas), [videos, pastas]);
  const lista = useMemo(
    () => (visao.tipo === "lixeira" ? [] : filtrar(videos, visao, busca, Date.now(), visao.tipo === "pasta" ? comSubpastas(pastas, visao.id) : undefined)),
    [videos, visao, busca, pastas]);
  const saindo = visao.tipo === "todos" && !busca ? lista.filter((v) => diasParaSair(v, guardarDias) !== null) : [];
  const aberto = visao.tipo === "lixeira" ? null : videos.find((v) => v.projeto === params.get("video")) ?? null;

  const abrir = useCallback((projeto: string | null) => setParams((p) => { const n = new URLSearchParams(p); if (projeto) n.set("video", projeto); else n.delete("video"); return n; }, { replace: !projeto }), [setParams]);
  const mudarVisao = (v: VisaoDaTela) => { setVisao(v); abrir(null); };
  const acoesDe = (v: ProjetoNaLista): AcoesDoVideo => ({
    abrir: () => abrir(aberto?.projeto === v.projeto ? null : v.projeto),
    editar: () => navegar(`/estudio/editar/${encodeURIComponent(v.projeto)}`),
    conversar: () => navegar(`/chat?agent=${CORA}`),
    baixar: () => void baixarFinal(v),
    exportar: () => setDoVideo({ tipo: "exportar", video: v }),
    renomear: () => setDoVideo({ tipo: "renomear", video: v }),
    mover: (id) => void acoes.mudarVideo(v.projeto, { pasta_id: id }),
    arquivar: (sim) => { void acoes.mudarVideo(v.projeto, { arquivado: sim }); if (aberto?.projeto === v.projeto) abrir(null); },
    apagar: () => setDoVideo({ tipo: "apagar", video: v }),
  });
  const exportar = async (v: ProjetoNaLista, nome: string, qualidade: "alta" | "leve") => {
    const desde = Date.now();
    if (!(await acoes.exportar(v.projeto, qualidade))) return false;
    const link = await linkNovoDe(v.projeto);
    if ("base" in link) registrarExportacao({ projeto: v.projeto, nome, servico: link.base, desde, duracao: v.duracao });
    toast.success("Exportação pedida", { description: "Você recebe um aviso quando ficar pronta." });
    return true;
  };

  const titulo = visao.tipo === "pasta" ? [...acima(pastas, visao.id).reverse().map((p) => p.nome), pasta?.nome ?? ""].join(" › ") : visao.tipo === "lixeira" ? "Lixeira" : TITULOS[visao.tipo];
  const botaoNovo = <><Plus size={16} />Novo vídeo</>;
  const vazio = busca ? <Aviso icone={<Search size={30} />} titulo="Nenhum vídeo com esse nome" />
    : !videos.length ? <Aviso icone={<Clapperboard size={36} />} titulo="Nenhum vídeo ainda" texto="Envie um vídeo gravado. A Cora corta, põe legenda e mostra para você aprovar." botao={botaoNovo} aoClicar={() => setNovo(true)} />
      : visao.tipo === "pasta" ? <Aviso icone={<Clapperboard size={36} />} titulo="Pasta vazia" texto={`${celular ? "Mova" : "Arraste"} um vídeo para cá ou crie um novo com a pasta aberta.`} botao={botaoNovo} aoClicar={() => setNovo(true)} />
        : <Aviso icone={<Clapperboard size={36} />} titulo="Nada aqui" />;

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-3.5 py-3 md:px-5">
        <h1 className="mr-auto flex items-center gap-2 text-lg font-semibold md:text-xl">
          {celular ? <button type="button" aria-label="Voltar ao início" className="-ml-1 rounded p-1" onClick={() => navegar("/")}><ArrowLeft size={20} /></button> : <Clapperboard size={20} className="text-primary" aria-hidden />}
          Estúdio
        </h1>
        <label className="relative order-last w-full md:order-none md:w-52">
          <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar vídeo" aria-label="Buscar vídeo" className="h-9 pl-8" />
        </label>
        {!celular && (
          <div role="group" aria-label="Ver como" className="flex overflow-hidden rounded-lg border border-border bg-card">
            {([["capas", "Capas", LayoutGrid], ["lista", "Lista", List]] as const).map(([m, rotulo, Icone]) => (
              <button key={m} type="button" aria-label={rotulo} title={rotulo} aria-pressed={modo === m} onClick={() => setModo(m)}
                className={cn("grid h-8 w-9 place-items-center text-muted-foreground", modo === m && "bg-[var(--action-tint)] text-primary")}><Icone size={16} /></button>
            ))}
          </div>
        )}
        <Button variant="ghost" className="h-9 gap-1.5" onClick={() => setGuia(true)}><CircleHelp size={16} aria-hidden />Como usar</Button>
        <Button className="h-9 gap-1.5" onClick={() => setNovo(true)} disabled={fora}>{botaoNovo}</Button>
      </header>

      {envio && envio.etapa !== "pronto" && !novo && (
        <button type="button" onClick={() => setNovo(true)} className="flex items-center gap-2 border-b border-border bg-[var(--action-tint)] px-5 py-2 text-left text-sm">
          {enviando(envio) && <Loader2 size={15} className="animate-spin text-primary" aria-hidden />}
          <span className="min-w-0 flex-1 truncate">{envio.erro ? `O envio de "${envio.pedido.nome}" parou: ${envio.erro}` : `Enviando "${envio.pedido.nome}"`}</span>
          {!envio.erro && envio.total > 0 && <b className="tabular-nums">{Math.floor((envio.enviado / envio.total) * 100)}%</b>}
          <span className="text-primary">Ver</span>
        </button>
      )}

      {celular && (
        <nav aria-label="Pastas" className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-border px-3.5 py-2.5 [scrollbar-width:none]">
          {[{ v: { tipo: "todos" } as VisaoDaTela, nome: "Todos", pasta: null }, ...emArvore(pastas).map(({ pasta: p }) => ({ v: { tipo: "pasta", id: p.id } as VisaoDaTela, nome: p.nome, pasta: p })),
            { v: { tipo: "arquivados" } as VisaoDaTela, nome: "Arquivados", pasta: null }, { v: { tipo: "lixeira" } as VisaoDaTela, nome: "Lixeira", pasta: null }].map((c) => {
            const on = c.v.tipo === visao.tipo && (c.v.tipo !== "pasta" || (visao.tipo === "pasta" && visao.id === c.v.id));
            return (
              <button key={c.pasta?.id ?? c.v.tipo} type="button" aria-current={on || undefined} onClick={() => mudarVisao(c.v)}
                className={cn("flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border px-3 py-2 text-sm", on && "border-primary bg-[var(--action-tint)] font-semibold text-primary")}>
                {c.pasta && <MarcaDaPasta pasta={c.pasta} tamanho={13} />}{c.nome}
              </button>
            );
          })}
        </nav>
      )}

      <div className="flex min-h-0 flex-1">
        {!celular && <TrilhoDoEstudio visao={visao} aoMudar={mudarVisao} pastas={pastas} pessoas={pessoas} eu={eu} contagem={contagem} admin={admin} acoes={acoes} aoPedir={setDaPasta} aoAbrirAcesso={() => setAcesso(true)} />}
        <section aria-label="Vídeos" className="min-w-0 flex-1 overflow-y-auto p-3.5 md:px-5 md:pb-7 md:pt-4">
          {fora ? <Aviso titulo="O Estúdio está fora do ar" texto="Seus vídeos estão guardados e o resto do HS.OS funciona normalmente." botao={<><RefreshCw size={15} />Tentar de novo</>} aoClicar={() => void recarregar()} />
            : visao.tipo === "lixeira" ? <LixeiraDoEstudio acoes={acoes} admin={admin} />
              : <>
                <Cabecalho titulo={titulo} legenda={visao.tipo === "pasta" ? undefined : LEGENDAS[visao.tipo]} fim={carregando ? undefined : `${lista.length} ${lista.length === 1 ? "vídeo" : "vídeos"}`} />
                {desatualizado && <p role="status" className="mb-3 text-sm text-muted-foreground">O Estúdio não respondeu agora; esta lista pode estar atrasada.</p>}
                {saindo.length > 0 && (
                  <div className="mb-3.5 flex items-start gap-2.5 rounded-lg px-3 py-2.5 text-sm" style={{ background: "var(--tint-warning)", color: "var(--on-tint-warning)" }}>
                    <Clock size={17} className="mt-0.5 shrink-0" aria-hidden />
                    <span>{saindo.length === 1 ? "1 vídeo parado perde" : `${saindo.length} vídeos parados perdem`} os arquivos originais {falarDias(Math.min(...saindo.map((v) => diasParaSair(v, guardarDias)!)))}. O final e o histórico ficam guardados.</span>
                    <button type="button" className="ml-auto font-semibold underline" onClick={() => abrir(saindo.reduce((a, b) => (a.atualizado < b.atualizado ? a : b)).projeto)}>Ver</button>
                  </div>
                )}
                {carregando ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 size={16} className="animate-spin" />Carregando…</p>
                  : lista.length ? <VideosDoEstudio videos={lista} modo={celular ? "capas" : modo} aberto={aberto?.projeto ?? null} eu={eu} pastas={pastas} guardarDias={guardarDias} acoesDe={acoesDe} />
                    : vazio}
              </>}
        </section>
        {aberto && !fora && <DetalheDoVideo video={aberto} pastas={pastas} eu={eu} guardarDias={guardarDias} celular={celular} acoes={acoesDe(aberto)} aoFechar={() => abrir(null)} aoEnviarOutro={() => setNovo(true)} />}
      </div>

      <JanelaComoUsar aberta={guia} aoFechar={() => setGuia(false)} />
      <JanelaNovoVideo aberta={novo} aoFechar={fecharNovo} pasta={pasta} />
      {acesso && <QuemUsaOEstudio aoFechar={() => setAcesso(false)} />}
      {doVideo?.tipo === "exportar" && <JanelaDeExportar nomeInicial={doVideo.video.nome} aoFechar={() => setDoVideo(null)} aoExportar={(nome, q) => exportar(doVideo.video, nome, q)} />}
      {doVideo?.tipo === "renomear" && <JanelaDeNome titulo="Renomear vídeo" inicial={doVideo.video.nome} aoFechar={() => setDoVideo(null)} aoSalvar={(nome) => acoes.mudarVideo(doVideo.video.projeto, { nome })} />}
      {doVideo?.tipo === "apagar" && <Confirmar aberta titulo={`Apagar "${doVideo.video.nome}"?`} texto="Ele sai da lista de todos e fica 15 dias na Lixeira. Até lá, dá para restaurar." botao="Apagar" aoFechar={() => setDoVideo(null)}
        aoConfirmar={async () => { const deu = await acoes.apagarVideo(doVideo.video.projeto); if (deu) abrir(null); return deu; }} />}
      {daPasta?.tipo === "nova" && <JanelaDaPasta pasta={null} naPasta={pastas.find((p) => p.id === daPasta.pai)?.nome} pessoas={pessoas} eu={eu} aoFechar={() => setDaPasta(null)}
        aoSalvar={async (m) => { const p = await acoes.criarPasta({ ...m, pai_id: daPasta.pai }); return !!p; }} />}
      {daPasta?.tipo === "quem_ve" && <JanelaDaPasta pasta={daPasta.pasta} pessoas={pessoas} eu={eu} aoFechar={() => setDaPasta(null)} aoSalvar={({ visibilidade, pessoas: quem }) => acoes.mudarPasta(daPasta.pasta.id, { visibilidade, pessoas: quem })} />}
      {daPasta?.tipo === "renomear" && <JanelaDeNome titulo="Renomear pasta" inicial={daPasta.pasta.nome} aoFechar={() => setDaPasta(null)} aoSalvar={(nome) => acoes.mudarPasta(daPasta.pasta.id, { nome })} />}
      {daPasta?.tipo === "apagar" && <Confirmar aberta titulo={`Apagar a pasta "${daPasta.pasta.nome}"?`} texto={paraOnde(daPasta.pasta, pastas)} botao="Apagar pasta" aoFechar={() => setDaPasta(null)} aoConfirmar={() => acoes.apagarPasta(daPasta.pasta.id)} />}
    </div>
  );
}
