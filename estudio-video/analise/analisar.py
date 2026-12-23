#!/usr/bin/env python3
"""Análise de mídia do dn.estudio (02/10).

Levanta os FATOS de cada arquivo para a montagem — não decide nada:
  - fala palavra por palavra (faster-whisper), com frases curtas (quebra em
    pontuação e em pausa) que a Cora usa para escolher o que fica;
  - pausas reais, pela energia do som (o Whisper estica as palavras por cima delas);
  - planos: onde há rosto e onde a câmera está se mexendo (giro, tremida), para a
    montagem cobrir esses trechos com tela de apoio;
  - frases repetidas (takes): a mais antiga é marcada como repetição da mais nova.

Uso:  analisar.py --midia arquivo.mov --id rock --saida analise.json [--modelo medium] [--termos "dn.ia, Rock"]
Precisa de: ffmpeg no PATH; pacotes faster-whisper, numpy, opencv-python-headless.
"""
import argparse, json, re, subprocess, sys, time

import numpy as np

p = argparse.ArgumentParser()
p.add_argument("--midia", required=True)
p.add_argument("--id", required=True)
p.add_argument("--saida", required=True)
p.add_argument("--modelo", default="medium")
p.add_argument("--termos", default="Health & Safety")
p.add_argument("--threads", type=int, default=2)
a = p.parse_args()
t0 = time.time()
etapas = {}

# andamento (08/10): o serviço lê "PROGRESSO <0-100> <etapa>" desta saída e mostra no cartão do chat.
# Pesos medidos num vídeo de 5 min: som ~5%, fala ~70%, imagem ~25% do tempo.
_ultimo = [-1]
def progresso(pct, etapa):
    pct = int(max(0, min(99, pct)))
    if pct != _ultimo[0]:
        _ultimo[0] = pct
        print(f"PROGRESSO {pct} {etapa}", flush=True)
progresso(0, "lendo o som")

def ffprobe(arq):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height,r_frame_rate:stream_side_data=rotation:stream_tags=rotate",
                          "-of", "json", arq], capture_output=True, text=True, check=True).stdout
    d = json.loads(out)
    v = next((s for s in d["streams"] if s["codec_type"] == "video"), {})
    n, dd = (v.get("r_frame_rate") or "30/1").split("/")
    # celular gravado "deitado" com marca de girar 90° (15/10): o ffmpeg entrega os quadros em pé, então as medidas
    # trocam também (antes a imagem era lida com largura e altura trocadas e o rosto nunca aparecia)
    giro = next((sd.get("rotation") for sd in v.get("side_data_list", []) if "rotation" in sd), v.get("tags", {}).get("rotate", 0))
    w, h = v.get("width"), v.get("height")
    if abs(int(float(giro or 0))) % 180 == 90: w, h = h, w
    tem_som = any(s["codec_type"] == "audio" for s in d["streams"])
    return float(d["format"]["duration"]), w, h, round(float(n) / float(dd or 1), 3), tem_som

duracao, largura, altura, fps, tem_som = ffprobe(a.midia)

# ---------- som: decodifica uma vez (16 kHz mono) para a fala e para as pausas
raw = b"" if not tem_som else subprocess.run(["ffmpeg", "-v", "error", "-i", a.midia, "-ac", "1", "-ar", "16000", "-f", "s16le", "-"],
                     capture_output=True, check=True).stdout
som = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768
if not len(som): som = np.zeros(int(duracao * 16000), dtype=np.float32)  # sem trilha de som (HS.OS)

# ---------- pausas pela energia (janelas de 50 ms, limiar relativo ao próprio arquivo)
J = 800
n = len(som) // J
db = np.array([20 * np.log10(np.sqrt(np.mean(som[i * J:(i + 1) * J] ** 2)) + 1e-9) for i in range(n)])
piso, fala = np.percentile(db, 10), np.percentile(db, 75)
limiar = piso + 0.35 * (fala - piso)
pausas, i = [], 0
while i < n:
    if db[i] < limiar:
        j = i
        while j < n and db[j] < limiar: j += 1
        if (j - i) * 0.05 >= 0.3: pausas.append({"de": round(i * 0.05, 2), "ate": round(j * 0.05, 2)})
        i = j
    else: i += 1
etapas["pausas"] = round(time.time() - t0, 1)

# ---------- fala
t1 = time.time()
from faster_whisper import WhisperModel
from faster_whisper.vad import get_speech_timestamps
# HS.OS (23/12/2026): sem voz nenhuma, o Whisper inventa frases com as palavras de `--termos` e elas viravam legenda.
segs = []
if get_speech_timestamps(som):
    modelo = WhisperModel(a.modelo, device="cpu", compute_type="int8", cpu_threads=a.threads)
    segs, _ = modelo.transcribe(som, language="pt", word_timestamps=True, vad_filter=False, initial_prompt=a.termos)
progresso(5, "transcrevendo a fala")
palavras = []
for s in segs:  # gerador: cada trecho sai quando fica pronto, e o fim dele diz quanto da fala já foi
    palavras += [{"de": round(w.start, 2), "ate": round(w.end, 2), "texto": w.word.strip()} for w in s.words]
    progresso(5 + 70 * s.end / max(duracao, 0.1), "transcrevendo a fala")
etapas["fala"] = round(time.time() - t1, 1)

def em_pausa(t0_, t1_):
    """A palavra cruza uma pausa longa? (o Whisper costuma esticar palavras por cima do silêncio)"""
    return next((p for p in pausas if p["de"] >= t0_ and p["ate"] <= t1_ and p["ate"] - p["de"] >= 0.5), None)

