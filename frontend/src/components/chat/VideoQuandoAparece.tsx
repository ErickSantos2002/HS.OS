/** Vídeo de mensagem que só carrega quando chega perto da tela: uma conversa com
    vários cartões pedia o começo de todos ao mesmo tempo e travava ao abrir. */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type VideoHTMLAttributes } from "react";

export const VideoQuandoAparece = forwardRef<HTMLVideoElement, VideoHTMLAttributes<HTMLVideoElement>>(function VideoQuandoAparece(props, ref) {
  const el = useRef<HTMLVideoElement>(null);
  useImperativeHandle(ref, () => el.current!, []);
  const [perto, setPerto] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const v = el.current;
    if (perto || !v) return;
    const ob = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setPerto(true); ob.disconnect(); } }, { rootMargin: "300px" });
    ob.observe(v);
    return () => ob.disconnect();
  }, [perto]);
  return <video ref={el} {...props} preload={perto ? (props.preload ?? "metadata") : "none"} />;
});
