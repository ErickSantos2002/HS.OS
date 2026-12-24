/* Régua das etapas no alto do editor (05/10): em que etapa o vídeo está. Não bloqueia nada —
   quem edita à mão usa todas as ferramentas; a régua só mostra o ponto do caminho. */
import { Check } from "lucide-react";
import { ETAPAS, oQueVemDepois, type EtapaDoProjeto, type NumeroDaEtapa } from "@/lib/video/etapas";

export function ReguaDasEtapas({ etapa }: { etapa?: EtapaDoProjeto }) {
  if (!etapa) return null;
  const depois = oQueVemDepois(etapa.atual);
  return (
    <ol className="estudio-etapas" aria-label={`Etapa ${etapa.atual} de 3: ${ETAPAS[etapa.atual].nome}`}
      title={`Agora: ${ETAPAS[etapa.atual].nome} (${ETAPAS[etapa.atual].entra}). Você aprova ${ETAPAS[etapa.atual].aprova}.${depois ? ` Depois: ${depois}.` : ""}`}>
      {([1, 2, 3] as NumeroDaEtapa[]).map((n) => {
        const feita = !!etapa.aprovadas[String(n) as "1"], agora = n === etapa.atual && !feita;
        return (
          <li key={n} className={`estudio-etapas__e${feita ? " is-feita" : agora ? " is-agora" : ""}`}>
            {feita ? <Check size={11} aria-hidden /> : <span aria-hidden>{n}</span>}
            <span className="estudio-etapas__nome">{ETAPAS[n].curto}</span>
          </li>
        );
      })}
    </ol>
  );
}
