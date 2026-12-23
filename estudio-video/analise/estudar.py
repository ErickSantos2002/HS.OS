"""Estudar um vídeo de referência (15/10, ideia do Claude Creator Studio reescrita do nosso jeito).

A pessoa mostra um vídeo que gosta; isto mede o que dá para medir sem olhar: onde estão os cortes e o ritmo,
onde o som salta (efeito sonoro, batida, música entrando), quanto a pessoa aparece e de que distância. O que só
se vê olhando (tipo de letra, cores, onde fica a legenda, quantas palavras por vez, elementos por cima) a Cora vê
nas folhas de quadros que o serviço monta nos tempos de `quadros` (um em cada plano).

    python3 estudar.py --midia <vídeo>   -> JSON

Nada aqui copia o vídeo: só medidas. O que se replica é o jeito (ritmo, visual), nunca o conteúdo."""
import argparse, json, re, subprocess, sys, os
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rostos import medidas, medir as medir_rostos

LIMIAR_DE_CORTE = 0.3     # mudança de cena do ffmpeg (0–1)
JANELA = 0.25             # som medido a cada 1/4 s
SALTO_DB = 8.0            # salto de som: 8 dB acima do que vinha no último segundo


def duracao_de(midia):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type", "-of", "json", midia],
                         capture_output=True, text=True).stdout
    d = json.loads(out or "{}")
    return float(d.get("format", {}).get("duration") or 0), any(s.get("codec_type") == "audio" for s in d.get("streams", []))


def cortes_de(midia):
    """Segundos em que a imagem muda de uma vez (corte seco ou troca de plano)."""
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", midia, "-an", "-vf",
                        f"scale=160:-2,select='gt(scene,{LIMIAR_DE_CORTE})',showinfo", "-f", "null", "-"],
                       capture_output=True, text=True)
    ts = [float(x) for x in re.findall(r"pts_time:([\d.]+)", r.stderr)]
    out = []
    for t in ts:  # dois "cortes" a menos de 0,2 s são o mesmo (transição de poucos quadros)
        if not out or t - out[-1] >= 0.2: out.append(round(t, 2))
    return out


def som_de(midia):
    """Volume em dB a cada JANELA e os saltos (quando o som sobe de repente)."""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", midia, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"],
                         capture_output=True).stdout
    s = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768
    n = int(8000 * JANELA)
    if len(s) < n: return [], [], None
    blocos = s[: len(s) // n * n].reshape(-1, n)
    db = 20 * np.log10(np.sqrt((blocos ** 2).mean(axis=1)) + 1e-6)
    saltos, por_segundo = [], int(1 / JANELA)
    for i in range(por_segundo, len(db)):
        antes = np.median(db[i - por_segundo:i])
        if db[i] > -35 and db[i] - antes >= SALTO_DB and (not saltos or i * JANELA - saltos[-1] >= 0.5):
            saltos.append(round(i * JANELA, 2))
    falando = db > max(-40.0, float(np.percentile(db, 30)) + 6)
    return [round(float(x), 1) for x in db], saltos, round(float(falando.mean()), 2)


def enquadramento(h):
    return "fechado (rosto grande)" if h >= 0.3 else "médio (cabeça e ombros)" if h >= 0.16 else "aberto (corpo e ambiente)"


def estudar(midia):
    duracao, tem_som = duracao_de(midia)
    largura, altura = medidas(midia)
    cortes = cortes_de(midia)
    limites = [0.0] + cortes + [duracao]
    planos = [round(b - a, 2) for a, b in zip(limites, limites[1:]) if b - a > 0.05]
    rostos = medir_rostos(midia)
    _, saltos, fala = som_de(midia) if tem_som else ([], [], None)
    # quadros para olhar: um no começo de cada plano (logo depois do corte), completando até 12 espalhados
    quadros = sorted({round(min(duracao - 0.05, a + min(0.4, (b - a) / 2)), 2) for a, b in zip(limites, limites[1:]) if b - a > 0.05})
    if len(quadros) > 24:
        passo = len(quadros) / 24
        quadros = [quadros[int(i * passo)] for i in range(24)]
    extra = 12 - len(quadros)
    if extra > 0:
        quadros = sorted(set(quadros) | {round(duracao * (i + 0.5) / extra, 2) for i in range(extra)})
    hs = [r[4] for r in rostos]
    out = {
        "duracao": round(duracao, 2), "formato": f"{largura}x{altura}",
        "ritmo": {
            "planos": len(planos), "cortes_por_minuto": round(len(cortes) / max(duracao, 1) * 60, 1),
            "plano_medio": round(float(np.median(planos)), 2) if planos else None,
            "plano_mais_curto": min(planos) if planos else None, "plano_mais_longo": max(planos) if planos else None,
            "cortes": cortes[:120],
        },
        "pessoa": {
            "aparece": round(len(rostos) * 0.5 / max(duracao, 0.5), 2),
            **({"enquadramento": enquadramento(float(np.median(hs))), "altura_do_rosto": round(float(np.median(hs)), 2),
                "centro_do_rosto": {"x": round(float(np.median([r[1] + r[3] / 2 for r in rostos])), 2), "y": round(float(np.median([r[2] + r[4] / 2 for r in rostos])), 2)}}
               if rostos else {"enquadramento": "sem rosto (tela, produto ou ambiente)"}),
        },
        "som": {"tem": tem_som, **({"fala_ou_som_ativo": fala, "saltos": saltos[:80], "saltos_por_minuto": round(len(saltos) / max(duracao, 1) * 60, 1)} if tem_som else {})},
        "quadros": quadros,
    }
    return out


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("--midia", required=True)
    print(json.dumps(estudar(a.parse_args().midia), ensure_ascii=False))
