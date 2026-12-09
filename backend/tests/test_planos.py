"""Plano de envio da Nina — o domínio (spec 2026-12-09-nina-plano-de-envio).

O Nicholson pede numa frase "manda DM e e-mail para a Ellen, a Leti e o André
e abre um canal com os três"; a Nina monta UM cartão e nada sai sem o clique
em Enviar tudo. Os colaboradores (recado, e-mail, canal) têm testes próprios
e entram aqui simulados: o que estes testes trancam é o que o PLANO decide —
nascer inteiro ou não nascer, sair só o que está marcado, um item que falha
não derrubar os outros, e a porta de canal não ser maior do que a dele.
"""
import asyncio
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException

from app import planos as pl
from app.recados import Pessoa

NICH = "u-nich"
AGORA = datetime(2026, 12, 9, 15, 0, tzinfo=timezone.utc)
ELLEN = Pessoa("u-ellen", "Ellen Domingos", "ellen@hs.com", "ellen-bot")
LETI = Pessoa("u-leti", "Leti", "leti@hs.com", "leticia-bot")
NICHP = Pessoa(NICH, "Nicholson Pimentel", "nich@hs.com", "")
ATIVOS = [ELLEN, LETI, NICHP]


class Banco:
    """Entende os SQL de `app/planos.py`."""

    def __init__(self):
        self.planos, self.itens, self.conversas, self.seq = {}, {}, [], 0

    def _id(self, p):
        self.seq += 1
        return f"{p}-{self.seq}"

    abortada = False

    def transaction(self):
        """Como o Postgres: erro dentro de um savepoint volta a ele e a sessão
        segue; erro FORA de savepoint deixa a sessão abortada."""
        banco = self

        class _T:
            async def __aenter__(s): return None

            async def __aexit__(s, tipo, *e):
                if tipo is not None:
                    banco.abortada = False
                return False
        return _T()

    def _vivo(self):
        if self.abortada:
            raise RuntimeError("InFailedSQLTransactionError: current transaction is aborted")

    async def fetchval(self, sql, *a):
        self._vivo()
        if sql == pl.SQL_PLANO:
            pid = self._id("plano")
            self.planos[pid] = {"id": pid, "agent_id": a[0], "remetente_id": a[1], "titulo": a[2],
                                "status": "pendente", "criado_em": a[3], "mensagem_id": None}
            return pid
        if sql == pl.SQL_ITEM:
            iid = self._id("item")
            self.itens[iid] = {"id": iid, "plano_id": a[0], "ordem": a[1], "tipo": a[2],
                               "dados": a[3], "ref_id": a[4], "marcado": True,
                               "status": "pendente", "erro": None}
            return iid
        if sql == pl.SQL_CONVERSA:
            cid = self._id("conv")
            self.conversas.append({"id": cid, "agent_id": a[0], "user_id": a[1], "content": a[2],
                                   "media": a[3]})
            return cid
        if sql == pl.SQL_ENVIAR:
            p = self.planos.get(a[0])
            if p and p["remetente_id"] == a[1] and p["status"] == "pendente" and p["criado_em"] > a[2]:
                p["status"] = "enviado"
                return p["id"]
            return None
        if sql == pl.SQL_CANCELAR:
            p = self.planos.get(a[0])
            if p and p["remetente_id"] == a[1] and p["status"] == "pendente":
                p["status"] = "cancelado"
                return p["id"]
            return None
        if sql == pl.SQL_NOME:
            return "Nicholson Pimentel"
        raise AssertionError(sql)

    async def fetch(self, sql, *a):
        if sql == pl.SQL_ITENS:
            return sorted([i for i in self.itens.values() if i["plano_id"] == a[0]],
                          key=lambda i: i["ordem"])
        raise AssertionError(sql)

    async def fetchrow(self, sql, *a):
        if sql == pl.SQL_VER:
            p = self.planos.get(a[0])
            return p if p and p["remetente_id"] == a[1] else None
        raise AssertionError(sql)

    async def execute(self, sql, *a):
        self._vivo()
        if sql == pl.SQL_LIGAR_CARTAO:
            self.planos[a[0]]["mensagem_id"] = a[1]
        elif sql == pl.SQL_ITEM_STATUS:
            self.itens[a[0]].update(status=a[1], erro=a[2])
        elif sql == pl.SQL_VENCER:
            p = self.planos.get(a[0])
            if p and p["status"] == "pendente" and p["criado_em"] <= a[1]:
                p["status"] = "vencido"
        else:
            raise AssertionError(sql)


