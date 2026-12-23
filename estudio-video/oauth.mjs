// Login dos conectores no dn.estudio (02/10/2026, pedido do Rodrigo: "outra pessoa
// da empresa que quiser conectar vai depender de mim"). Com isto, qualquer
// Claude (claude.ai, app, Claude Code) se conecta só com o endereço
// https://estudio.dnia.ai/mcp: abre a tela do dn.os, a pessoa entra com a conta
// dela e aprova. Nada de token para copiar.
//
// É o OAuth que a especificação do MCP pede (2025-06-18):
//   - recurso protegido (RFC 9728): /.well-known/oauth-protected-resource
//   - servidor de autorização (RFC 8414): /.well-known/oauth-authorization-server
//   - registro dinâmico do cliente (RFC 7591): POST /register
//   - código de autorização com PKCE S256 obrigatório: GET /authorize → POST /token
//   - refresh token com rotação
//
// Quem diz quem é a pessoa é o dn.os: /authorize manda para a tela
// <dn.os>/estudio/conectar?pedido=…, e a aprovação volta pela função
// estudio-projetos (que confere a sessão e o papel super_admin no próprio
// Supabase e fala com este serviço pela chave do dn.estudio). O login da pessoa
// nunca passa por aqui.
//
// Guardado em <dados>/oauth.json: clientes registrados e tokens (só o hash).
// Códigos e pedidos de aprovação ficam só na memória (10 min).
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const UMA_HORA = 3600_000;
const TRINTA_DIAS = 30 * 86400_000;
const DEZ_MIN = 10 * 60_000;

const aleatorio = (n = 32) => randomBytes(n).toString("base64url");
const hash = (t) => createHash("sha256").update(String(t)).digest("base64url");

/** Endereço de volta aceito: https em qualquer lugar, ou http só no próprio computador (Claude Code). */
export function redirecionamentoValido(u) {
  try {
    const x = new URL(u);
    if (x.hash) return false;
    if (x.protocol === "https:") return true;
    return x.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(x.hostname);
  } catch { return false; }
}

/** Autor que aparece no histórico do vídeo: "claude (rodrigo)" — o app e a pessoa. */
export function autorDoConector(nomeDoCliente, nomeDaPessoa) {
  // primeiro nome, como o editor assina ("rodrigo")
  const pessoa = String(nomeDaPessoa || "pessoa").trim().split(/[\s@]+/)[0].toLowerCase().replace(/[^\p{L}\p{N}-]/gu, "").slice(0, 30) || "pessoa";
  const app = /claude/i.test(nomeDoCliente || "") ? "claude" : "conector";
  return `${app} (${pessoa})`;
}

