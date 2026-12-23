"""Quem fala (17/10): a "assinatura" da voz de cada pessoa cadastrada e, num vídeo, quem fala em cada frase.

Como: o vídeo é dividido por quem fala (separação do sherpa-onnx: segmentação pyannote 3.0, MIT, + ERes2Net), e cada
grupo de fala, com todo o áudio dele junto, é comparado com as vozes cadastradas. Trecho curto sozinho não basta (com
2–3 s nenhum modelo acerta direito); com 20–30 s de áudio, a mesma pessoa em vídeos diferentes deu 0,77–0,98 de
semelhança no ERes2Net (3D-Speaker, VoxCeleb, Apache 2.0) e pessoas diferentes no máximo 0,46 (teste com vídeos
da equipe, 17/10). A separação às vezes parte uma pessoa em dois grupos: os dois casam com a mesma voz e voltam a ser um.

    python3 vozes.py assinatura --audio <arquivo> [--de s --ate s]          -> {"vetor": [...], "fala": s}
    python3 vozes.py consentimento --audio <arquivo> [--modelo small]          -> {"texto", "fala", "vetor"} (autorização dita)
    python3 vozes.py grupos --audio <arquivo> [--vozes <json>] [--ate 300]     -> as vozes do vídeo, para cadastrar
    python3 vozes.py identificar --audio <arquivo> --palavras <json> --vozes <json>
        palavras = [[de, ate, texto], ...] da transcrição; vozes = [{"pessoa": nome, "vetores": [[...], ...]}, ...]
        -> {"falantes": [{"de", "ate", "pessoa", "nota"}], "desconhecidas": n}

A voz é lida do arquivo pelo ffmpeg (vídeo ou áudio, qualquer formato). Nada da voz é guardado aqui: só o vetor
(512 números) que o serviço guarda em vozes.json, e que não dá para transformar de volta em som."""
import argparse, json, os, subprocess, sys
import numpy as np

AQUI = os.path.dirname(os.path.abspath(__file__))
MODELOS = os.environ.get("DNOS_MODELOS", os.path.join(AQUI, "..", "modelos"))
MODELO = os.path.join(MODELOS, "voz.onnx")                 # ERes2Net (assinatura)
SEGMENTACAO = os.path.join(MODELOS, "voz-segmentacao.onnx")  # pyannote segmentation 3.0
TAXA = 16000
LIMIAR = 0.6       # grupo de fala abaixo disso não é ninguém cadastrado
FOLGA = 0.08       # o 1º precisa ganhar do 2º por isto, senão fica em dúvida
JUNTA = 0.65       # dois grupos sem nome com esta semelhança são a mesma voz
POUCO = 3.0        # grupo com menos fala que isso não decide sozinho (fica com o vizinho)


