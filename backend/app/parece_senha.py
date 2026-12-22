"""Reconhece texto que parece senha, código de acesso ou cartão (#2828, PK-38).

É aviso, não cofre: prefere deixar passar um caso estranho a recusar anotação
comum. Puro, testado em `tests/test_bau.py`.
"""
import re

RECUSA = ("Isso parece uma senha ou código de acesso, e eu não guardo: a minha memória é texto comum. "
          "Lugar de senha é o FortiPAM. Diga isso ao seu dono sem repetir a senha.")

_PALAVRA = (r"(?:senhas?|password|passwd|pwd|pin|cvv|c[oó]digo de (?:acesso|seguran[cç]a)|"
            r"token|api[ _-]?key|chave (?:de api|secreta|privada|de acesso)|secret)")
# "a senha do wifi é X", "senha: X", "password = X".
_COM_SINAL = re.compile(rf"\b{_PALAVRA}\b[^.;\n]{{0,40}}?(?:[:=]|\s(?:é|eh|e)\s)\s*(\S+)(.*)", re.I)
# "login ana senha ana123".
_COLADA = re.compile(rf"\b{_PALAVRA}\s+(\S+)", re.I)
_FORMATO = re.compile(r"\b(?:sk-[\w-]{16,}|gh[pousr]_\w{20,}|AKIA[0-9A-Z]{12,}|xox[abprs]-[\w-]{10,}|"
                      r"eyJ[\w-]{10,}\.[\w-]{5,}\.[\w-]+)|-----BEGIN [A-Z ]*PRIVATE KEY")
_CARTAO = re.compile(r"(?<![\d.,/-])[3-6]\d{3}[ -]\d{4}[ -]\d{4}[ -]\d{1,4}(?![\d.,/-])")
_COMUNS = {"pessoal", "secreta", "individual", "obrigatória", "obrigatoria", "única", "unica", "a", "o", "do", "da",
           "de", "para", "por", "que", "sua", "minha", "não", "nao", "errada", "fraca", "forte", "igual", "essa"}


def _luhn(numero: str) -> bool:
    d = [int(c) for c in numero if c.isdigit()][::-1]
    return sum(d[0::2]) + sum(sum(divmod(2 * x, 10)) for x in d[1::2]) and \
        (sum(d[0::2]) + sum(sum(divmod(2 * x, 10)) for x in d[1::2])) % 10 == 0


def _tem_cara(valor: str) -> bool:
    v = valor.strip("\"'“”.,;!?)(")
    return len(v) >= 4 and bool(re.search(r"\d", v)) and not re.fullmatch(r"[\d/]+", v)


def parece_senha(texto: str) -> bool:
    t = texto or ""
    if _FORMATO.search(t):
        return True
    if any(_luhn(m.group()) for m in _CARTAO.finditer(t)):
        return True
    if m := _COM_SINAL.search(t):
        valor, resto = m[1].strip("\"'“”.,;!?)("), m[2].strip(" .!")
        so_numero = re.fullmatch(r"\d{4,}", valor)
        if _tem_cara(valor) or so_numero:
            return True
        # Palavra única encerrando a frase: "a senha é girassol".
        if not resto and len(valor) >= 4 and valor.casefold() not in _COMUNS:
            return True
    return any(_tem_cara(m[1]) for m in _COLADA.finditer(t))
