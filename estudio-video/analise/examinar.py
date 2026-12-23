#!/usr/bin/env python3
"""Examina trechos da mídia (05/10): o que a transcrição sozinha não vê.

Para cada janela [de, ate] (segundos da mídia), devolve:
  - som: volume a cada 0,1 s (dB) — pico sem fala = tosse, pigarro, riso, respiração;
  - rosto: a cada 0,2 s, se há rosto de frente, quantos olhos abertos aparecem e se há rosto de perfil
    (olhos somem = piscada longa ou olho fechado; rosto de frente some = virou a cabeça);
  - palavras (opcional, --retranscrever): o trecho transcrito de novo, sem o contexto anterior.
Quem decide o que é problema é o revisor (src/lib/video/revisao.ts); aqui só os fatos.

Uso: examinar.py --midia arq --janelas janelas.json [--retranscrever] [--modelo medium] [--termos ...] [--threads 2]
     janelas.json = [{"id": "j1", "de": 170.2, "ate": 175.0}, ...]
"""
import argparse, json, subprocess
import numpy as np

p = argparse.ArgumentParser()
p.add_argument("--midia", required=True)
p.add_argument("--janelas", required=True)
p.add_argument("--retranscrever", action="store_true")
p.add_argument("--modelo", default="medium")
p.add_argument("--termos", default="Health & Safety")
p.add_argument("--threads", type=int, default=2)
a = p.parse_args()
janelas = json.load(open(a.janelas))

import cv2
rostoF = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
rostoP = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_profileface.xml")
olho = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_eye.xml")

def tamanho():
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:stream_side_data=rotation",
                        "-of", "json", a.midia], capture_output=True, text=True)
    s = (json.loads(r.stdout or "{}").get("streams") or [{}])[0]
    w, h = s.get("width", 1080), s.get("height", 1920)
    rot = abs(int(next((d.get("rotation", 0) for d in s.get("side_data_list", []) if "rotation" in d), 0)))
    return (h, w) if rot in (90, 270) else (w, h)

LW, LH0 = tamanho()
W = 360
H = int(round(W * LH0 / LW / 2) * 2)
FPS = 5
modelo = None
saida = []
for j in janelas:
    de, ate = max(0.0, float(j["de"])), float(j["ate"])
    dur = max(0.1, ate - de)
    # som: 16 kHz, volume em janelas de 0,1 s
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(de), "-t", str(dur), "-i", a.midia, "-ac", "1", "-ar", "16000", "-f", "s16le", "-"],
                         capture_output=True).stdout
    s = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768
    J = 1600
    som = [{"t": round(de + k * 0.1, 2), "db": round(float(20 * np.log10(np.sqrt(np.mean(s[k * J:(k + 1) * J] ** 2)) + 1e-9)), 1)}
           for k in range(len(s) // J)]
    # rosto e olhos, 5 quadros por segundo
    proc = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(de), "-t", str(dur), "-i", a.midia, "-vf", f"fps={FPS},scale={W}:{H},format=gray",
                           "-f", "rawvideo", "-"], capture_output=True)
    buf, n = proc.stdout, W * H
    rosto = []
    for k in range(len(buf) // n):
        g = np.frombuffer(buf[k * n:(k + 1) * n], dtype=np.uint8).reshape(H, W)
        g = cv2.equalizeHist(g)
        fs = rostoF.detectMultiScale(g, 1.1, 5, minSize=(int(W * 0.15), int(W * 0.15)))
        olhos = 0
        if len(fs):
            x, y, w, h = max(fs, key=lambda r: r[2] * r[3])
            topo = g[y:y + int(h * 0.55), x:x + w]  # olhos ficam na metade de cima do rosto
            olhos = min(2, len(olho.detectMultiScale(topo, 1.1, 6, minSize=(int(w * 0.12), int(w * 0.12)))))
        perfil = len(fs) == 0 and (len(rostoP.detectMultiScale(g, 1.1, 5, minSize=(int(W * 0.15), int(W * 0.15)))) > 0
                                    or len(rostoP.detectMultiScale(cv2.flip(g, 1), 1.1, 5, minSize=(int(W * 0.15), int(W * 0.15)))) > 0)
        rosto.append({"t": round(de + k / FPS, 2), "rosto": bool(len(fs)), "olhos": int(olhos), "perfil": bool(perfil)})
    item = {"id": j.get("id"), "de": de, "ate": ate, "som": som, "rosto": rosto}
    if a.retranscrever:
        from faster_whisper.vad import get_speech_timestamps
        if not get_speech_timestamps(s):  # HS.OS: sem voz, o Whisper inventa palavras
            item["palavras"] = []; saida.append(item); continue
        if modelo is None:
            from faster_whisper import WhisperModel
            modelo = WhisperModel(a.modelo, device="cpu", compute_type="int8", cpu_threads=a.threads)
        segs, _ = modelo.transcribe(s, language="pt", word_timestamps=True, vad_filter=False, condition_on_previous_text=False, initial_prompt=a.termos)
        item["palavras"] = [{"de": round(w.start + de, 2), "ate": round(w.end + de, 2), "texto": w.word.strip()} for sg in segs for w in sg.words if w.word.strip()]
    saida.append(item)
print(json.dumps(saida, ensure_ascii=False))
