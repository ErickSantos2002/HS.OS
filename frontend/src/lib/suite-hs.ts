/*
 * Os outros sistemas da HS (PK-45, item 4.2 do cartão 2880). Só links — cada
 * um tem login próprio. A fonte é a lista da CentralHS
 * (`centralhs-sistema/src/App.tsx`); sistema novo entra lá e aqui.
 */
import {
  BarChart3, BriefcaseBusiness, ClipboardCheck, FileCheck2, Gauge, Headphones,
  ListChecks, Package, TrendingUp, Users, Wrench, type LucideIcon,
} from "lucide-react";

export interface SistemaDaSuite {
  nome: string;
  url: string;
  /** O que a pessoa faz lá — uma linha, sem jargão. */
  descricao: string;
  icone: LucideIcon;
}

export const SUITE_HS: SistemaDaSuite[] = [
  { nome: "TaskHS", url: "https://taskhs.healthsafetytech.com", descricao: "Quadro de tarefas e processos", icone: ListChecks },
  { nome: "GrowthHS", url: "https://hsgrowth.healthsafetytech.com", descricao: "CRM: funil e vendas", icone: TrendingUp },
  { nome: "DataCoreHS", url: "https://datacorehs.healthsafetytech.com", descricao: "Notas, estoque e clientes", icone: BarChart3 },
  { nome: "GestorHS", url: "https://gestorhs.healthsafetytech.com", descricao: "Calibração e manutenção", icone: Wrench },
  { nome: "DocsHS", url: "https://docshs.healthsafetytech.com", descricao: "Qualidade (ISO 9001) e documentos", icone: FileCheck2 },
  { nome: "TalentHS", url: "https://talenths.healthsafetytech.com", descricao: "RH, ausências e desenvolvimento", icone: Users },
  { nome: "ChamadosHS", url: "https://chamadoshs.healthsafetytech.com", descricao: "Chamados internos para a TI", icone: ClipboardCheck },
  { nome: "HelpHS", url: "https://helphs.healthsafetytech.com", descricao: "Suporte aos clientes", icone: Headphones },
  { nome: "ControlHS", url: "https://controlhs.healthsafetytech.com", descricao: "Patrimônio da empresa", icone: Package },
  { nome: "HealthScore", url: "https://healthscore.healthsafetytech.com", descricao: "Treino de vendas com IA", icone: Gauge },
];

export const ICONE_DA_SUITE = BriefcaseBusiness;