export function criarOAuth({ dados, publico, dnos, agora = () => Date.now() }) {
  const arquivo = join(dados, "oauth.json");
  const estado = existsSync(arquivo) ? JSON.parse(readFileSync(arquivo, "utf8")) : { clientes: {}, tokens: {} };
  const pedidos = new Map(); // id → pedido de aprovação
  const codigos = new Map(); // hash(código) → código emitido
  const gravar = () => {
    // tokens vencidos saem a cada gravação
    for (const [k, t] of Object.entries(estado.tokens)) if (t.exp < agora()) delete estado.tokens[k];
    writeFileSync(`${arquivo}.tmp`, JSON.stringify(estado));
    renameSync(`${arquivo}.tmp`, arquivo);
  };
  const limparMemoria = () => {
    for (const [k, p] of pedidos) if (p.exp < agora()) pedidos.delete(k);
    for (const [k, c] of codigos) if (c.exp < agora()) codigos.delete(k);
  };
  const recurso = `${publico}/mcp`;
  const voltar = (redirect, params) => { const u = new URL(redirect); for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) u.searchParams.set(k, v); return u.toString(); };

  // desde: quando a pessoa conectou (passa adiante a cada renovação); renovado: último uso aproximado (o app
  // renova o acesso de hora em hora enquanto está sendo usado) — os dois alimentam "Suas conexões" (21/10)
  function emitirTokens(cliente, usuario, desde = new Date(agora()).toISOString()) {
    const acesso = aleatorio(), refresh = aleatorio();
    const autor = autorDoConector(estado.clientes[cliente]?.nome, usuario.nome);
    const renovado = new Date(agora()).toISOString();
    estado.tokens[hash(acesso)] = { tipo: "acesso", cliente, usuario, autor, desde, renovado, exp: agora() + UMA_HORA };
    estado.tokens[hash(refresh)] = { tipo: "refresh", cliente, usuario, autor, desde, renovado, exp: agora() + TRINTA_DIAS };
    gravar();
    return { access_token: acesso, token_type: "Bearer", expires_in: UMA_HORA / 1000, refresh_token: refresh, scope: "estudio" };
  }

  return {
    recurso,
    cabecalho401: `Bearer resource_metadata="${publico}/.well-known/oauth-protected-resource"`,

    metadadosDoRecurso: () => ({ resource: recurso, authorization_servers: [publico], bearer_methods_supported: ["header"], scopes_supported: ["estudio"], resource_name: "dn.estudio" }),
    metadadosDoServidor: () => ({
      issuer: publico,
      authorization_endpoint: `${publico}/authorize`,
      token_endpoint: `${publico}/token`,
      registration_endpoint: `${publico}/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: ["estudio"],
    }),

    /** RFC 7591: cliente público (sem segredo); só guarda nome e endereços de volta. */
    registrar(corpo) {
      const uris = Array.isArray(corpo?.redirect_uris) ? corpo.redirect_uris.map(String) : [];
      if (!uris.length || uris.length > 10 || !uris.every(redirecionamentoValido)) return { erro: "invalid_redirect_uri", descricao: "redirect_uris precisa de endereços https (ou http://localhost)" };
      const id = `estudio-${aleatorio(12)}`;
      const nome = String(corpo.client_name || "Conector").slice(0, 80);
      estado.clientes[id] = { nome, uris, criado: new Date(agora()).toISOString() };
      gravar();
      return { client_id: id, client_name: nome, redirect_uris: uris, grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none", client_id_issued_at: Math.floor(agora() / 1000) };
    },

    /** GET /authorize: confere o pedido e manda a pessoa para a tela de aprovação do dn.os. */
    autorizar(q) {
      limparMemoria();
      const cli = estado.clientes[q.client_id];
      if (!cli) return { erro: "cliente desconhecido (registre de novo)" };
      if (!cli.uris.includes(q.redirect_uri)) return { erro: "redirect_uri não registrado para este cliente" };
      // daqui em diante o erro volta para o app, como manda o OAuth
      if (q.response_type !== "code") return { redirecionar: voltar(q.redirect_uri, { error: "unsupported_response_type", state: q.state }) };
      if (!q.code_challenge || q.code_challenge_method !== "S256") return { redirecionar: voltar(q.redirect_uri, { error: "invalid_request", error_description: "PKCE S256 obrigatório", state: q.state }) };
      if (q.resource && q.resource.replace(/\/$/, "") !== recurso) return { redirecionar: voltar(q.redirect_uri, { error: "invalid_target", state: q.state }) };
      const id = aleatorio(18);
      pedidos.set(id, { cliente: q.client_id, redirect: q.redirect_uri, desafio: q.code_challenge, state: q.state, exp: agora() + DEZ_MIN });
      return { redirecionar: `${dnos}/estudio/conectar?pedido=${encodeURIComponent(id)}` };
    },

    /** Para a tela do dn.os mostrar quem está pedindo. */
    pedido(id) {
      limparMemoria();
      const p = pedidos.get(id);
      if (!p) return { erro: "Esse pedido de conexão venceu ou já foi usado. Volte ao app e conecte de novo." };
      const host = (() => { try { return new URL(p.redirect).host; } catch { return ""; } })();
      return { cliente: estado.clientes[p.cliente]?.nome ?? "Conector", destino: host };
    },

    /** A pessoa aprovou no dn.os (a função estudio-projetos já conferiu quem é). */
    aprovar(id, usuario) {
      limparMemoria();
      const p = pedidos.get(id);
      if (!p) return { erro: "Esse pedido de conexão venceu ou já foi usado. Volte ao app e conecte de novo." };
      if (!usuario?.id) return { erro: "sem pessoa" };
      pedidos.delete(id);
      const codigo = aleatorio();
      codigos.set(hash(codigo), { cliente: p.cliente, redirect: p.redirect, desafio: p.desafio, usuario: { id: String(usuario.id), nome: String(usuario.nome || "pessoa") }, exp: agora() + DEZ_MIN });
      return { redirecionar: voltar(p.redirect, { code: codigo, state: p.state }) };
    },

    recusar(id) {
      const p = pedidos.get(id);
      if (!p) return { erro: "Esse pedido de conexão venceu ou já foi usado." };
      pedidos.delete(id);
      return { redirecionar: voltar(p.redirect, { error: "access_denied", state: p.state }) };
    },

    /** POST /token: troca o código (com o verificador do PKCE) ou o refresh por tokens novos. */
    token(f) {
      limparMemoria();
      if (f.grant_type === "authorization_code") {
        const c = codigos.get(hash(f.code));
        if (!c) return { status: 400, corpo: { error: "invalid_grant", error_description: "código inválido ou vencido" } };
        codigos.delete(hash(f.code)); // uso único
        if (c.cliente !== f.client_id || c.redirect !== f.redirect_uri) return { status: 400, corpo: { error: "invalid_grant" } };
        if (!f.code_verifier || hash(f.code_verifier) !== c.desafio) return { status: 400, corpo: { error: "invalid_grant", error_description: "PKCE não confere" } };
        return { status: 200, corpo: emitirTokens(c.cliente, c.usuario) };
      }
      if (f.grant_type === "refresh_token") {
        const t = estado.tokens[hash(f.refresh_token)];
        if (!t || t.tipo !== "refresh" || t.exp < agora() || (f.client_id && f.client_id !== t.cliente)) return { status: 400, corpo: { error: "invalid_grant" } };
        delete estado.tokens[hash(f.refresh_token)]; // rotação: o refresh velho morre
        // token de antes de 21/10 não tem "desde": a melhor aproximação é a última renovação
        return { status: 200, corpo: emitirTokens(t.cliente, t.usuario, t.desde ?? new Date(t.exp - TRINTA_DIAS).toISOString()) };
      }
      return { status: 400, corpo: { error: "unsupported_grant_type" } };
    },

    /** Token de acesso válido → quem é e como assina no histórico; senão null. */
    validar(acesso) {
      const t = estado.tokens[hash(acesso)];
      return t && t.tipo === "acesso" && t.exp > agora() ? { usuario: t.usuario, autor: t.autor, cliente: t.cliente } : null;
    },

    /** Os apps que a pessoa conectou (um por cliente com refresh válido): nome, desde quando e último uso. */
    conexoesDe(usuarioId) {
      const por = new Map();
      for (const t of Object.values(estado.tokens)) {
        if (t.usuario?.id !== usuarioId || t.exp < agora()) continue;
        const atual = por.get(t.cliente) ?? { cliente: t.cliente, nome: estado.clientes[t.cliente]?.nome ?? "Conector", desde: null, ultimo_uso: null, ativa: false };
        const desde = t.desde ?? (t.tipo === "refresh" ? new Date(t.exp - TRINTA_DIAS).toISOString() : null);
        if (desde && (!atual.desde || desde < atual.desde)) atual.desde = desde;
        const uso = t.renovado ?? (t.tipo === "acesso" ? new Date(t.exp - UMA_HORA).toISOString() : new Date(t.exp - TRINTA_DIAS).toISOString());
        if (!atual.ultimo_uso || uso > atual.ultimo_uso) atual.ultimo_uso = uso;
        if (t.tipo === "refresh") atual.ativa = true;
        por.set(t.cliente, atual);
      }
      return [...por.values()].filter((c) => c.ativa).map(({ ativa: _a, ...c }) => c).sort((a, b) => String(b.ultimo_uso).localeCompare(String(a.ultimo_uso)));
    },

    /** Desconecta um app de uma pessoa: o acesso e a renovação dele param na hora; os outros apps continuam. */
    revogarCliente(usuarioId, cliente) {
      let n = 0;
      for (const [k, t] of Object.entries(estado.tokens)) if (t.usuario?.id === usuarioId && t.cliente === cliente) { delete estado.tokens[k]; n++; }
      gravar();
      return n;
    },

    /** Corta todos os acessos de uma pessoa (ex.: saiu da empresa). */
    revogarDe(usuarioId) {
      let n = 0;
      for (const [k, t] of Object.entries(estado.tokens)) if (t.usuario?.id === usuarioId) { delete estado.tokens[k]; n++; }
      gravar();
      return n;
    },
  };
}
