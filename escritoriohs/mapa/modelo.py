"""Planta do mapa: cômodos em blocos de 32 px, com paredes por fora e porta."""
import json
from dataclasses import dataclass

TEM_DONO = ("sala", "diretoria")

@dataclass(frozen=True)
class Comodo:
    nome: str
    tipo: str
    x: int
    y: int
    w: int
    h: int
    porta: str | None = None
    placa: str | None = None
    # E-mail do dono (sala e diretoria). Vira o `ownerId` da área pessoal, em
    # minúsculas: é o `userUuid` que a Admin API do HS.OS devolve.
    # ⚠️ Dono e pessoa NÃO vêm do planta.json (o repositório é público): vêm de
    # ~/escritoriohs-donos.json, mesclado em `carregar` — ver README.
    dono: str | None = None
    # Nome na segunda faixa da placa, embaixo do setor.
    pessoa: str | None = None
    # Deslocamento da placa na parede, em blocos (a da Diretoria ficava atrás
    # da estante grande).
    placa_dx: int = 0
    # Segunda porta: [lado, deslocamento em blocos a partir do canto de cima
    # (lado W/E) ou da esquerda (N/S)]. A porta principal fica no meio da
    # parede, e às vezes o meio dá para a parede do vizinho — a da Reunião 01
    # (30/11/2026) abre para o corredor abaixo do Financeiro 02.
    porta_extra: tuple | None = None
    # Reunião: lugares à mesa (metade de cada lado; cada mesa tem 2 lugares
    # por lado). Sem o campo, a mesa de 8 de sempre.
    lugares: int | None = None
    # Sala sem dono DE PROPÓSITO (pessoa saiu da empresa): `"dono": null` no
    # ~/escritoriohs-donos.json. Diferente de não dizer nada, em que vale o
    # dono do ar — aqui o mesclar.py apaga o do ar também.
    vaga: bool = False

    def __post_init__(self):
        if self.dono is None:
            return
        if self.tipo not in TEM_DONO:
            raise ValueError(f"{self.nome}: `dono` só vale em sala ou diretoria "
                             f"(este é {self.tipo}) — só elas têm área pessoal")
        if "@" not in self.dono.strip():
            raise ValueError(f"{self.nome}: `dono` tem que ser o e-mail da pessoa "
                             f"(veio {self.dono!r})")

    def interior(self):
        return (self.x + 1, self.y + 1, self.x + self.w - 2, self.y + self.h - 2)

    def contem(self, x, y):
        """Paredes inclusive."""
        return self.x <= x < self.x + self.w and self.y <= y < self.y + self.h

    def portas(self):
        """[(lado, [duas células])] — a principal (no meio) e a extra, se houver."""
        out = []
        if self.porta:
            meio = self.w // 2 - 1 if self.porta in ("N", "S") else self.h // 2
            out.append((self.porta, self._celulas(self.porta, meio)))
        if self.porta_extra:
            lado, d = self.porta_extra
            out.append((lado, self._celulas(lado, d)))
        return out

    def _celulas(self, lado, d):
        if lado in ("N", "S"):
            y = self.y if lado == "N" else self.y + self.h - 1
            return [(self.x + d, y), (self.x + d + 1, y)]
        x = self.x if lado == "W" else self.x + self.w - 1
        return [(x, self.y + d), (x, self.y + d + 1)]

    def celulas_porta(self):
        return [cel for _, cels in self.portas() for cel in cels]

@dataclass(frozen=True)
class Planta:
    largura: int
    altura: int
    comodos: tuple
    decoracao: tuple = ()
    # Cômodos que existiram e saíram: [{"nome", "tipo"}]. Os objetos que o
    # gerador pôs neles são apagados do ar no envio (mesclar.py) — sem isto a
    # mobília da sala ficaria largada no corredor.
    removidos: tuple = ()

def carregar(caminho, donos=None):
    """`donos`: {nome do cômodo: {"dono": e-mail, "pessoa": nome na placa}},
    lido de fora do repositório. Cômodo que não existe na planta para com erro —
    um nome digitado errado deixaria a sala sem dono sem ninguém perceber."""
    d = json.load(open(caminho, encoding="utf-8"))
    comodos = [dict(c) for c in d["comodos"]]
    por_nome = {c["nome"]: c for c in comodos}
    for nome, extra in (donos or {}).items():
        if nome not in por_nome:
            raise ValueError(f"donos: não há cômodo chamado {nome!r} na planta")
        desconhecido = set(extra) - {"dono", "pessoa"}
        if desconhecido:
            raise ValueError(f"donos: {nome}: campo desconhecido {sorted(desconhecido)}")
        por_nome[nome].update(extra)
        if "dono" in extra and extra["dono"] is None:
            por_nome[nome]["vaga"] = True
    for c in comodos:
        if c.get("porta_extra") is not None:
            c["porta_extra"] = tuple(c["porta_extra"])
    return Planta(d["largura"], d["altura"], tuple(Comodo(**c) for c in comodos),
                  tuple(d.get("decoracao", [])), tuple(d.get("removidos", [])))
