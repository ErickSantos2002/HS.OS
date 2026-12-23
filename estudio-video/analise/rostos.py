"""Onde está o rosto (15/10). Mede a caixa do rosto ao longo do vídeo para a legenda desviar dele
(src/lib/video/rosto.ts). Usado de dois jeitos:
  - pelo analisar.py, que já olha 4 quadros por segundo e passa as caixas para trilha();
  - sozinho, para vídeos analisados antes de 15/10:
      python3 rostos.py --midia <vídeo>        -> imprime {"rostos": [[t, x, y, w, h], ...]}
  - fino, para o rastreio (16/10): só um trecho, 10 amostras por segundo, quase sem suavizar (segue quem anda):
      python3 rostos.py --midia <vídeo> --de 12.5 --ate 18 --passo 0.1
Saída: 2 amostras por segundo, só onde há rosto, em frações do quadro original (x, y = canto de cima à esquerda).
Detector: Haar de rosto de frente (OpenCV), o mesmo da análise; a maior caixa do quadro é a de quem fala."""
import argparse, json, subprocess
import numpy as np

PASSO = 0.5  # uma amostra a cada meio segundo


def maior(rostos, W, H):
    """A maior caixa do quadro, em frações; nenhuma = None."""
    if len(rostos) == 0: return None
    x, y, w, h = max(rostos, key=lambda r: r[2] * r[3])
    return (x / W, y / H, w / W, h / H)


def trilha(amostras, passo=PASSO, inicio=0.0):
    """amostras: [(t, caixa ou None)] -> [[t, x, y, w, h]] a cada `passo`, mediana das caixas de cada passo
    e depois mediana com as vizinhas (o detector pisca e treme). Passo sem rosto fica de fora."""
    grupos = {}
    for t, c in amostras:
        if c is not None: grupos.setdefault(int((t - inicio) / passo), []).append(c)
    chaves = sorted(grupos)
    base = {k: np.median(np.array(grupos[k]), axis=0) for k in chaves}
    out = []
    for k in chaves:
        viz = [base[j] for j in (k - 1, k, k + 1) if j in base]
        x, y, w, h = np.median(np.array(viz), axis=0)
        out.append([round(inicio + k * passo + passo / 2, 2), round(float(x), 3), round(float(y), 3), round(float(w), 3), round(float(h), 3)])
    return out


def medidas(midia):
    """Largura e altura como o ffmpeg mostra: celular gravado "deitado" com marca de girar 90° vira em pé."""
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                          "stream=width,height:stream_side_data=rotation:stream_tags=rotate", "-of", "json", midia],
                         capture_output=True, text=True).stdout
    v = (json.loads(out or "{}").get("streams") or [{}])[0]
    w, h = v.get("width") or 1080, v.get("height") or 1920
    giro = next((sd.get("rotation") for sd in v.get("side_data_list", []) if "rotation" in sd), v.get("tags", {}).get("rotate", 0))
    return (h, w) if abs(int(float(giro or 0))) % 180 == 90 else (w, h)


def medir(midia, largura=320, amostra=4, de=None, ate=None, passo=PASSO):
    import cv2
    w0, h0 = medidas(midia)
    W, H = largura, int(round(largura * h0 / w0 / 2) * 2)
    trecho = (["-ss", str(de)] if de is not None else []) + (["-t", str(max(0.1, ate - (de or 0)))] if ate is not None else [])
    proc = subprocess.Popen(["ffmpeg", "-v", "error", *trecho, "-i", midia, "-vf", f"fps={amostra},scale={W}:{H},format=gray", "-f", "rawvideo", "-"],
                            stdout=subprocess.PIPE)
    cascata = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    amostras, f = [], 0
    while True:
        buf = proc.stdout.read(W * H)
        if len(buf) < W * H: break
        g = np.frombuffer(buf, dtype=np.uint8).reshape(H, W)
        rs = cascata.detectMultiScale(g, scaleFactor=1.1, minNeighbors=5, minSize=(int(W * 0.12), int(W * 0.12)))
        amostras.append(((de or 0) + f / amostra, maior(rs, W, H)))
        f += 1
    proc.wait()
    return trilha(amostras, passo, de or 0.0)


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("--midia", required=True)
    a.add_argument("--de", type=float); a.add_argument("--ate", type=float); a.add_argument("--passo", type=float, default=PASSO)
    o = a.parse_args()
    w, h = medidas(o.midia)
    fino = o.passo < PASSO
    print(json.dumps({"rostos": medir(o.midia, amostra=round(1 / o.passo) if fino else 4, de=o.de, ate=o.ate, passo=o.passo), "largura": w, "altura": h}))