# frases curtas: quebra em pontuação e em pausa de meio segundo ou mais
frases, atual = [], []
for k, w in enumerate(palavras):
    atual.append(k)
    prox = palavras[k + 1] if k + 1 < len(palavras) else None
    pausa_depois = prox and (prox["de"] - w["ate"] >= 0.5 or em_pausa(w["de"], prox["de"]))
    if re.search(r"[.,?!;:]$", w["texto"]) or pausa_depois or prox is None:
        frases.append(atual); atual = []

def norm(t): return re.sub(r"[^\wà-ú ]", "", t.lower()).split()

lista = []
for idx, ks in enumerate(frases):
    ws = [palavras[k] for k in ks]
    lista.append({"id": f"f{idx + 1}", "de": ws[0]["de"], "ate": ws[-1]["ate"], "texto": " ".join(w["texto"] for w in ws),
                  "palavras": [ks[0], ks[-1]]})

# takes repetidos: frases parecidas (≥ 60% das palavras em comum, ≥ 4 palavras); a mais antiga é a repetida
for x in lista:
    for y in lista:
        if y["de"] <= x["de"]: continue
        ax, ay = set(norm(x["texto"])), set(norm(y["texto"]))
        if min(len(ax), len(ay)) >= 4 and len(ax & ay) / len(ax | ay) >= 0.6:
            x["repetida_de"] = y["id"]; break

# ---------- imagem: rosto e movimento de câmera, 4 quadros por segundo em 320 px
t2 = time.time()
import cv2
AMOSTRA = 4
W2 = 320
H2 = int(round(W2 * (altura or 1920) / (largura or 1080) / 2) * 2)
proc = subprocess.Popen(["ffmpeg", "-v", "error", "-i", a.midia, "-vf", f"fps={AMOSTRA},scale={W2}:{H2},format=gray", "-f", "rawvideo", "-"],
                        stdout=subprocess.PIPE)
cascata = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
janela = cv2.createHanningWindow((W2, H2), cv2.CV_32F)
quadros, anterior, f = [], None, 0
# onde está o rosto (15/10): a maior caixa de cada quadro vira a trilha que a legenda usa para desviar (rostos.py)
sys.path.insert(0, __import__("os").path.dirname(__import__("os").path.abspath(__file__)))
from rostos import maior as maior_rosto, trilha as trilha_de_rostos
caixas = []
progresso(75, "olhando a imagem")
while True:
    buf = proc.stdout.read(W2 * H2)
    if len(buf) < W2 * H2: break
    g = np.frombuffer(buf, dtype=np.uint8).reshape(H2, W2)
    rostos = cascata.detectMultiScale(g, scaleFactor=1.1, minNeighbors=5, minSize=(int(W2 * 0.12), int(W2 * 0.12)))
    # movimento da CÂMERA: quanto a imagem inteira se deslocou desde o quadro anterior
    # (correlação de fase). Diferença de pixels não serve: uma mão passando na frente engana.
    gf = g.astype(np.float32)
    mov = float(np.hypot(*cv2.phaseCorrelate(anterior, gf, janela)[0])) if anterior is not None else 0.0
    quadros.append({"t": round(f / AMOSTRA, 2), "rosto": len(rostos) > 0, "mov": round(mov, 1)})
    caixas.append((f / AMOSTRA, maior_rosto(rostos, W2, H2)))
    anterior = gf; f += 1
    if f % 20 == 0: progresso(75 + 24 * (f / AMOSTRA) / max(duracao, 0.1), "olhando a imagem")
proc.wait()
# mediana de 3 quadros tira picos soltos; "mexendo" = deslocou mais de ~11% da largura a cada 1/4 s
movs = [q["mov"] for q in quadros]
for k, q in enumerate(quadros):
    q["mov"] = round(float(np.median(movs[max(0, k - 1):k + 2])), 1)
limiar_mov = 35.0 * W2 / 320

# junta quadros vizinhos parecidos em planos; rosto precisa aparecer na maioria dos quadros do trecho
def tipo(q): return ("rosto" if q["rosto"] else "sem_rosto"), q["mov"] >= limiar_mov
planos = []
for q in quadros:
    tp, mexe = tipo(q)
    if planos and planos[-1]["tipo"] == tp and planos[-1]["mexendo"] == mexe:
        planos[-1]["ate"] = round(q["t"] + 1 / AMOSTRA, 2)
    else:
        planos.append({"de": q["t"], "ate": round(q["t"] + 1 / AMOSTRA, 2), "tipo": tp, "mexendo": mexe})
# alisa: trecho de 1 quadro entre dois iguais vira igual aos vizinhos (detector de rosto pisca)
for _ in range(2):
    k = 1
    while k < len(planos) - 1:
        p_ = planos[k]
        if p_["ate"] - p_["de"] <= 0.5 and planos[k - 1]["tipo"] == planos[k + 1]["tipo"] and planos[k - 1]["mexendo"] == planos[k + 1]["mexendo"]:
            planos[k - 1]["ate"] = planos[k + 1]["ate"]; del planos[k:k + 2]
        else: k += 1
etapas["imagem"] = round(time.time() - t2, 1)

json.dump({
    "versao": 1, "midia": a.id, "arquivo": a.midia.split("/")[-1], "duracao": round(duracao, 3),
    "largura": largura, "altura": altura, "fps": fps,
    "palavras": palavras, "frases": lista, "pausas": pausas, "planos": planos, "rostos": trilha_de_rostos(caixas),
    "limiares": {"som_db": round(float(limiar), 1), "movimento": round(limiar_mov, 1)},
    "segundos": {**etapas, "total": round(time.time() - t0, 1)},
}, open(a.saida, "w"), ensure_ascii=False, indent=1)
print(json.dumps({"ok": True, "frases": len(lista), "pausas": len(pausas), "planos": len(planos), "segundos": round(time.time() - t0, 1)}))