def ler(audio, de=None, ate=None):
    args = ["ffmpeg", "-v", "error"]
    if de is not None: args += ["-ss", str(de)]
    if ate is not None: args += ["-t", str(max(0.1, float(ate) - float(de or 0)))]
    args += ["-i", audio, "-vn", "-ac", "1", "-ar", str(TAXA), "-f", "s16le", "-"]
    raw = subprocess.run(args, capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768


def extrator():
    import sherpa_onnx
    cfg = sherpa_onnx.SpeakerEmbeddingExtractorConfig(model=MODELO, num_threads=2)
    return sherpa_onnx.SpeakerEmbeddingExtractor(cfg)


def vetor(ext, a):
    s = ext.create_stream(); s.accept_waveform(TAXA, a); s.input_finished()
    v = np.array(ext.compute(s), dtype=np.float32)
    return v / (np.linalg.norm(v) + 1e-9)


def so_fala(a):
    """Tira os silêncios (janelas de 0,1 s abaixo do volume da fala)."""
    w = TAXA // 10
    if len(a) < w * 3: return a
    b = a[: len(a) // w * w].reshape(-1, w)
    e = np.sqrt((b ** 2).mean(1))
    return b[e > max(0.008, float(np.percentile(e, 35)))].ravel()


def assinatura(args):
    a = so_fala(ler(args.audio, args.de, args.ate))
    fala = len(a) / TAXA
    if fala < 6: raise SystemExit(json.dumps({"erro": f"pouca fala ({fala:.1f} s): mande pelo menos 8 segundos só dessa pessoa falando"}))
    print(json.dumps({"vetor": [round(float(x), 5) for x in vetor(extrator(), a)], "fala": round(fala, 1)}))


def separar(a):
    """Quem fala quando (sem nomes): [(de, ate, grupo)]."""
    import sherpa_onnx
    cfg = sherpa_onnx.OfflineSpeakerDiarizationConfig(
        segmentation=sherpa_onnx.OfflineSpeakerSegmentationModelConfig(
            pyannote=sherpa_onnx.OfflineSpeakerSegmentationPyannoteModelConfig(model=SEGMENTACAO), num_threads=2),
        embedding=sherpa_onnx.SpeakerEmbeddingExtractorConfig(model=MODELO, num_threads=2),
        clustering=sherpa_onnx.FastClusteringConfig(num_clusters=-1, threshold=0.9), min_duration_on=0.3, min_duration_off=0.5)
    r = sherpa_onnx.OfflineSpeakerDiarization(cfg).process(a).sort_by_start_time()
    return [(float(x.start), float(x.end), int(x.speaker)) for x in r]


def rotular(a, vozes):
    """Quem fala quando, com nome: (trechos, nome por grupo, fala por grupo, vetor por grupo, quantas vozes novas)."""
    trechos = separar(a)
    ext = extrator()
    cad = [(v["pessoa"], np.array(v["vetores"], dtype=np.float32)) for v in vozes if v.get("vetores")]
    # cada grupo com todo o áudio dele (até 40 s) vira uma assinatura e é comparado com as vozes cadastradas
    grupos = {}
    for de, ate, g in trechos: grupos.setdefault(g, []).append((de, ate))
    nome, fala, vet, volume = {}, {}, {}, {}
    for g, ts in grupos.items():
        pedacos, total = [], 0.0
        for de, ate in ts:
            if total >= 40: break
            pedacos.append(a[int(de * TAXA): int(ate * TAXA)]); total += ate - de
        fala[g] = sum(ate - de for de, ate in ts)
        if total < 0.8: continue
        au = np.concatenate(pedacos)
        volume[g] = float(np.sqrt((au ** 2).mean()))
        vet[g] = vetor(ext, au)
        notas = sorted(((float((m @ vet[g]).max()), p) for p, m in cad), reverse=True)
        if fala[g] >= POUCO and notas and notas[0][0] >= LIMIAR and (len(notas) == 1 or notas[0][0] - notas[1][0] >= FOLGA): nome[g] = notas[0][1]
    # grupo pequeno ou sem nome: fica com o grupo nomeado mais parecido (a separação partiu a pessoa em dois)
    for g in vet:
        if g in nome: continue
        sims = sorted(((float(vet[g] @ vet[h]), h) for h in nome), reverse=True)
        if sims and sims[0][0] >= JUNTA: nome[g] = nome[sims[0][1]]
    # conversa de fundo (gente falando longe do microfone): sem nome e bem mais baixa que a voz principal, não vira pessoa
    principal = max(vet, key=lambda g: fala[g], default=None)
    for g in [g for g in vet if g not in nome]:
        # e sobra curta sem nome (menos de 3 s) não vira "voz N": fica sem marca
        if (principal is not None and volume[g] < 0.5 * volume[principal]) or fala[g] < POUCO: del vet[g]
    # o que sobrou sem nome: "voz 1", "voz 2"… (grupos parecidos entre si viram a mesma voz)
    sem = sorted((g for g in vet if g not in nome), key=lambda g: -fala[g])
    vozes_novas = []
    for g in sem:
        k = next((i for i, (vv, _) in enumerate(vozes_novas) if float(vet[g] @ vv) >= JUNTA), None)
        if k is None: vozes_novas.append((vet[g], g)); k = len(vozes_novas) - 1
        nome[g] = f"voz {k + 1}"
    return trechos, nome, fala, vet, len(vozes_novas)


def identificar(args):
    palavras = json.load(open(args.palavras))
    vozes = json.load(open(args.vozes))
    a = ler(args.audio)
    if not palavras or len(a) < TAXA: print(json.dumps({"falantes": [], "desconhecidas": 0})); return
    trechos, nome, fala, vet, novas = rotular(a, vozes)
    # cada palavra fica com quem fala no meio dela (sem trecho ali: o mais perto, até 1 s)
    def quem(t):
        dentro = [g for de, ate, g in trechos if de <= t < ate and g in nome]
        if dentro: return nome[max(dentro, key=lambda g: fala[g])]
        perto = sorted((min(abs(t - de), abs(t - ate)), g) for de, ate, g in trechos if g in nome)
        return nome[perto[0][1]] if perto and perto[0][0] <= 1.0 else None
    marcadas = [(float(de), float(ate), quem((float(de) + float(ate)) / 2)) for de, ate, _ in palavras]
    juntos = []
    for de, ate, p in marcadas:
        if not p: continue
        if juntos and juntos[-1]["pessoa"] == p and de - juntos[-1]["ate"] <= 1.5: juntos[-1]["ate"] = round(ate, 2)
        else: juntos.append({"de": round(de, 2), "ate": round(ate, 2), "pessoa": p})
    print(json.dumps({"falantes": juntos, "desconhecidas": novas}, ensure_ascii=False))


def grupos(args):
    """As vozes de um vídeo, para cadastrar pela tela (17/10): cada pessoa com a assinatura (todo o áudio dela junto,
    até 40 s), quanto fala, os trechos mais longos (para tirar uma amostra de ouvir) e se já é alguém cadastrado."""
    vozes = json.load(open(args.vozes)) if args.vozes else []
    a = ler(args.audio, 0, args.ate)
    if len(a) < TAXA * 3: print(json.dumps({"grupos": []})); return
    trechos, nome, fala, vet, _ = rotular(a, vozes)
    cadastradas = {v["pessoa"] for v in vozes}
    ext = extrator()
    por_nome = {}
    for de, ate, g in trechos:
        if g in nome: por_nome.setdefault(nome[g], []).append((de, ate))
    out = []
    for n, ts in por_nome.items():
        ts.sort(key=lambda t: t[0] - t[1])  # mais longos primeiro
        pedacos, total = [], 0.0
        for de, ate in ts:
            if total >= 40: break
            pedacos.append(a[int(de * TAXA): int(ate * TAXA)]); total += ate - de
        fala_total = sum(ate - de for de, ate in ts)
        if fala_total < POUCO: continue
        out.append({"rotulo": n, "cadastrada": n in cadastradas, "fala": round(fala_total, 1),
                    "trechos": [[round(de, 2), round(ate, 2)] for de, ate in ts[:5]],
                    "vetor": [round(float(x), 5) for x in vetor(ext, np.concatenate(pedacos))]})
    out.sort(key=lambda x: -x["fala"])
    print(json.dumps({"grupos": out}, ensure_ascii=False))


def consentimento(args):
    """Áudio de autorização de quem não está no dn.os (17/10): o que foi dito (faster-whisper) e a assinatura da voz,
    para o serviço conferir que é a mesma pessoa da voz que está sendo cadastrada."""
    a = so_fala(ler(args.audio))
    fala = len(a) / TAXA
    if fala < 3: raise SystemExit(json.dumps({"erro": f"o áudio de autorização tem pouca fala ({fala:.1f} s): a pessoa precisa dizer a frase inteira"}))
    from faster_whisper import WhisperModel
    modelo = WhisperModel(args.modelo, device="cpu", compute_type="int8", cpu_threads=2)
    bruto = ler(args.audio)
    segs, _ = modelo.transcribe(bruto, language="pt", vad_filter=True, condition_on_previous_text=False)
    texto = " ".join(x.text.strip() for x in segs).strip()
    print(json.dumps({"texto": texto, "fala": round(fala, 1), "vetor": [round(float(x), 5) for x in vetor(extrator(), a)]}, ensure_ascii=False))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    s1 = sub.add_parser("assinatura"); s1.add_argument("--audio", required=True); s1.add_argument("--de", type=float); s1.add_argument("--ate", type=float)
    s2 = sub.add_parser("identificar"); s2.add_argument("--audio", required=True); s2.add_argument("--palavras", required=True); s2.add_argument("--vozes", required=True)
    s4 = sub.add_parser("consentimento"); s4.add_argument("--audio", required=True); s4.add_argument("--modelo", default="small")
    s3 = sub.add_parser("grupos"); s3.add_argument("--audio", required=True); s3.add_argument("--vozes"); s3.add_argument("--ate", type=float, default=300)
    args = ap.parse_args()
    try:
        {"assinatura": assinatura, "identificar": identificar, "grupos": grupos, "consentimento": consentimento}[args.cmd](args)
    except subprocess.CalledProcessError as e:
        print(json.dumps({"erro": f"não consegui ler o áudio: {e.stderr.decode(errors='ignore')[-200:]}"})); sys.exit(1)