@pytest.fixture
def amb(monkeypatch):
    b = Banco()
    f = {"recados": {}, "rascunhos": {}, "canais": [], "msgs": [], "descartados": [],
         "conta": ("tok", "nich@hs.com"), "falha_email": None, "desativados": set(),
         "meus_canais": {"Comercial": {"id": "c1", "name": "Comercial"}}, "existentes": set()}

    @asynccontextmanager
    async def sessao(**_):
        yield b
    monkeypatch.setattr(pl, "sessao", sessao)

    async def com_guardi(conn):
        return [ELLEN, LETI]

    async def ativos(conn):
        return ATIVOS

    async def token(conn, uid):
        if f["conta"] is None:
            raise pl.contas.ErroConta("sem conta")
        return f["conta"]

    async def rec_preparar(conn, agent_id, rem, dest, assunto, texto, pede, agora, cartao=True):
        assert cartao is False
        rid = f"rec-{len(f['recados']) + 1}"
        f["recados"][rid] = {"status": "pendente", "dest": [d.id for d in dest]}
        return rid

    async def rec_enviar(conn, rid, quem, pede, agora):
        r = f["recados"][rid]
        if r["status"] != "pendente":
            return None
        r["status"] = "enviado"
        nome = {p.id: p.nome for p in ATIVOS}
        fora = [d for d in r["dest"] if d in f["desativados"]]
        return {"enviados": [nome[d] for d in r["dest"] if d not in fora],
                "pulados": [nome[d] for d in fora]}

    async def rec_cancelar(conn, rid, quem):
        f["recados"][rid]["status"] = "cancelado"
        return True

    async def rasc_preparar(conn, dono, agent_id, access, conta, de, para, cc, assunto, corpo, *, cartao):
        assert cartao is False and dono == NICH
        pid = f"pend-{len(f['rascunhos']) + 1}"
        f["rascunhos"][pid] = {"para": para, "status": "pendente"}
        return pid, True, f"g-{pid}"

    async def rasc_enviar(conn, pid, uid, h):
        if f["falha_email"]:
            return f["falha_email"]
        f["rascunhos"][pid]["status"] = "enviado"
        return None

    async def rasc_descartar(conn, pid, uid):
        f["descartados"].append(pid)

    async def criar_canal(conn, criador, papel, nome, desc, tipo, membros, agentes, so, esc):
        fora = [m for m in membros if m in f["desativados"]]
        if fora:
            raise HTTPException(400, f"Conta desativada não entra em canal: {fora[0]}.")
        f["canais"].append({"nome": nome, "tipo": tipo, "criador": criador, "membros": membros,
                            "agentes": agentes})
        return {"id": f"canal-{len(f['canais'])}", "name": nome}

    async def publicar(conn, cid, agent_id, nome, texto):
        if f.get("publicar_quebra"):
            conn.abortada = True   # erro de Postgres: a sessão fica abortada
            raise RuntimeError("violates check constraint")
        f["msgs"].append({"canal": cid, "agent": agent_id, "nome": nome, "texto": texto})
        return None

    async def canal_do_remetente(conn, rem, pedido):
        # Como o real: casa por nome ou por id (o envio relê pelo id).
        c = f["meus_canais"].get(pedido) or next(
            (x for x in f["meus_canais"].values() if x["id"] == pedido), None)
        return (c, None) if c else (None, f"{pedido}: não achei canal")

    async def canal_existe(conn, nome):
        return nome in f["existentes"]

    monkeypatch.setattr(pl.recados, "pessoas_com_guardi", com_guardi)
    monkeypatch.setattr(pl.recados, "pessoas_ativas", ativos)
    monkeypatch.setattr(pl.recados, "preparar", rec_preparar)
    monkeypatch.setattr(pl.recados, "enviar", rec_enviar)
    monkeypatch.setattr(pl.recados, "cancelar", rec_cancelar)
    monkeypatch.setattr(pl.contas, "access_token", token)
    monkeypatch.setattr(pl.rascunho, "preparar_rascunho", rasc_preparar)
    monkeypatch.setattr(pl.rascunho, "enviar_pendente_por_id", rasc_enviar)
    monkeypatch.setattr(pl.rascunho, "descartar_pendente_por_id", rasc_descartar)
    monkeypatch.setattr(pl.channels, "criar_canal", criar_canal)
    monkeypatch.setattr(pl.channels, "publicar_como_agente", publicar)
    monkeypatch.setattr(pl.canais, "canal_do_remetente", canal_do_remetente)
    monkeypatch.setattr(pl.canais, "canal_existe", canal_existe)
    monkeypatch.setattr(pl, "_publicar_no_tempo_real", lambda *a: None)

    async def apagar(access, conta, de, gid):
        f.setdefault("apagados", []).append(gid)
    monkeypatch.setattr(pl.graph, "apagar", apagar)
    return b, f


