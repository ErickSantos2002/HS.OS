/** Quem fez o passo: um agente (cor de IA) ou uma pessoa. */
import { nomeDoAutor } from "@/lib/estudio-autor";

export function ChipDoAutor({ autor, ehAgente }: { autor: string; ehAgente: boolean }) {
  return <b className={ehAgente ? "q-ag" : "q-vc"}>{nomeDoAutor(autor)}</b>;
}
