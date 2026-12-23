"""Recorte da pessoa (04/10): o "molde" de um vídeo, quadro a quadro, com o MODNet.

Lê o vídeo pelo ffmpeg já no tamanho do modelo, roda o MODNet (onnxruntime, CPU) e grava o molde
como vídeo em tons de cinza (branco = pessoa, preto = fundo), no mesmo tempo do original. O editor
e o motor usam esse molde para pôr texto ou efeito ATRÁS da pessoa e para o vídeo sem fundo.

Uso: recorte.py --entrada v.mp4 --saida molde.mp4 --modelo modnet.onnx [--lado 384] [--threads 2] [--largura-saida 540] [--trechos "10.5-22,40-61.2"]

--trechos (06/10): só esses segundos passam pelo modelo; o resto vira quadro preto (sem pessoa), na hora.
Um vídeo de 12 min com 48 s usados levava ~4 h inteiro; só os trechos, ~10 min. O molde continua com o
tempo do original, então o motor e a prévia não mudam.
Imprime "quadro N/T" de tempos em tempos (o serviço mostra o andamento) e "ok" no fim.
"""
import argparse, json, subprocess, sys, time
import numpy as np
import onnxruntime as ort

a = argparse.ArgumentParser()
a.add_argument("--entrada", required=True)
a.add_argument("--saida", required=True)
a.add_argument("--modelo", required=True)
a.add_argument("--lado", type=int, default=384, help="lado menor da entrada do modelo (múltiplo de 32)")
a.add_argument("--threads", type=int, default=2)
a.add_argument("--largura-saida", type=int, default=540)
a.add_argument("--base", default="", help="molde já feito: fora dos --trechos copia dele em vez de preto (16/10: recorta só o que falta)")
a.add_argument("--trechos", default="", help="segundos a recortar, ex.: 10.5-22,40-61.2 (vazio = o vídeo inteiro)")
arg = a.parse_args()

sonda = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
    "stream=width,height,r_frame_rate,nb_frames:stream_side_data=rotation:format=duration", "-of", "json", arg.entrada],
    capture_output=True, text=True, check=True).stdout)
s = sonda["streams"][0]
w, h = int(s["width"]), int(s["height"])
rot = 0
for sd in s.get("side_data_list", []) or []:
    if "rotation" in sd: rot = abs(int(sd["rotation"])) % 180
if rot == 90: w, h = h, w  # vídeo do celular gravado de pé
num, den = (s.get("r_frame_rate") or "30/1").split("/")
fps = float(num) / float(den or 1) if float(num) else 30.0
dur = float(sonda.get("format", {}).get("duration") or 0)
total = int(round(dur * fps)) or 1

m32 = lambda x: max(32, int(round(x / 32)) * 32)
if w <= h: mw, mh = m32(arg.lado), m32(arg.lado * h / w)
else: mw, mh = m32(arg.lado * w / h), m32(arg.lado)
# saída: largura pedida, altura proporcional (par)
ow = arg.largura_saida if w <= h else int(round(arg.largura_saida * w / h / 2)) * 2
oh = int(round(ow * h / w / 2)) * 2

op = ort.SessionOptions(); op.intra_op_num_threads = arg.threads; op.inter_op_num_threads = 1
sessao = ort.InferenceSession(arg.modelo, op, providers=["CPUExecutionProvider"])
nome = sessao.get_inputs()[0].name

ler = subprocess.Popen(["ffmpeg", "-v", "error", "-i", arg.entrada, "-vf", f"scale={mw}:{mh}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                       stdout=subprocess.PIPE)
gravar = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{mw}x{mh}", "-r", f"{fps:.6f}", "-i", "-",
                           "-vf", f"scale={ow}:{oh}:flags=bilinear,format=gray", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
                           "-pix_fmt", "yuv420p", "-g", "15", "-movflags", "+faststart", arg.saida], stdin=subprocess.PIPE)
trechos = [tuple(float(v) for v in x.split("-", 1)) for x in arg.trechos.split(",") if "-" in x]
# 16/10: com --base, o que já foi recortado vem do molde antigo (mesmo vídeo, mesmo tempo) e só o que falta passa pelo modelo
base = subprocess.Popen(["ffmpeg", "-v", "error", "-i", arg.base, "-vf", f"scale={mw}:{mh}", "-f", "rawvideo", "-pix_fmt", "gray", "-"],
                        stdout=subprocess.PIPE) if arg.base else None
dentro = (lambda t: any(a0 <= t < a1 for a0, a1 in trechos)) if trechos else (lambda t: True)
# o andamento conta só os quadros que passam pelo modelo (os pretos são instantâneos)
total_modelo = sum(1 for k in range(total) if dentro(k / fps)) or 1
preto = bytes(mw * mh)
tam = mw * mh * 3
n, feitos, t0, ultimo = 0, 0, time.time(), 0.0
while True:
    buf = ler.stdout.read(tam)
    if len(buf) < tam: break
    antigo = base.stdout.read(mw * mh) if base else b""
    if not dentro(n / fps):
        gravar.stdin.write(antigo if len(antigo) == mw * mh else preto); n += 1; continue
    x = (np.frombuffer(buf, np.uint8).reshape(mh, mw, 3).astype(np.float32) / 127.5 - 1.0).transpose(2, 0, 1)[None]
    y = sessao.run(None, {nome: x})[0][0, 0]
    # o MODNet já sai em 0..1, mas às vezes passa um fio (1,0000001): isso NÃO é logit. Antes qualquer fio
    # virava sigmoide e o quadro saía cinza (fundo 0,5), apagando o texto atrás da pessoa por um quadro (06/10)
    if y.min() < -0.5 or y.max() > 1.5: y = 1 / (1 + np.exp(-y))
    gravar.stdin.write((np.clip(y, 0, 1) * 255).astype(np.uint8).tobytes())
    n += 1; feitos += 1
    agora = time.time()
    if agora - ultimo > 2:
        print(f"quadro {min(feitos, total_modelo)}/{total_modelo}", flush=True); ultimo = agora
gravar.stdin.close()
if base: base.stdout.close(); base.wait()
if gravar.wait() != 0 or ler.wait() != 0: sys.exit("ffmpeg falhou")
print(f"ok {n} quadros ({feitos} pelo modelo) em {time.time() - t0:.1f}s ({(time.time() - t0) / max(1, n):.3f} s/quadro, modelo {mw}x{mh})", flush=True)
