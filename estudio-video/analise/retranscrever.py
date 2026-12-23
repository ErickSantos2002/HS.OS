#!/usr/bin/env python3
"""Transcreve de novo só um trecho da mídia (05/10).

O Whisper, no arquivo inteiro, às vezes "engole" uma repetição ou um tropeço e estica a palavra
seguinte por cima (caso real: "produtividade individual" dita duas vezes com um pigarro no meio
virou uma vez só, e o "é" seguinte ficou com 3 s). Num trecho curto e sem o texto anterior como
contexto, a fala volta inteira. Devolve as palavras com o tempo da mídia inteira.

Uso: retranscrever.py --midia arq --de 510.3 --ate 517.5 [--modelo medium] [--termos "dn.ia"] [--threads 3]
"""
import argparse, json, subprocess, sys
import numpy as np

p = argparse.ArgumentParser()
p.add_argument("--midia", required=True)
p.add_argument("--de", type=float, required=True)
p.add_argument("--ate", type=float, required=True)
p.add_argument("--modelo", default="medium")
p.add_argument("--termos", default="Health & Safety")
p.add_argument("--threads", type=int, default=2)
a = p.parse_args()
if not (0 <= a.de < a.ate) or a.ate - a.de > 90:
    sys.exit("trecho inválido: de < ate, no máximo 90 s")

raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(a.de), "-t", str(a.ate - a.de), "-i", a.midia, "-ac", "1", "-ar", "16000", "-f", "s16le", "-"],
                     capture_output=True, check=True).stdout
som = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768

from faster_whisper import WhisperModel
from faster_whisper.vad import get_speech_timestamps
if not get_speech_timestamps(som):  # HS.OS: sem voz, o Whisper inventa palavras
    print(json.dumps({"de": a.de, "ate": a.ate, "palavras": []})); sys.exit()
modelo = WhisperModel(a.modelo, device="cpu", compute_type="int8", cpu_threads=a.threads)
# sem o texto anterior como contexto: é o contexto que faz o Whisper pular a repetição
segs, _ = modelo.transcribe(som, language="pt", word_timestamps=True, vad_filter=False, condition_on_previous_text=False, initial_prompt=a.termos)
palavras = [{"de": round(w.start + a.de, 2), "ate": round(w.end + a.de, 2), "texto": w.word.strip()} for s in segs for w in s.words if w.word.strip()]
print(json.dumps({"de": a.de, "ate": a.ate, "palavras": palavras}, ensure_ascii=False))