RECADO = {"tipo": "recado", "destinatarios": ["Ellen", "Leti"], "assunto": "Rastreamento",
          "texto": "Pessoal, 29 oportunidades paradas.", "pede_resposta": True}
EMAIL = {"tipo": "email", "para": ["Ellen"], "assunto": "Rastreamento", "corpo": "Oi"}
CANAL = {"tipo": "canal_criar", "nome": "rastreamento-servicos", "membros": ["Ellen", "Leti"],
         "primeira_mensagem": "Canal para acompanharmos."}
ESCREVER = {"tipo": "canal_escrever", "canal": "Comercial", "texto": "Atenção ao funil."}


def _resolver(itens):
    return asyncio.run(pl.resolver(None, NICH, itens))


def _preparar(b, itens, titulo="Cobrança do rastreamento"):
    resolvidos, problemas = _resolver(itens)
    assert problemas == []
    return asyncio.run(pl.preparar(b, "nina", NICH, titulo, resolvidos, AGORA))


def _enviar(pid, marcados, quem=NICH, agora=AGORA):
    return asyncio.run(pl.enviar(pid, quem, marcados, agora))


def _ids(b, pid):
    return [i["id"] for i in sorted(b.itens.values(), key=lambda i: i["ordem"]) if i["plano_id"] == pid]


def test_validar_itens_forma_e_tetos():
    assert pl.validar_itens([]) != []
    assert pl.validar_itens([{"tipo": "fax"}]) != []
    assert pl.validar_itens([RECADO, EMAIL, CANAL, ESCREVER]) == []
    assert pl.validar_itens([dict(RECADO)] * (pl.MAX_ITENS + 1)) != []


def test_item_irresolvivel_nao_grava_nada(amb):
    """Plano pela metade: o Nicholson aprovaria o recado achando que o e-mail
    ia junto. Um item que não resolve = nada gravado, lista de problemas."""
    b, f = amb
    _, problemas = _resolver([RECADO, {**EMAIL, "para": ["Zé Ninguém"]}])
    assert problemas and "Zé Ninguém" in problemas[0]
    assert b.planos == {} and f["recados"] == {} and f["rascunhos"] == {}


def test_email_por_nome_resolve_endereco_do_cadastro(amb):
    """A Nina escreve "Ellen"; o endereço vem do cadastro, não do modelo."""
    [r], _ = _resolver([EMAIL])
    assert r["dados"]["para"] == [{"nome": "Ellen Domingos", "email": "ellen@hs.com",
                                   "fora_do_cadastro": False}]


def test_email_literal_fora_do_cadastro_e_marcado(amb):
    [r], _ = _resolver([{**EMAIL, "para": ["contato@cliente.com.br"]}])
    assert r["dados"]["para"] == [{"nome": None, "email": "contato@cliente.com.br",
                                   "fora_do_cadastro": True}]


def test_email_sem_conta_conectada_recusa_o_plano(amb):
    """Review Focus 1: sem o "Conectar e-mail" do Nicholson, o plano não nasce
    e a Nina sabe por quê — em vez de um item que falharia no clique."""
    _, f = amb
    f["conta"] = None
    _, problemas = _resolver([RECADO, EMAIL])
    assert any("ainda não conectou o e-mail" in p for p in problemas)


def test_canal_com_nome_que_ja_existe_recusa(amb):
    """Review Focus 3."""
    _, f = amb
    f["existentes"].add("rastreamento-servicos")
    _, problemas = _resolver([CANAL])
    assert problemas == ["já existe um canal rastreamento-servicos"]


