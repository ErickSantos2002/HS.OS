/** Link de fora não pode levar o motor a um endereço da própria máquina (#2801): nem direto, nem por
 *  redirecionamento, nem por um nome que resolve para dentro. O motor atende em 127.0.0.1 e não confia em ninguém. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, test } from "node:test";
import { buscarDeFora, enderecoPublico } from "../buscar.mjs";

test("só endereço público", () => {
  for (const ip of ["8.8.8.8", "189.12.90.159", "2606:4700::1111"]) assert.equal(enderecoPublico(ip), true, ip);
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.1", "192.168.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255",
    "::1", "::", "fe80::1", "fd00::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "64:ff9b::7f00:1", "2002:7f00:1::", "", "x"]) assert.equal(enderecoPublico(ip), false, ip);
});

const visto = [];
const s = createServer((req, res) => {
  visto.push(req.url);
  if (req.url === "/ir") return res.writeHead(302, { location: "/video" }).end();
  if (req.url === "/dentro") return res.writeHead(302, { location: `http://127.0.0.1:${s.address().port}/segredo` }).end();
  if (req.url === "/laco") return res.writeHead(302, { location: "/laco" }).end();
  res.writeHead(200, { "content-type": "video/mp4", "content-length": "3" }).end("abc");
});
await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
after(() => s.close());
// o servidor do teste mora em 127.0.0.1: a porta de teste troca só a resolução e o protocolo, nunca as regras
const nome = () => `http://fora.exemplo:${s.address().port}`;
const deTeste = { protocolos: ["http:"], portas: null, resolver: async (h) => [{ address: h === "fora.exemplo" ? "8.8.8.8" : "10.0.0.1", family: 4 }], ligarEm: "127.0.0.1" };
const corpo = async (r) => { let t = ""; for await (const p of r.corpo) t += p; return t; };

test("baixa, segue redirecionamento de fora e conta o tamanho", async () => {
  const r = await buscarDeFora(`${nome()}/ir`, deTeste);
  assert.deepEqual([r.status, r.tipo, r.tamanho], [200, "video/mp4", 3]);
  assert.equal(await corpo(r), "abc");
});

test("redirecionamento para dentro, nome que resolve para dentro e laço são recusados", async () => {
  visto.length = 0;
  await assert.rejects(buscarDeFora(`${nome()}/dentro`, deTeste), /endereço/);
  assert.deepEqual(visto, ["/dentro"]);
  await assert.rejects(buscarDeFora(`http://interno.exemplo:${s.address().port}/video`, deTeste), /endereço/);
  await assert.rejects(buscarDeFora(`${nome()}/laco`, deTeste), /redirecion/);
});

test("sem opção de teste: só https, porta 443 e sem usuário no endereço", async () => {
  for (const u of ["http://exemplo.com/v", "https://exemplo.com:8790/v", "https://a:b@exemplo.com/v", "https://127.0.0.1/v", "https://[::1]/v", "file:///etc/passwd", "nada"])
    await assert.rejects(buscarDeFora(u), /endereço|https/, u);
});
