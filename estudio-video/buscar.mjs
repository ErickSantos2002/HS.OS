/**
 * Baixar o que vem de link de fora (#2801). No original era um `fetch` que seguia redirecionamento sozinho: um
 * link escrito pelo modelo podia levar o serviço a um endereço da própria máquina. Aqui cada parada é conferida,
 * e a conferência é na hora de ligar: o endereço conferido é o mesmo em que se liga (nome que muda não engana).
 */
import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP } from "node:net";

const FECHADOS = new BlockList();
for (const [rede, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24],
  ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]]) FECHADOS.addSubnet(rede, bits, "ipv4");
// em IPv6 só 2000::/3 é da internet; destes, 2002::/16 e 2001::/32 embrulham um IPv4 qualquer
const ABERTOS6 = new BlockList(); ABERTOS6.addSubnet("2000::", 3, "ipv6");
const EMBRULHOS6 = new BlockList(); for (const [r, b] of [["2002::", 16], ["2001::", 32], ["2001:db8::", 32]]) EMBRULHOS6.addSubnet(r, b, "ipv6");

export function enderecoPublico(ip) {
  const v = isIP(String(ip));
  if (v === 4) return !FECHADOS.check(ip, "ipv4");
  return v === 6 && ABERTOS6.check(ip, "ipv6") && !EMBRULHOS6.check(ip, "ipv6");
}

const PADRAO = { protocolos: ["https:"], portas: [""], resolver: (h) => lookup(h, { all: true }), ligarEm: null };
const RECUSA = "este endereço não é aceito: mande um link https público";

function conferir(texto, op) {
  let u; try { u = new URL(texto); } catch { throw Error(RECUSA); }
  if (!op.protocolos.includes(u.protocol) || u.username || u.password || (op.portas && !op.portas.includes(u.port))) throw Error(RECUSA);
  const nome = u.hostname.replace(/^\[|\]$/g, "");
  if (isIP(nome) && !enderecoPublico(nome)) throw Error(RECUSA);
  return u;
}

/** Devolve `{ status, tipo, tamanho, corpo }`; `corpo` é o fluxo da resposta. `opcoes` existe para o teste. */
export async function buscarDeFora(link, { tempoMax = 120 * 60_000, ...opcoes } = {}) {
  const op = { ...PADRAO, ...opcoes }, sinal = AbortSignal.timeout(tempoMax);
  let u = conferir(link, op);
  for (let salto = 0; salto <= 8; salto++) {
    const alvo = u;
    const r = await new Promise((ok, falha) => {
      const pedido = (alvo.protocol === "https:" ? https : http).get(alvo, {
        signal: sinal, headers: { "user-agent": "Mozilla/5.0 (HS.Estudio)", accept: "*/*" },
        lookup: (nome, o, feito) => {
          Promise.resolve(op.resolver(nome)).then((lista) => {
            // um só endereço de dentro já reprova o nome: ele não teria por que estar ali
            if (!lista.length || !lista.every((x) => enderecoPublico(x.address))) return feito(Error(RECUSA));
            const usar = op.ligarEm ? [{ address: op.ligarEm, family: 4 }] : lista;
            return o?.all ? feito(null, usar) : feito(null, usar[0].address, usar[0].family);
          }).catch(feito);
        },
      }, ok);
      pedido.setTimeout(60_000, () => pedido.destroy(Error("o endereço parou de responder")));
      pedido.on("error", falha);
    });
    if ([301, 302, 303, 307, 308].includes(r.statusCode) && r.headers.location) {
      r.resume();
      u = conferir(new URL(r.headers.location, alvo).href, op);
      continue;
    }
    return { status: r.statusCode, tipo: String(r.headers["content-type"] || ""), tamanho: Number(r.headers["content-length"] || 0), corpo: r };
  }
  throw Error("o link redireciona vezes demais");
}