def test_preparar_poe_um_cartao_so_e_nao_envia(amb):
    b, f = amb
    pid = _preparar(b, [RECADO, EMAIL, CANAL, ESCREVER])
    [cartao] = b.conversas
    assert cartao["user_id"] == NICH and cartao["agent_id"] == "nina"
    assert '"plano_envio"' in cartao["media"] and pid in cartao["media"]
    assert b.planos[pid]["mensagem_id"] == cartao["id"]
    assert [i["tipo"] for i in b.itens.values()] == ["recado", "email", "canal_criar", "canal_escrever"]
    assert f["canais"] == [] and f["msgs"] == []
    assert all(r["status"] == "pendente" for r in f["recados"].values())


def test_segundo_clique_409(amb):
    b, _ = amb
    pid = _preparar(b, [RECADO])
    assert _enviar(pid, _ids(b, pid)) is not None
    assert _enviar(pid, _ids(b, pid)) is None


def test_so_o_remetente_envia(amb):
    b, _ = amb
    pid = _preparar(b, [RECADO])
    assert _enviar(pid, _ids(b, pid), quem="u-erick") is None


def test_vencido_depois_de_24h(amb):
    b, _ = amb
    pid = _preparar(b, [RECADO])
    assert _enviar(pid, _ids(b, pid), agora=AGORA + timedelta(hours=25)) is None


def test_desmarcado_nao_sai(amb):
    """O que ele desmarcou no cartão não pode sair: recado cancelado,
    rascunho descartado, item `pulado`."""
    b, f = amb
    pid = _preparar(b, [RECADO, EMAIL])
    rec_item, email_item = _ids(b, pid)
    out = _enviar(pid, [email_item])
    assert {i["id"]: i["status"] for i in out["itens"]} == {rec_item: "pulado", email_item: "enviado"}
    assert f["recados"]["rec-1"]["status"] == "cancelado"
    assert f["rascunhos"]["pend-1"]["status"] == "enviado"


def test_falha_de_um_item_nao_desfaz_os_outros(amb):
    """E-mail com rascunho mudado no Outlook falha com o motivo; o recado e o
    canal, que não dependem dele, saem."""
    b, f = amb
    f["falha_email"] = "O rascunho mudou no Outlook depois do cartão; não enviei."
    pid = _preparar(b, [RECADO, EMAIL, CANAL])
    out = _enviar(pid, _ids(b, pid))
    st = [(i["status"], i["erro"]) for i in out["itens"]]
    assert st[0][0] == "enviado" and st[2][0] == "enviado"
    assert st[1] == ("erro", f["falha_email"])


def test_pessoa_desativada_entre_preparar_e_enviar(amb):
    """Review Focus 2: a Leti foi desativada depois do cartão. O canal não
    nasce (o erro diz quem), o recado chega a quem ainda pode e diz quem ficou."""
    b, f = amb
    pid = _preparar(b, [RECADO, CANAL])
    f["desativados"].add("u-leti")
    out = _enviar(pid, _ids(b, pid))
    rec, canal = out["itens"]
    assert rec["status"] == "enviado" and "Leti" in (rec["erro"] or "")
    assert canal["status"] == "erro" and "desativada" in canal["erro"]
    assert f["canais"] == []


def test_dois_planos_independentes(amb):
    """Review Focus 4: a Nina chamou duas vezes no mesmo turno. Cancelar um não
    mexe no outro, e cada um só envia os seus itens."""
    b, f = amb
    p1 = _preparar(b, [RECADO], titulo="Um")
    p2 = _preparar(b, [ESCREVER], titulo="Dois")
    assert asyncio.run(pl.cancelar(b, p1, NICH))
    out = _enviar(p2, _ids(b, p2))
    assert [i["status"] for i in out["itens"]] == ["enviado"]
    assert f["recados"]["rec-1"]["status"] == "cancelado"
    assert b.planos[p1]["status"] == "cancelado"


def test_cancelar_descarta_rascunho_e_cancela_recado(amb):
    b, f = amb
    pid = _preparar(b, [RECADO, EMAIL])
    assert asyncio.run(pl.cancelar(b, pid, NICH))
    assert f["recados"]["rec-1"]["status"] == "cancelado" and f["descartados"] == ["pend-1"]
    assert not asyncio.run(pl.cancelar(b, pid, NICH))


def test_mensagem_no_canal_assina_a_pedido(amb):
    b, f = amb
    pid = _preparar(b, [ESCREVER])
    _enviar(pid, _ids(b, pid))
    [m] = f["msgs"]
    assert m["agent"] == "nina" and m["canal"] == "c1"
    assert m["texto"] == "Atenção ao funil.\n\n— a pedido do Nicholson"


