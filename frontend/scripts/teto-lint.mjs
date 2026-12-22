/**
 * Teto de erros do ESLint: só pode descer.
 *
 * Em 22/12/2026 o lint tinha 347 erros herdados (312 são `any`). Exigir zero
 * deixaria o CI vermelho para sempre, e CI sempre vermelho ninguém olha. Aqui
 * o erro NOVO reprova; quem consertar algum baixa o TETO.
 */
import { ESLint } from "eslint";

const TETO = 347;
const resultado = await new ESLint().lintFiles(["."]);
const erros = resultado.reduce((soma, r) => soma + r.errorCount, 0);
console.log(`ESLint: ${erros} erros (teto ${TETO})`);
if (erros > TETO) {
  const formato = await new ESLint().loadFormatter("stylish");
  console.log(await formato.format(ESLint.getErrorResults(resultado)));
  process.exit(1);
}
if (erros < TETO) console.log(`Dá para baixar o TETO para ${erros}.`);