def test_canal_criado_e_privado_sem_agentes_com_o_remetente_primeiro(amb):
    """O canal é do Nicholson (ele cria, ele entra), privado, sem agente —
    os especialistas são dele e os colaboradores não têm acesso a eles."""
    b, f = amb
    pid = _preparar(b, [CANAL])
    _enviar(pid, _ids(b, pid))
    [c] = f["canais"]
    assert c["tipo"] == "private" and c["criador"] == NICH and c["agentes"] == []
    assert c["membros"] == ["u-ellen", "u-leti"]
    assert f["msgs"][0]["texto"].startswith("Canal para acompanharmos.")


def test_erro_de_banco_num_item_nao_trava_o_plano(amb):
    """Erro de Postgres no meio de um item deixava a sessão abortada: o status
    do item não gravava, o `enviar` estourava 500 e os itens seguintes nunca
    rodavam — com o plano já `enviado` (409 a novo clique) e os rascunhos na
    pasta do CEO (revisão final, 09/12). Cada item roda num savepoint."""
    b, f = amb
    f["publicar_quebra"] = True
    pid = _preparar(b, [ESCREVER, RECADO])
    out = _enviar(pid, _ids(b, pid))
    assert [i["status"] for i in out["itens"]] == ["erro", "enviado"]
    assert [i["status"] for i in sorted(b.itens.values(), key=lambda i: i["ordem"])] == ["erro", "enviado"]


def test_canal_criado_por_outro_entre_cartao_e_clique_nao_duplica(amb):
    """Não há UNIQUE em `channels.name`: um admin criando "x" pela tela, ou
    outro plano, entre o cartão e o clique, daria dois "x" (revisão, 09/12)."""
    b, f = amb
    pid = _preparar(b, [CANAL])
    f["existentes"].add("rastreamento-servicos")
    [item] = _enviar(pid, _ids(b, pid))["itens"]
    assert item["status"] == "erro" and "já existe" in item["erro"].lower()
    assert f["canais"] == []


def test_mesmo_canal_duas_vezes_no_plano_recusa(amb):
    _, problemas = _resolver([CANAL, dict(CANAL)])
    assert "o plano cria o canal rastreamento-servicos duas vezes" in problemas


def test_limites_do_recado_e_do_email_valem_no_plano(amb):
    """"Mesmas regras do `preparar_recado`" (spec): 10 destinatários no recado;
    no e-mail o teto do `validar_enderecos` (soma de para + cc) e sem repetir
    — "Ellen" e o e-mail dela são a mesma pessoa (revisão, 09/12)."""
    from app.email import regras
    muitos = [f"p{i}" for i in range(11)]
    assert pl.validar_itens([{**RECADO, "destinatarios": muitos}]) != []
    assert pl.validar_itens([{**CANAL, "membros": [f"p{i}" for i in range(pl.MAX_MEMBROS + 1)]}]) != []
    [r], probs = _resolver([{**EMAIL, "para": ["Ellen", "ellen@hs.com"], "cc": ["Ellen"]}])
    assert probs == [] and r["dados"]["para"] == [{"nome": "Ellen Domingos", "email": "ellen@hs.com",
                                                    "fora_do_cadastro": False}]
    assert r["dados"]["cc"] == []
    fora = [f"x{i}@cliente.com" for i in range(regras.MAX_DESTINATARIOS + 1)]
    _, probs = _resolver([{**EMAIL, "para": fora}])
    assert any("no máximo" in p for p in probs)


def test_falha_ao_gravar_o_plano_apaga_os_rascunhos_pelo_graph(amb):
    """Se a gravação do plano falha depois dos rascunhos criados, a sessão
    está abortada: descartar pelo banco também falharia e o rascunho ficaria
    na pasta do CEO. Apaga direto pelo Graph, com o id guardado em memória."""
    b, f = amb
    resolvidos, _ = _resolver([EMAIL, {**EMAIL, "assunto": "Outro"}])

    async def quebra(sql, *a):
        b.abortada = True
        raise RuntimeError("deadlock detected")
    b.fetchval = quebra
    with pytest.raises(RuntimeError):
        asyncio.run(pl.preparar(b, "nina", NICH, "T", resolvidos, AGORA))
    assert f["apagados"] == ["g-pend-1", "g-pend-2"]
