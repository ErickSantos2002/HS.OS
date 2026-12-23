/* Cena animada livre ("motion", 06/10): a Cora (ou quem edita) escreve a cena em HTML + uma função
   desenhar(t, dur), e o dn.estudio mostra na prévia e grava quadro a quadro no vídeo final, como os
   outros efeitos. O código roda num iframe em sandbox (origem opaca): é escrito por um agente e não pode
   ver a sessão do dn.os. A conversa com o iframe é por postMessage; no motor, cada quadro espera o
   iframe dizer que desenhou antes da captura (esperarMotion).

   Contrato da cena (o que o agente escreve):
     - HTML + <style> + <script>, num quadro de 1080×1920 px (fundo transparente se não pintar nada);
     - function montar(c)      — opcional, uma vez: c = valores dos campos (texto, cor, midia → endereço);
     - function desenhar(t, dur) — a cada quadro: t = segundos desde o início da cena, dur = duração.
     - Só o tempo manda: nada de animação CSS, setTimeout ou relógio (o motor desliga animation/transition).
     - Ajudas prontas: entre(t,a,b) 0→1 entre a e b, suave (sai rápido), vai (entra e sai), mola, cl,
       saida(t,dur) (1 → 0 nos últimos 0,6 s) e caber(el, largura) (diminui a letra até caber).
     - Biblioteca de movimento em mov.* (10/10): curvas sem quique, tempos-chave, escalonamento, máscara, câmera. */

import { fontesDoGoogle } from "./presets";

export type TipoDeCampoMotion = "texto" | "cor" | "midia";
export interface CampoMotion { chave: string; rotulo: string; tipo: TipoDeCampoMotion; valor: string }
export interface ModeloDeMotion { id: string; nome: string; descricao: string; duracao: number; campos: CampoMotion[]; codigo: string;
  /** fundo transparente, por cima do vídeo: a cena inteira se move e muda de tamanho (07/10) */
  porCima?: boolean }

const LOGO_DNIA = "data:image/png;base64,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";
const FONTES_DO_MOTION = "https://fonts.googleapis.com/css2?family=Rajdhani:wght@500;600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Playfair+Display:ital,wght@1,600;1,700&family=Sora:wght@600;700;800"
  + "&family=Archivo+Black&family=Instrument+Serif:ital@0;1&family=Plus+Jakarta+Sans:wght@700;800&family=Mrs+Saint+Delafield&display=block";

/* Biblioteca de movimento (10/10, a partir do estudo do prompt-motion.com): o que separa motion profissional de
   genérico são curvas sem quique no texto, máscara em vez de fade, escalonamento e uma câmera que respira. Tudo é
   função do tempo (o motor grava quadro a quadro). Fica num nome só (mov) para não colidir com variáveis das cenas
   que a Cora já escreveu (um "let palavras" daria erro com uma função global de mesmo nome). */
const BIBLIOTECA_DE_MOVIMENTO = `
var mov=(function(){
function mix(a,b,p){return a+(b-a)*p}
function rapido(x){x=cl(x);return x===1?1:1-Math.pow(2,-10*x)}
function firme(x){x=cl(x);return 1-Math.pow(1-x,5)}
function assenta(t,a,d){var x=(t-a)/(d||0.6);if(x<=0)return 0;var w=7*x;return Math.min(1,1-(1+w)*Math.exp(-w))}
function quique(t,a,d){var x=(t-a)/(d||0.7);if(x<=0)return 0;if(x>=1.6)return 1;return 1-Math.exp(-6*x)*Math.cos(9*x)}
function kf(t,pts,curva){curva=curva||vai;if(t<=pts[0][0])return pts[0][1];for(var i=1;i<pts.length;i++){var a=pts[i-1],b=pts[i];if(t<=b[0]){var p=curva((t-a[0])/((b[0]-a[0])||1));if(typeof a[1]==="number")return mix(a[1],b[1],p);return a[1].map(function(v,j){return mix(v,b[1][j],p)})}}return pts[pts.length-1][1]}
function cada(t,i,inicio,passo,dur){return cl((t-inicio-i*passo)/(dur||0.5))}
function semente(n){var s=(n|0)||1;return function(){s=(s*1664525+1013904223)>>>0;return s/4294967296}}
function deriva(t,amp,s){s=s||1;return amp*(Math.sin(t*0.9+s*1.7)*0.6+Math.sin(t*2.1+s*4.3)*0.4)}
function por(el,o){if(!el)return;var tr="";if(o.x||o.y)tr+="translate("+(o.x||0)+"px,"+(o.y||0)+"px) ";if(o.s!=null&&o.s!==1)tr+="scale("+o.s+") ";if(o.r)tr+="rotate("+o.r+"deg) ";el.style.transform=tr;if(o.o!=null)el.style.opacity=o.o}
function subir(el,p,dist){el.style.transform="translateY("+((1-p)*(dist==null?110:dist))+"%)"}
function mascara(el,p,lado){var r=(1-cl(p))*100;var v=lado==="esquerda"?"0 0 0 "+r+"%":lado==="cima"?r+"% 0 0 0":lado==="baixo"?"0 0 "+r+"% 0":"0 "+r+"% 0 0";el.style.clipPath="inset("+v+")"}
function inundar(el,p,x,y){el.style.clipPath="circle("+(cl(p)*150)+"% at "+(x==null?50:x)+"% "+(y==null?50:y)+"%)"}
function digitar(txt,p){var a=Array.from(String(txt));return a.slice(0,Math.round(cl(p)*a.length)).join("")}
function contar(de,ate,p,casas){var v=mix(de,ate,cl(p));return v.toLocaleString("pt-BR",{minimumFractionDigits:casas||0,maximumFractionDigits:casas||0})}
function palavras(el,txt){el.innerHTML="";var fora=[];String(txt).split(" ").forEach(function(w){if(!w)return;var c=document.createElement("span");c.style.cssText="display:inline-block;overflow:hidden;vertical-align:top;padding:0 .04em .12em;margin-bottom:-.12em;position:relative";var d=document.createElement("span");d.style.cssText="display:inline-block;position:relative";d.textContent=w;c.appendChild(d);el.appendChild(c);el.appendChild(document.createTextNode(" "));fora.push(d)});return fora}
function camera(el,t,dur,zoom){var p=cl(t/(dur||1));el.style.transformOrigin="50% 45%";el.style.transform="scale("+(1+(zoom==null?0.06:zoom)*vai(p))+") translate("+deriva(t,3,2)+"px,"+deriva(t,2,5)+"px)"}
function corEntre(a,b,p){function h(c){c=String(c).replace("#","");if(c.length===3)c=c.split("").map(function(x){return x+x}).join("");return [0,2,4].map(function(i){return parseInt(c.substr(i,2),16)})}var x=h(a),y=h(b);return "rgb("+x.map(function(v,i){return Math.round(mix(v,y[i],cl(p)))}).join(",")+")"}
// --- peças de cinema (28/10, etapa 1 do motion de marca). Tudo calculado por t: o final bate com a prévia.
// caixa de um elemento no palco, sem as transformações (mede uma vez, antes de mexer)
// medida zerada (cena montada antes de a tela ter tamanho, como no motor) não fica guardada: mede de novo depois
function caixa(el,raiz){if(el.__cx&&el.__cx.w>0)return el.__cx;var x=0,y=0,n=el;while(n&&n!==raiz){x+=n.offsetLeft||0;y+=n.offsetTop||0;n=n.offsetParent}el.__cx={x:x,y:y,w:el.offsetWidth,h:el.offsetHeight,cx:x+el.offsetWidth/2,cy:y+el.offsetHeight/2};return el.__cx}
// câmera com profundidade: camadas com data-z (0 = plano da tela, positivo = longe, negativo = perto). A câmera
// anda por pontos-chave [[t,{x,y,zoom,foco}]] (zoom = quanto ela avança, em px; foco = a camada nítida, padrão 0); cada camada anda na proporção da
// distância (paralaxe), desfoca longe do foco e ganha rastro quando a câmera corre. Anime o conteúdo DENTRO da camada.
function profundidade(raiz,opc){opc=opc||{};var F=opc.focal||700,W=raiz.offsetWidth||360,H=raiz.offsetHeight||640,C={x:W/2,y:H/2};
var els=[].slice.call(raiz.querySelectorAll("[data-z]"));els.forEach(function(e){caixa(e,raiz);e.style.transformOrigin="50% 50%"});
// data-inteiro (28/10): o que a câmera nunca pode cortar (o herói, o texto para ler). A câmera limita a aproximação e o
// deslocamento para ele caber inteiro, com margem — mesmo que as chaves peçam mais (o quadro "torto" da versão 3).
var M=opc.margem==null?14:opc.margem,inteiros=[].slice.call(raiz.querySelectorAll("[data-inteiro]")).map(function(e){var cam=e.closest("[data-z]");return {e:e,z:cam?parseFloat(cam.getAttribute("data-z"))||0:0}});
function travar(a,dx,dy){W=raiz.offsetWidth||W;H=raiz.offsetHeight||H;C={x:W/2,y:H/2};inteiros.forEach(function(i){var c=caixa(i.e,raiz);if(!c.w)return;var kmax=Math.min((W-2*M)/Math.max(c.w,1),(H-2*M)/Math.max(c.h,1));if(kmax>0){var zmax=F+i.z-F/kmax;if(a.zoom>zmax)a.zoom=zmax}var k=F/Math.max(20,F+i.z-a.zoom);
var xmin=c.x+c.w-C.x-dx-(W-M-C.x)/k,xmax=c.x-C.x-dx-(M-C.x)/k;if(xmin<=xmax)a.x=Math.max(xmin,Math.min(xmax,a.x));
var ymin=c.y+c.h-C.y-dy-(H-M-C.y)/k,ymax=c.y-C.y-dy-(M-C.y)/k;if(ymin<=ymax)a.y=Math.max(ymin,Math.min(ymax,a.y))});return a}
function pos(t,ch){if(!ch||!ch.length)return {x:0,y:0,zoom:0,foco:0};var r={},ks=["x","y","zoom","foco"];ks.forEach(function(k){var pts=[],ult=0;ch.forEach(function(c){var v=c[1][k];if(v==null)v=ult;ult=v;pts.push([c[0],v])});r[k]=kf(t,pts)});return r}
return {em:function(t,ch){var dx=deriva(t,opc.deriva==null?2:opc.deriva,3),dy=deriva(t,(opc.deriva==null?2:opc.deriva)*0.7,7),dx0=deriva(t-1/30,opc.deriva==null?2:opc.deriva,3),dy0=deriva(t-1/30,(opc.deriva==null?2:opc.deriva)*0.7,7);var a=travar(pos(t,ch),dx,dy),b=travar(pos(t-1/30,ch),dx0,dy0);
var vel=Math.sqrt(Math.pow(a.x-b.x,2)+Math.pow(a.y-b.y,2))+Math.abs(a.zoom-b.zoom)*0.6;
els.forEach(function(e){var z=parseFloat(e.getAttribute("data-z"))||0,d=F+z-a.zoom;if(d<=20){e.style.opacity=0;return}e.style.opacity="";var k=F/d,c=caixa(e,raiz);
var nx=C.x+(c.cx-C.x-a.x-dx)*k,ny=C.y+(c.cy-C.y-a.y-dy)*k;var foco=Math.abs(z-a.foco)/F*(opc.desfoque==null?5:opc.desfoque),rastro=Math.min(6,vel*0.12)*k;var bl=Math.min(14,foco+rastro);
e.style.transform="translate("+(nx-c.cx).toFixed(2)+"px,"+(ny-c.cy).toFixed(2)+"px) scale("+k.toFixed(4)+")";e.style.filter=bl>0.25?"blur("+bl.toFixed(2)+"px)":""});return a}}}
// golpe de abertura: o elemento vem de longe e BATE no lugar em "em" (segundos), com tremor no palco, faíscas,
// anéis e clarão. opc: {cor, chegada (s, padrão 0.35), faiscas (padrão 22), aneis (padrão 3), clarao (sim por padrão), tremor (px, padrão 9)}
function golpe(el,palco,t,em,opc){opc=opc||{};var cor=opc.cor||"#3D61FF",cheg=opc.chegada||0.35,c=caixa(el,palco);
if(!el.__golpe){var g=document.createElement("div");g.style.cssText="position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;overflow:visible;z-index:5";palco.appendChild(g);
var r=semente(opc.semente||7),fa=[],an=[];for(var i=0;i<(opc.faiscas==null?28:opc.faiscas);i++){var f=document.createElement("i");var ang=r()*Math.PI*2,len=14+r()*34,dist=70+r()*190;f.style.cssText="position:absolute;display:block;width:3px;height:"+len+"px;border-radius:2px;background:linear-gradient("+cor+",#fff);left:"+c.cx+"px;top:"+c.cy+"px;transform-origin:50% 0;opacity:0";g.appendChild(f);fa.push({el:f,ang:ang,dist:dist,atraso:r()*0.06})}
for(var j=0;j<(opc.aneis==null?3:opc.aneis);j++){var a=document.createElement("i");a.style.cssText="position:absolute;display:block;border:2px solid "+cor+";border-radius:50%;width:40px;height:40px;left:"+(c.cx-20)+"px;top:"+(c.cy-20)+"px;opacity:0;box-shadow:0 0 12px "+cor;g.appendChild(a);an.push({el:a,atraso:j*0.09})}
var cl2=document.createElement("i");cl2.style.cssText="position:absolute;display:block;left:-10%;top:-10%;width:120%;height:120%;background:radial-gradient(circle at "+c.cx+"px "+c.cy+"px,#fff,"+cor+" 30%,transparent 70%);opacity:0;mix-blend-mode:screen";g.appendChild(cl2);el.__golpe={fa:fa,an:an,cl:cl2}}
var G=el.__golpe,ant=cl((t-(em-cheg))/cheg),dep=t-em;
var esc=dep<0?mix(0.04,1,Math.pow(ant,2.2)):1+0.14*Math.exp(-9*dep)*Math.cos(18*dep);el.style.transformOrigin="50% 50%";el.style.transform="scale("+esc.toFixed(4)+")";el.style.opacity=t<em-cheg?0:1;el.style.filter=dep<0?"blur("+((1-ant)*6).toFixed(2)+"px)":"";
var tr=dep>0?(opc.tremor==null?9:opc.tremor)*Math.exp(-11*dep):0,s1=semente(Math.floor(t*60)+3);if(palco.__mq!==t)palco.style.transform=tr>0.2?"translate("+((s1()-0.5)*2*tr).toFixed(2)+"px,"+((s1()-0.5)*2*tr).toFixed(2)+"px)":"";
G.fa.forEach(function(f){var p=cl((dep-f.atraso)/0.55);if(dep<f.atraso||p>=1){f.el.style.opacity=0;return}var d=f.dist*firme(p);f.el.style.opacity=(1-p).toFixed(3);f.el.style.transform="translate("+(Math.cos(f.ang)*d).toFixed(1)+"px,"+(Math.sin(f.ang)*d).toFixed(1)+"px) rotate("+(f.ang*180/Math.PI-90).toFixed(1)+"deg)"});
G.an.forEach(function(a){var p=cl((dep-a.atraso)/0.7);if(dep<a.atraso||p>=1){a.el.style.opacity=0;return}a.el.style.opacity=((1-p)*0.9).toFixed(3);a.el.style.transform="scale("+(1+firme(p)*9).toFixed(3)+")"});
G.cl.style.opacity=opc.clarao===false?0:(dep>=0?Math.max(0,0.85*Math.exp(-7*dep)):0).toFixed(3);return dep}
// mergulho: a câmera entra no elemento até ele encher a tela (de "inicio" por "dur" s) — a troca de cena por dentro
// dele. palco = um invólucro DENTRO do #palco (o #palco já tem a escala 3×); a posição do elemento é medida na tela a
// cada quadro, então vale com a câmera andando. opc.cor = a cor que fica na tela no fim (o fundo da cena seguinte).
function mergulho(el,palco,t,inicio,dur,opc){opc=opc||{};var W=palco.offsetWidth||360,H=palco.offsetHeight||640,d=dur||0.6,p=cl((t-inicio)/d),fim=inicio+d+(opc.segura==null?0.04:opc.segura);
// terminado o mergulho, a câmera solta (29/10): numa cena com várias partes o resto aparece; antes ela ficava dentro do
// elemento até o fim e a tela coberta escondia a frase e o logo. Vários mergulhos no mesmo invólucro: quem está ativo
// neste quadro manda (os parados não mexem).
if(p<=0||t>=fim){if(palco.__mq!==t){palco.style.transform="";palco.style.filter="";if(palco.__veu)palco.__veu.style.opacity=0}return t>=fim?1:0}
palco.__mq=t;palco.style.transform="";palco.style.filter="";var pr=palco.getBoundingClientRect(),er=el.getBoundingClientRect(),esc=pr.width/W||1;var c={cx:(er.left-pr.left+er.width/2)/esc,cy:(er.top-pr.top+er.height/2)/esc,w:er.width/esc,h:er.height/esc};
var kmax=Math.max(W/Math.max(c.w,1),H/Math.max(c.h,1))*(opc.alem||1.25),q=Math.pow(p,2.6),k=mix(1,kmax,q);
palco.style.transformOrigin=c.cx+"px "+c.cy+"px";palco.style.transform="translate("+((W/2-c.cx)*q).toFixed(2)+"px,"+((H/2-c.cy)*q).toFixed(2)+"px) scale("+k.toFixed(4)+")";palco.style.filter=p>0.55?"blur("+((p-0.55)*10).toFixed(2)+"px)":"";
if(opc.cor){if(!palco.__veu){var v=document.createElement("i");v.style.cssText="position:absolute;display:block;left:-200%;top:-200%;width:500%;height:500%;pointer-events:none;z-index:9";palco.appendChild(v);palco.__veu=v}palco.__veu.style.background=opc.cor;palco.__veu.style.opacity=cl((p-0.7)/0.3).toFixed(3)}return p}
// --- matéria e multidões (29/10, etapa 3 do motion de marca)
function rgba(hex,a){var c=String(hex||"#3D61FF").replace("#","");if(c.length===3)c=c.split("").map(function(x){return x+x}).join("");return "rgba("+parseInt(c.substr(0,2),16)+","+parseInt(c.substr(2,2),16)+","+parseInt(c.substr(4,2),16)+","+a+")"}
function relativo(el){if(getComputedStyle(el).position==="static")el.style.position="relative"}
// vidro: card translúcido com borda clara, luz por cima e sombra macia (chame uma vez, em montar)
function vidro(el,opc){opc=opc||{};var cor=opc.cor||"#3D61FF";relativo(el);el.style.overflow="hidden";if(!el.style.borderRadius)el.style.borderRadius="18px";
el.style.background="linear-gradient(160deg,rgba(255,255,255,.16),rgba(255,255,255,.05) 42%,rgba(255,255,255,.02))";el.style.border="1px solid rgba(255,255,255,.24)";
el.style.boxShadow="inset 0 1px 0 rgba(255,255,255,.4),inset 0 -14px 28px rgba(0,0,0,.28),0 18px 50px rgba(0,0,0,.55),0 0 42px "+rgba(cor,0.2);el.style.backdropFilter="blur(14px) saturate(140%)";el.style.webkitBackdropFilter="blur(14px) saturate(140%)"}
// bisel: borda com volume (luz em cima, sombra embaixo) por dentro do elemento (chame uma vez, em montar)
function bisel(el,opc){opc=opc||{};var a=opc.forca==null?1:opc.forca;var b="inset 0 2px 0 rgba(255,255,255,"+(0.3*a)+"),inset 0 -3px 0 rgba(0,0,0,"+(0.38*a)+"),inset 2px 0 0 rgba(255,255,255,"+(0.08*a)+")";el.style.boxShadow=el.style.boxShadow?el.style.boxShadow+","+b:b}
// reflexo: uma faixa de luz atravessa o elemento (de "inicio" por "dur" s)
function reflexo(el,t,inicio,dur,opc){opc=opc||{};if(!el.__reflexo){var f=document.createElement("i");f.style.cssText="position:absolute;top:-60%;left:-50%;width:38%;height:220%;pointer-events:none;background:linear-gradient(90deg,transparent,rgba(255,255,255,"+(opc.forca==null?0.38:opc.forca)+"),transparent);transform:rotate(18deg);mix-blend-mode:screen;opacity:0;z-index:3";relativo(el);el.style.overflow="hidden";el.appendChild(f);el.__reflexo=f}
var p=cl((t-inicio)/(dur||0.9)),g=el.__reflexo;g.style.opacity=p>0&&p<1?1:0;g.style.left=(-50+vai(p)*170).toFixed(2)+"%";return p}
// grão de filme por cima de tudo, diferente a cada quadro (chame em desenhar)
function grao(raiz,t,opc){opc=opc||{};if(!raiz.__grao){var c0=document.createElement("canvas");c0.width=180;c0.height=320;c0.style.cssText="position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:50;mix-blend-mode:overlay;opacity:"+(opc.forca==null?0.12:opc.forca);raiz.appendChild(c0);raiz.__grao=c0}
var c=raiz.__grao,g=c.getContext("2d"),r=semente(Math.floor(t*24)+11),img=g.createImageData(c.width,c.height),d=img.data;for(var i=0;i<d.length;i+=4){var v=(r()*255)|0;d[i]=v;d[i+1]=v;d[i+2]=v;d[i+3]=255}g.putImageData(img,0,0)}
// multidão: n partículas (pontos ou cartões) num canvas por cima do invólucro, mudando de forma pelo tempo.
// m = mov.multidao(raiz, {n, tipo: "ponto"|"cartao", cor, cores:[...], tamanho, semente, imagens:[endereços]})
// m.em(t, [[0,"nuvem"], [1.5,{forma:"grade",colunas:15}], [3,{forma:"ponto",x:180,y:320}]]) — cada chave é quando a
// troca COMEÇA; formas: nuvem, grade, anel (raio, giro), ponto (x, y), fora (saem pelas bordas). Cada partícula sai
// com um atraso sorteado (opc.espalha, padrão 0.35 s) e a troca leva opc.duracao (padrão 0.8 s): a onda de mil telas.
function multidao(raiz,opc){opc=opc||{};var n=Math.max(1,Math.min(1500,opc.n||300)),W=raiz.offsetWidth||360,H=raiz.offsetHeight||640,ES=opc.escala||3;
var cv=document.createElement("canvas");cv.width=W*ES;cv.height=H*ES;cv.style.cssText="position:absolute;left:0;top:0;width:"+W+"px;height:"+H+"px;pointer-events:none;z-index:"+(opc.camada==null?4:opc.camada);raiz.appendChild(cv);var g=cv.getContext("2d");
var r=semente(opc.semente||5),ps=[];for(var i=0;i<n;i++)ps.push({bx:r()*1.2-0.1,by:r()*1.2-0.1,atraso:r(),ang:r()*Math.PI*2,s:0.6+r()*0.8,k:i});
var cores=opc.cores&&opc.cores.length?opc.cores:[opc.cor||"#3D61FF"],tam=opc.tamanho||(opc.tipo==="cartao"?16:3);
var imgs=(opc.imagens||[]).slice(0,40).map(function(u){var im=document.createElement("img");im.src=u;im.style.cssText="position:absolute;width:1px;height:1px;opacity:0;pointer-events:none";raiz.appendChild(im);return im});
function forma(f,p,t){var nome=typeof f==="string"?f:(f&&f.forma)||"nuvem",o=typeof f==="string"?{}:f||{};
if(nome==="grade"){var cols=o.colunas||Math.ceil(Math.sqrt(n*W/H)),rows=Math.ceil(n/cols),cw=W/cols,ch=o.altura||cw*(opc.tipo==="cartao"?0.62:1);return {x:(p.k%cols+0.5)*cw,y:H/2+(Math.floor(p.k/cols)-rows/2+0.5)*ch,a:1,e:o.escala||1}}
if(nome==="anel"){var R=o.raio||W*0.38,an=p.k/n*Math.PI*2+t*(o.giro==null?0.25:o.giro);return {x:(o.x==null?W/2:o.x)+Math.cos(an)*R*(0.92+p.s*0.1),y:(o.y==null?H/2:o.y)+Math.sin(an)*R*(0.92+p.s*0.1),a:1,e:o.escala||1}}
if(nome==="ponto")return {x:(o.x==null?W/2:o.x)+Math.cos(p.ang)*2,y:(o.y==null?H/2:o.y)+Math.sin(p.ang)*2,a:o.alfa==null?1:o.alfa,e:o.escala==null?0.25:o.escala};
if(nome==="fora"){var D=Math.max(W,H)*1.1;return {x:W/2+Math.cos(p.ang)*D,y:H/2+Math.sin(p.ang)*D,a:0.6,e:1}}
return {x:p.bx*W+deriva(t,6,p.k),y:p.by*H+deriva(t,6,p.k+50),a:o.alfa==null?0.85:o.alfa,e:p.s}}
function medir(){var w=raiz.offsetWidth,h=raiz.offsetHeight;if(w&&h&&(w!==W||h!==H)){W=w;H=h;cv.width=W*ES;cv.height=H*ES;cv.style.width=W+"px";cv.style.height=H+"px"}}
return {em:function(t,ch){medir();g.setTransform(ES,0,0,ES,0,0);g.clearRect(0,0,W,H);if(!ch||!ch.length)return;var j=0;for(var q=0;q<ch.length;q++)if(ch[q][0]<=t)j=q;
var atual=ch[j],ant=j>0?ch[j-1]:null,esp=opc.espalha==null?0.35:opc.espalha,dur=opc.duracao||0.8;
for(var i=0;i<n;i++){var p=ps[i],b=forma(atual[1],p,t),pos=b;if(ant&&t>=atual[0]){var a=forma(ant[1],p,t),pr=firme(cl((t-atual[0]-p.atraso*esp)/dur));pos={x:mix(a.x,b.x,pr),y:mix(a.y,b.y,pr),a:mix(a.a,b.a,pr),e:mix(a.e,b.e,pr)}}else if(t<atual[0])pos=forma(atual[1],p,t);
var cor=cores[i%cores.length],sz=tam*pos.e;if(pos.a<=0.01||sz<=0.05)continue;g.globalAlpha=pos.a;
if(opc.tipo==="cartao"){var w=sz*1.6,h=sz,im=imgs.length?imgs[i%imgs.length]:null;g.fillStyle=rgba(cor,0.9);g.beginPath();if(g.roundRect)g.roundRect(pos.x-w/2,pos.y-h/2,w,h,Math.min(3,h/4));else g.rect(pos.x-w/2,pos.y-h/2,w,h);g.fill();
if(im&&im.complete&&im.naturalWidth){g.save();g.clip();g.drawImage(im,pos.x-w/2,pos.y-h/2,w,h);g.restore()}}
else{g.fillStyle=cor;g.shadowColor=cor;g.shadowBlur=sz*3;g.beginPath();g.arc(pos.x,pos.y,sz/2,0,Math.PI*2);g.fill();g.shadowBlur=0}}g.globalAlpha=1}}}
return {mix:mix,rapido:rapido,firme:firme,assenta:assenta,quique:quique,kf:kf,cada:cada,semente:semente,deriva:deriva,por:por,subir:subir,mascara:mascara,inundar:inundar,digitar:digitar,contar:contar,palavras:palavras,camera:camera,corEntre:corEntre,caixa:caixa,profundidade:profundidade,golpe:golpe,mergulho:mergulho,vidro:vidro,bisel:bisel,reflexo:reflexo,grao:grao,multidao:multidao};
})();
`;

// ajudas que toda cena recebe (iguais às da skill)
const AJUDAS = `
function cl(x){return Math.max(0,Math.min(1,x))}
function entre(t,a,b){return cl((t-a)/(b-a))}
function suave(x){x=cl(x);return 1-Math.pow(1-x,3)}
function vai(x){x=cl(x);return x*x*(3-2*x)}
function mola(x){x=cl(x);if(x===0||x===1)return x;var c1=1.70158,c3=c1+1;return 1+c3*Math.pow(x-1,3)+c1*Math.pow(x-1,2)}
function saida(t,dur){return 1-vai(entre(t,dur-0.65,dur-0.1))}
var MINDS_DNIA={lia:"#3D61FF",milo:"#2DD4BF",kira:"#FF4FA0",sigma:"#F5A524",rock:"#F04438",radar:"#7C6BFF",malu:"#22D3EE",cora:"#FF6B4A"};
function idDoMind(nome){var k=String(nome||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();return MINDS_DNIA[k]?k:""}
// mind oficial: SEMPRE a imagem oficial dele (fundo transparente), seja qual for a foto do campo (12/10, regra
// do Rodrigo). A foto do campo só vale para quem não é um dos 8 minds.
// A imagem vem do dn.os DESTA instalação (24/10): no remix do cliente não pode vir de dnos.dnia.ai.
// No navegador é a própria origem; no motor da VPS, window.__dnosEndereco (o endereço do dn.os).
function enderecoDoDnos(){try{var e=window.__dnosEndereco||(/^https?:/.test(location.origin)?location.origin:"");return String(e||"").replace(/[/]$/,"")}catch(x){return ""}}
function fotoDoMind(nome,foto){var id=idDoMind(nome),base=enderecoDoDnos();return id&&base?base+"/minds/"+id+".png":(foto||"")}
// cor oficial do mind quando a cena ficou com a cor padrão do modelo
function corDoMind(nome,cor,padrao){var id=idDoMind(nome);return id&&(!cor||String(cor).toLowerCase()===String(padrao).toLowerCase())?MINDS_DNIA[id]:(cor||padrao)}
` + BIBLIOTECA_DE_MOVIMENTO + `
var __caber=[];function caber(el,largura,denovo){var item=__caber.find(function(x){return x[0]===el});if(!item){item=[el,largura,false];__caber.push(item);el.__fonte=getComputedStyle(el).fontSize}else item[1]=largura;if(denovo)el.style.fontSize=el.__fonte;if(item&&el.getBoundingClientRect().width>0)item[2]=true;var s=parseFloat(getComputedStyle(el).fontSize);var k=el.offsetWidth?el.getBoundingClientRect().width/el.offsetWidth:1;function w(){var r=document.createRange();r.selectNodeContents(el);return r.getBoundingClientRect().width/(k||1)}while(w()>largura&&s>8){s-=1;el.style.fontSize=s+"px"}}
`;

// a ponte: recebe "desenhar t" do editor/motor e responde quando o quadro está pintado.
// Partes (07/10): todo elemento com data-parte="nome" pode ser arrastado no editor; o deslocamento
// (frações do quadro, em window.PARTES) vai na propriedade CSS translate, que soma com o transform da animação.
const PONTE = `
(function(){
  var pai=parent, PARTES=window.PARTES||{}, ultimo="", vivo=null, QW=(window.FORMATO||{}).w||1080, QH=(window.FORMATO||{}).h||1920;
  function avisa(m){m.motion=1;pai.postMessage(m,"*")}
  // a escala do pai só se mede com a cena visível (escondida, tudo mede 0): refeito a cada quadro
  function aplicarPartes(){
    [].forEach.call(document.querySelectorAll("[data-parte]"),function(el){
      var n=el.getAttribute("data-parte"),o=PARTES[n]||[0,0],dx=o[0],dy=o[1];
      if(vivo&&vivo.nome===n){dx+=vivo.dx;dy+=vivo.dy}
      if(!dx&&!dy){el.style.translate="";return}
      var p=el.parentElement,w=p?p.getBoundingClientRect().width:0;
      if(!w||!p.offsetWidth)return;
      var k=w/p.offsetWidth;
      el.style.translate=(dx*QW/k)+"px "+(dy*QH/k)+"px";
    });
  }
  function visivel(el){for(var n=el;n&&n!==document.body;n=n.parentElement){var o=n.style.opacity;if(o!==""&&Number(o)<0.05)return false}return true}
  function relatar(){
    var partes=[],x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
    function soma(b){if(b.width<2||b.height<2||(b.width>QW*0.95&&b.height>QH*0.95))return;x0=Math.min(x0,b.left);y0=Math.min(y0,b.top);x1=Math.max(x1,b.right);y1=Math.max(y1,b.bottom)}
    [].forEach.call(document.querySelectorAll("[data-parte]"),function(el){if(!visivel(el))return;var b=el.getBoundingClientRect();if(b.width<2||b.height<2)return;partes.push({nome:el.getAttribute("data-parte"),x:b.left/QW,y:b.top/QH,w:b.width/QW,h:b.height/QH})});
    [].forEach.call(document.querySelectorAll("body *"),function(el){if(el.tagName==="SCRIPT"||el.tagName==="STYLE"||!visivel(el))return;soma(el.getBoundingClientRect())});
    var caixa=x1>x0?{x:x0/QW,y:y0/QH,w:(x1-x0)/QW,h:(y1-y0)/QH}:null;
    var s=JSON.stringify([partes,caixa]);if(s!==ultimo){ultimo=s;avisa({tipo:"partes",partes:partes,caixa:caixa})}
  }
  // kit do vídeo (14/11): as letras de texto da cena viram a letra do kit (uma vez por elemento; refaz se a cena criar mais)
  var KIT=window.KIT||null, TROCA={"Rajdhani":1,"Inter":1,"Sora":1,"Archivo Black":1,"Plus Jakarta Sans":1}, vistos=0;
  function aplicarKit(){
    if(!KIT||!KIT.fonte)return;
    var els=document.body.getElementsByTagName("*");
    if(els.length===vistos)return;
    vistos=els.length;
    for(var i=0;i<els.length;i++){
      var el=els[i];if(el.__kit||el.tagName==="SCRIPT"||el.tagName==="STYLE")continue;el.__kit=1;
      var f=(getComputedStyle(el).fontFamily.split(",")[0]||"").trim().replace(/^["']|["']$/g,"");
      if(TROCA[f]&&f!==KIT.fonte)el.style.fontFamily='"'+KIT.fonte+'","'+f+'",system-ui,sans-serif';
    }
  }
  // conferência (14/11): o texto que está na tela agora — caixa (frações do quadro da cena), letra e cor de cada pedaço.
  // O motor pergunta duas vezes por segundo para achar texto em cima da legenda e contar as letras do vídeo.
  function textos(){
    var r=[],w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,null),no;
    while((no=w.nextNode())){
      var s=no.nodeValue;if(!s||!s.trim())continue;
      var el=no.parentElement;if(!el||el.tagName==="SCRIPT"||el.tagName==="STYLE")continue;
      var op=1;for(var n=el;n&&n!==document.documentElement;n=n.parentElement){var cs=getComputedStyle(n);if(cs.display==="none"||cs.visibility==="hidden"){op=0;break}op*=Number(cs.opacity)}
      if(op<0.15)continue;
      var rg=document.createRange();rg.selectNodeContents(no);var b=rg.getBoundingClientRect();
      if(b.width<2||b.height<2||b.right<0||b.bottom<0||b.left>QW||b.top>QH)continue;
      var e=getComputedStyle(el);
      r.push({x:b.left/QW,y:b.top/QH,w:b.width/QW,h:b.height/QH,f:e.fontFamily,c:e.color,s:s.trim().slice(0,40)});
      if(r.length>=40)break;
    }
    return r;
  }
  addEventListener("message",function(ev){
    var m=ev.data;if(!m||m.motion!==1)return;
    if(m.tipo==="medir"){var itens=[];try{itens=textos()}catch(e){}avisa({tipo:"textos",n:m.n,itens:itens});return}
    if(m.tipo==="arrastar"){vivo={nome:m.nome,dx:m.dx,dy:m.dy};aplicarPartes();relatar();return}
    if(m.tipo!=="desenhar")return;
    // cena montada escondida mede 0: o texto que não coube é medido de novo no 1º quadro visível
    try{if(typeof __caber!=="undefined")__caber.forEach(function(x){if(!x[2]&&x[0].isConnected)caber(x[0],x[1],true)})}catch(e){}
    try{if(typeof desenhar==="function")desenhar(m.t,m.dur)}catch(e){avisa({tipo:"erro",erro:String(e&&e.message||e)})}
    try{aplicarKit()}catch(e){}
    aplicarPartes();
    if(!window.__dnosMotor)relatar();
    requestAnimationFrame(function(){requestAnimationFrame(function(){avisa({tipo:"desenhou",n:m.n})})});
  });
  function iniciar(){
    try{if(typeof montar==="function")montar(window.CAMPOS||{})}catch(e){avisa({tipo:"erro",erro:String(e&&e.message||e)})}
    try{aplicarKit()}catch(e){}
    aplicarPartes();
    var fs=["700 40px Rajdhani","500 40px Rajdhani","400 40px Inter","600 40px Inter","italic 600 40px 'Playfair Display'","800 40px Sora","400 40px 'JetBrains Mono'","400 40px 'Archivo Black'","400 40px 'Instrument Serif'","italic 400 40px 'Instrument Serif'","800 40px 'Plus Jakarta Sans'","400 40px 'Mrs Saint Delafield'"];
    if(KIT&&KIT.fonte){fs.push("400 40px '"+KIT.fonte+"'");fs.push("700 40px '"+KIT.fonte+"'")}
    var esperas=fs.map(function(f){return document.fonts.load(f).catch(function(){})});
    esperas.push(document.fonts.ready);
    [].forEach.call(document.images,function(i){esperas.push(i.decode().catch(function(){}))});
    Promise.all(esperas).then(function(){
      // o texto foi medido com a fonte de reserva: com a fonte de verdade carregada, mede de novo (07/10: título saía da tela)
      try{if(typeof __caber!=="undefined")__caber.forEach(function(x){if(x[0].isConnected)caber(x[0],x[1],true)})}catch(e){}
      try{if(typeof montar==="function"&&window.__remontar){montar(window.CAMPOS||{});vistos=0;aplicarKit()}}catch(e){}avisa({tipo:"pronto"})});
  }
  if(document.readyState==="complete")iniciar();else addEventListener("load",iniciar);
})();
`;

/** O documento do iframe: fontes da marca, sem animação CSS, os valores dos campos e o código da cena. */
/** Cena que se adapta ao formato (12/10): quem lê FORMATO no código recebe o quadro na proporção do vídeo
    (1920×1080 no 16:9, 1080×1080 no 1:1…) em vez do vertical 1080×1920 cortado. */
export const cenaAdaptavel = (codigo: string) => /\bFORMATO\b/.test(codigo);
export function quadroDaCena(proporcao: number): { w: number; h: number } {
  return proporcao >= 1 ? { w: 1080, h: Math.round(1080 * proporcao) } : { w: Math.round(1080 / proporcao), h: 1080 };
}

/**
 * O endereço do dn.os de quem abre a cena (28/10). A cena roda num iframe isolado (sandbox, origem "null"), onde
 * location.origin não serve: sem isto, fotoDoMind ficava sem endereço e o avatar do mind saía vazio no editor
 * (no vídeo final aparecia, porque o motor da VPS tinha o endereço fixo).
 */
function enderecoParaACena(): string {
  try {
    const w = globalThis as unknown as { __dnosEndereco?: string; location?: { origin?: string } };
    const origem = String(w.location?.origin ?? "");
    return String(w.__dnosEndereco || (/^https?:/.test(origem) ? origem : "")).replace(/\/$/, "");
  } catch {
    return "";
  }
}

/** Kit do vídeo dentro da cena (14/11): KIT = {fonte, cor} e as variáveis CSS --kit-fonte e --kit-cor. A ponte troca
    sozinha as letras de texto da cena (Rajdhani, Inter, Sora, Archivo Black, Plus Jakarta Sans) pela letra do kit; a
    serifada em itálico e a de rótulo (mono) ficam, que são o contraste de propósito. */
export interface KitDaCena { fonte?: string; cor?: string }
export function documentoDaCena(codigo: string, valores: Record<string, string>, partes: Record<string, [number, number]> = {}, motor = false, quadro: { w: number; h: number } = { w: 1080, h: 1920 }, kit: KitDaCena | null = null): string {
  const kj = kit && (kit.fonte || kit.cor) ? JSON.stringify({ fonte: kit.fonte ?? "", cor: kit.cor ?? "" }).replace(/</g, "\\u003c") : "null";
  const cssDoKit = kit && (kit.fonte || kit.cor) ? `:root{${kit.fonte ? `--kit-fonte:"${kit.fonte.replace(/["\\<>]/g, "")}";` : ""}${kit.cor && /^#[0-9a-f]{3,8}$/i.test(kit.cor) ? `--kit-cor:${kit.cor};` : ""}}` : "";
  const json = JSON.stringify(valores).replace(/</g, "\\u003c");
  const pj = JSON.stringify(partes).replace(/</g, "\\u003c");
  const endereco = JSON.stringify(enderecoParaACena()).replace(/</g, "\\u003c");
  return `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${FONTES_DO_MOTION}">${kit?.fonte ? `<link rel="stylesheet" href="${fontesDoGoogle()}">` : ""}`
    + `<style>:root{color-scheme:normal}${cssDoKit}html,body{margin:0;width:${quadro.w}px;height:${quadro.h}px;overflow:hidden;background:transparent}`
    + `*,*::before,*::after{animation:none!important;transition:none!important;box-sizing:border-box}</style>`
    + `<script>window.FORMATO={w:${quadro.w},h:${quadro.h},orientacao:"${quadro.w > quadro.h * 1.15 ? "horizontal" : quadro.h > quadro.w * 1.15 ? "vertical" : "quadrado"}"};window.CAMPOS=${json};window.KIT=${kj};window.PARTES=${pj};window.__dnosEndereco=${endereco};${motor ? "window.__dnosMotor=true;" : ""}${AJUDAS}</script></head><body>${codigo}<script>${PONTE}</script></body></html>`;
}

// Palco que se adapta ao formato (12/10): #vert segura o layout; vertical 360×640, deitado 640×360 (CSS
// próprio em body.fmt-horizontal) e, nos outros formatos, o vertical encolhe e fica centrado. Ler FORMATO no código
// é o que faz o dn.estudio entregar o quadro na proporção do vídeo (cenaAdaptavel).
const PALCO_ADAPTAVEL = `#palco{position:absolute;left:0;top:0;width:360px;height:640px;transform:scale(3);transform-origin:0 0;overflow:hidden}
#palco *{position:absolute}
#vert{left:0;top:0;width:360px;height:640px;transform-origin:0 0}
body.fmt-horizontal #vert{width:640px;height:360px}`;
const PRELUDIO_ADAPTAVEL = `var F = window.FORMATO || { w: 1080, h: 1920, orientacao: "vertical" }, HORIZONTAL = F.orientacao === "horizontal";
(function () {
  var p = document.getElementById("palco"), v = document.getElementById("vert"), pw = F.w / 3, ph = F.h / 3;
  p.style.width = pw + "px"; p.style.height = ph + "px"; document.body.className = "fmt-" + F.orientacao;
  if (!HORIZONTAL) { var k = Math.min(pw / 360, ph / 640); if (Math.abs(k - 1) > 0.001) v.style.transform = "translate(" + (pw - 360 * k) / 2 + "px," + (ph - 640 * k) / 2 + "px) scale(" + k + ")"; }
})();
`;

// ---------- os modelos de partida (a skill ensina a partir deles; a Cora pode copiar e mudar)
// Todos desenham num palco de 360×640 ampliado 3× (fica nítido: é texto e vetor).
const PALCO = `#palco{position:absolute;left:0;top:0;width:360px;height:640px;transform:scale(3);transform-origin:0 0;overflow:hidden}
#palco *{position:absolute}`;

export const MODELOS_DE_MOTION: Record<string, ModeloDeMotion> = {
  abertura: {
    id: "abertura", nome: "Abertura com logo", duracao: 4.5,
    descricao: "Linha que se desenha, logo, nome subindo letra a letra, frase e selo. Primeiros segundos do vídeo.",
    campos: [
      { chave: "nome", rotulo: "Nome", tipo: "texto", valor: "CORA" },
      { chave: "frase", rotulo: "Frase", tipo: "texto", valor: "mind de Design e Vídeo" },
      { chave: "selo", rotulo: "Selo (número no começo conta)", tipo: "texto", valor: "8 minds no mesmo time" },
      { chave: "logo", rotulo: "Logo", tipo: "midia", valor: "" },
      { chave: "cor", rotulo: "Cor de destaque", tipo: "cor", valor: "#3D61FF" },
      { chave: "fundo", rotulo: "Fundo", tipo: "cor", valor: "#0A0A0A" },
    ],
    codigo: `<div id="palco"><div id="fundo"></div><div id="linha"></div><img id="logo" alt="" data-parte="logo"><div id="nome" data-parte="nome"></div><div id="frase" data-parte="frase"></div><div id="selo" data-parte="selo"></div></div>
<style>${PALCO}
#fundo{inset:0}
#linha{left:40px;top:300px;width:280px;height:3px;transform-origin:0 50%}
#logo{left:0;right:0;margin:auto;top:222px;height:24px;width:auto}
#nome{left:0;right:0;top:316px;display:flex;justify-content:center;gap:2px;font:700 96px/1 Rajdhani,sans-serif;color:#fff;white-space:nowrap}
#nome span{position:relative;display:inline-block}
#frase{left:20px;right:20px;top:428px;text-align:center;font:italic 600 22px 'Playfair Display',serif;color:#cfd6ff}
#selo{left:50%;top:484px;padding:8px 18px;border-radius:99px;font:500 14px Inter,sans-serif;color:#fff;white-space:nowrap}
</style>
<script>
var L, nomeEl, letras = [], selo, numero = 0, resto = "";
function montar(c) {
  document.getElementById("fundo").style.background = "radial-gradient(120% 70% at 50% 35%, " + c.cor + "33 0%, transparent 62%), " + c.fundo;
  document.getElementById("linha").style.background = c.cor;
  document.getElementById("logo").src = c.logo;
  nomeEl = document.getElementById("nome"); nomeEl.innerHTML = ""; letras = [];
  String(c.nome).split("").forEach(function (l) { var s = document.createElement("span"); s.textContent = l === " " ? "\\u00a0" : l; nomeEl.appendChild(s); letras.push(s); });
  caber(nomeEl, 330);
  document.getElementById("frase").textContent = c.frase;
  selo = document.getElementById("selo");
  selo.style.border = "1px solid " + c.cor + "88"; selo.style.background = c.cor + "22";
  var m = /^(\\d+)(.*)$/.exec(String(c.selo)); if (m) { numero = Number(m[1]); resto = m[2]; } else { numero = 0; resto = String(c.selo); }
  selo.style.display = c.selo ? "block" : "none";
  selo.textContent = String(c.selo); caber(selo, 300); // selo longo saía da tela (QA 07/10)
}
function desenhar(t, dur) {
  var s = saida(t, dur);
  var li = document.getElementById("linha");
  li.style.transform = "scaleX(" + suave(entre(t, 0.1, 0.8)) * (1 - vai(entre(t, 2.2, 2.7)) * 0.7) + ")"; li.style.opacity = s;
  var lg = suave(entre(t, 0.5, 1.1)), logo = document.getElementById("logo");
  logo.style.opacity = lg * s; logo.style.transform = "translateY(" + ((1 - lg) * 14 - (1 - s) * 30) + "px)";
  letras.forEach(function (e, i) { var p = suave(entre(t, 0.9 + i * 0.09, 1.45 + i * 0.09)); e.style.opacity = p * s; e.style.transform = "translateY(" + ((1 - p) * 70 - (1 - s) * 30) + "px)"; });
  var fr = suave(entre(t, 1.7, 2.3)), f = document.getElementById("frase");
  f.style.opacity = fr * s; f.style.transform = "translateY(" + (1 - fr) * 16 + "px)";
  var ch = mola(entre(t, 2.3, 2.9));
  selo.style.opacity = cl(ch) * s; selo.style.transform = "translateX(-50%) scale(" + (0.6 + ch * 0.4) + ")";
  selo.textContent = (numero ? Math.round(numero * suave(entre(t, 2.4, 3.3))) : "") + resto;
}
</script>`,
  },

  app: {
    id: "app", nome: "App em cena", duracao: 5.5,
    descricao: "Título, celular entrando em perspectiva e a conversa acontecendo até o botão. Para mostrar o produto funcionando.",
    campos: [
      { chave: "titulo", rotulo: "Título", tipo: "texto", valor: "Do bruto" },
      { chave: "destaque", rotulo: "Título em destaque", tipo: "texto", valor: "ao Reels." },
      { chave: "agente", rotulo: "Nome no app", tipo: "texto", valor: "Cora" },
      { chave: "pedido", rotulo: "Mensagem da pessoa", tipo: "texto", valor: "Cora, corta o vídeo de ontem pro Reels" },
      { chave: "resposta", rotulo: "Cartão de resposta", tipo: "texto", valor: "Montagem pronta · 44 s" },
      { chave: "botao", rotulo: "Botão", tipo: "texto", valor: "Aprovar corte" },
      { chave: "imagem", rotulo: "Imagem no cartão (print, capa)", tipo: "midia", valor: "" },
      { chave: "cor", rotulo: "Cor de destaque", tipo: "cor", valor: "#3D61FF" },
      { chave: "fundo", rotulo: "Fundo", tipo: "cor", valor: "#0A0A0A" },
    ],
    codigo: `<div id="palco"><div id="fundo"></div><div id="tit" data-parte="titulo"></div>
<div id="fone" data-parte="celular"><div id="topo"><i id="av"></i><b id="ag"></b></div><div id="b1"></div><div id="b2">Montando…</div>
<div id="card"><div id="capa"></div><b id="resp"></b><div id="trilho"><div id="barra"></div></div></div><div id="btn"></div></div></div>
<style>${PALCO}
#fundo{inset:0}
#palco{perspective:900px}
#tit{left:28px;right:28px;top:40px;font:700 38px/1 Rajdhani,sans-serif;color:#fff}
#tit br{position:static} /* WebKit: o <br> com position:absolute (regra #palco *) não quebrava a linha — "Do brutoao Reels" no app do Mac (10/10) */
#tit em{font-family:'Playfair Display',serif;font-style:italic;position:static}
#fone{left:70px;top:150px;width:220px;height:440px;border-radius:30px;background:#0f1117;border:6px solid #1d2130;box-shadow:0 30px 60px #0008;overflow:hidden}
#topo{left:0;right:0;top:0;height:46px;border-bottom:1px solid #1d2130;display:flex;align-items:center;gap:8px;padding:0 12px;font:600 12px Inter,sans-serif;color:#fff}
#topo *{position:static}
#av{width:22px;height:22px;border-radius:7px;background:linear-gradient(135deg,#ff7a59,#d9412b);display:inline-block}
#b1{right:10px;top:62px;max-width:160px;padding:8px 10px;border-radius:12px 12px 2px 12px;font:12px/1.35 Inter,sans-serif;color:#fff}
#b2{left:10px;top:122px;padding:8px 10px;border-radius:12px 12px 12px 2px;background:#1b1f2b;font:12px Inter,sans-serif;color:#cfd3dd}
#card{left:10px;right:10px;top:166px;border-radius:12px;background:#161a25;border:1px solid #262b3a;padding:10px;font:12px Inter,sans-serif;color:#fff}
#card>*{position:relative;display:block}
#capa{height:96px;border-radius:8px;margin-bottom:8px;background:linear-gradient(135deg,#2a3566,#121628) center/cover}
#trilho{margin-top:8px;height:4px;border-radius:4px;background:#262b3a}
#barra{height:4px;border-radius:4px;width:0}
#btn{left:10px;right:10px;top:338px;padding:10px 0;border-radius:10px;text-align:center;font:600 13px Inter,sans-serif;color:#fff}
</style>
<script>
function montar(c) {
  document.getElementById("fundo").style.background = "linear-gradient(180deg, transparent 0%," + c.cor + "30 100%), " + c.fundo;
  var tit = document.getElementById("tit"); tit.textContent = c.titulo; tit.appendChild(document.createElement("br"));
  var em = document.createElement("em"); em.textContent = c.destaque; em.style.color = c.cor; tit.appendChild(em);
  document.getElementById("ag").textContent = c.agente;
  var b1 = document.getElementById("b1"); b1.textContent = c.pedido; b1.style.background = c.cor;
  document.getElementById("resp").textContent = c.resposta;
  document.getElementById("barra").style.background = c.cor;
  var btn = document.getElementById("btn"); btn.textContent = c.botao; btn.style.background = c.cor;
  if (c.imagem) document.getElementById("capa").style.backgroundImage = "url('" + c.imagem + "')";
}
function desenhar(t, dur) {
  var s = saida(t, dur);
  var ti = suave(entre(t, 0.1, 0.7)), tit = document.getElementById("tit");
  tit.style.opacity = ti * s; tit.style.transform = "translateY(" + (1 - ti) * 24 + "px)";
  var f = suave(entre(t, 0.3, 1.3)), fone = document.getElementById("fone");
  fone.style.transform = "rotateY(" + (1 - f) * 28 + "deg) rotateX(" + (1 - f) * 8 + "deg) translateY(" + ((1 - f) * 80 - (1 - s) * 20) + "px)";
  fone.style.opacity = cl(f * 1.4) * s;
  var m1 = suave(entre(t, 1.3, 1.6)), b1 = document.getElementById("b1"); b1.style.opacity = m1; b1.style.transform = "translateY(" + (1 - m1) * 12 + "px)";
  var m2 = suave(entre(t, 1.9, 2.2)), b2 = document.getElementById("b2"); b2.style.opacity = m2 * (1 - entre(t, 2.9, 3.0)); b2.style.transform = "translateY(" + (1 - m2) * 12 + "px)";
  var m3 = suave(entre(t, 2.9, 3.3)), card = document.getElementById("card"); card.style.opacity = m3; card.style.transform = "translateY(" + (1 - m3) * -30 + "px)";
  document.getElementById("barra").style.width = suave(entre(t, 3.1, 4.0)) * 100 + "%";
  var m4 = mola(entre(t, 4.0, 4.45)), btn = document.getElementById("btn");
  btn.style.opacity = cl(m4); btn.style.transform = "scale(" + (0.7 + m4 * 0.3) * (1 + Math.sin(entre(t, 4.5, 5.2) * Math.PI) * 0.06) + ")";
}
</script>`,
  },

  tipografia: {
    id: "tipografia", nome: "Tipografia", duracao: 4.5,
    descricao: "Uma palavra grande, uma ponte em itálico, uma palavra riscada e a virada que bate na tela. Para a frase central.",
    campos: [
      { chave: "palavra", rotulo: "Palavra grande", tipo: "texto", valor: "IA" },
      { chave: "ponte", rotulo: "Ponte (itálico)", tipo: "texto", valor: "não é" },
      { chave: "riscada", rotulo: "Palavra riscada", tipo: "texto", valor: "ferramenta." },
      { chave: "virada", rotulo: "Virada", tipo: "texto", valor: "É TIME." },
      { chave: "cor", rotulo: "Cor da virada", tipo: "cor", valor: "#3D61FF" },
      { chave: "risco", rotulo: "Cor do risco", tipo: "cor", valor: "#E41A11" },
      { chave: "fundo", rotulo: "Fundo", tipo: "cor", valor: "#0A0A0A" },
    ],
    codigo: `<div id="palco"><div id="fundo"></div><div id="flash"></div><div id="w1" data-parte="palavra"></div><div id="w2" data-parte="ponte"></div><div id="w3" data-parte="riscada"><span id="w3t"></span><i id="risco"></i></div><div id="w4" data-parte="virada"></div></div>
<style>${PALCO}
#fundo,#flash{inset:0}
#w1{left:0;right:0;top:150px;text-align:center;font:700 170px/1 Rajdhani,sans-serif;color:#fff;white-space:nowrap}
#w2{left:0;right:0;top:318px;text-align:center;font:italic 600 34px 'Playfair Display',serif;color:#9aa3b8}
#w3{left:0;right:0;top:362px;text-align:center;font:700 54px/1 Rajdhani,sans-serif;color:#fff;white-space:nowrap}
#w3 span{position:relative;display:inline-block}
#risco{left:0;right:0;top:28px;height:5px;transform-origin:0 50%}
#w3t{}
#w4{left:0;right:0;top:450px;text-align:center;font:700 76px/1 Rajdhani,sans-serif;white-space:nowrap}
</style>
<script>
function montar(c) {
  document.getElementById("fundo").style.background = c.fundo;
  document.getElementById("flash").style.background = c.cor;
  var w1 = document.getElementById("w1"); w1.textContent = c.palavra; caber(w1, 340);
  document.getElementById("w2").textContent = c.ponte;
  var w3t = document.getElementById("w3t"); w3t.textContent = c.riscada;
  var r = document.getElementById("risco"); r.style.background = c.risco;
  w3t.appendChild(r); // o risco mede a palavra: vai para dentro dela antes de medir
  caber(document.getElementById("w3"), 330);
  var w4 = document.getElementById("w4"); w4.textContent = c.virada; w4.style.color = c.cor; caber(w4, 340);
}
function desenhar(t, dur) {
  var s = saida(t, dur);
  var a = entre(t, 0.15, 0.45), w1 = document.getElementById("w1");
  w1.style.opacity = cl(a * 3) * s * (1 - 0.65 * vai(entre(t, 2.7, 3.2))); w1.style.transform = "scale(" + (1.5 - suave(a) * 0.5) + ")";
  var b = suave(entre(t, 0.8, 1.1)), w2 = document.getElementById("w2"); w2.style.opacity = b * s; w2.style.transform = "translateY(" + (1 - b) * 14 + "px)";
  var c = suave(entre(t, 1.2, 1.5)), w3 = document.getElementById("w3"); w3.style.opacity = c * s * (1 - 0.6 * vai(entre(t, 2.7, 3.2))); w3.style.transform = "translateX(" + (1 - c) * -40 + "px)";
  document.getElementById("risco").style.transform = "scaleX(" + suave(entre(t, 2.1, 2.5)) + ")";
  var d = entre(t, 3.0, 3.25), treme = t > 3.25 && t < 3.6 ? Math.sin(t * 90) * 4 * (1 - entre(t, 3.25, 3.6)) : 0, w4 = document.getElementById("w4");
  w4.style.opacity = cl(d * 4) * s; w4.style.transform = "scale(" + (1.6 - suave(d) * 0.6) + ") translateX(" + treme + "px)";
  document.getElementById("flash").style.opacity = t >= 3.0 && t < 3.2 ? 0.55 * (1 - entre(t, 3.0, 3.2)) : 0;
}
</script>`,
  },

  numero: {
    id: "numero", nome: "Número com barras", duracao: 4.5,
    descricao: "Rótulo, número que conta até o valor e barras que crescem em sequência. Para um resultado.",
    campos: [
      { chave: "rotulo", rotulo: "Rótulo", tipo: "texto", valor: "tempo de edição por vídeo" },
      { chave: "prefixo", rotulo: "Antes do número", tipo: "texto", valor: "−" },
      { chave: "valor", rotulo: "Número", tipo: "texto", valor: "63" },
      { chave: "sufixo", rotulo: "Depois do número", tipo: "texto", valor: "%" },
      { chave: "frase", rotulo: "Frase", tipo: "texto", valor: "com a Cora no time" },
      { chave: "antes", rotulo: "Legenda da 1ª barra", tipo: "texto", valor: "antes" },
      { chave: "depois", rotulo: "Legenda da última barra", tipo: "texto", valor: "depois" },
      { chave: "cor", rotulo: "Cor de destaque", tipo: "cor", valor: "#3D61FF" },
      { chave: "fundo", rotulo: "Fundo", tipo: "cor", valor: "#0A0A0A" },
    ],
    codigo: `<div id="palco"><div id="fundo"></div><div id="rot" data-parte="rotulo"></div><div id="num" data-parte="numero"></div><div id="frase" data-parte="frase"></div><div id="barras" data-parte="barras"></div><div id="eixo"><span id="ea"></span><span id="ed"></span></div></div>
<style>${PALCO}
#fundo{inset:0}
#rot{left:30px;right:30px;top:56px;font:500 12px 'JetBrains Mono',monospace;letter-spacing:.12em;text-transform:uppercase;color:#9aa3b8}
#num{left:24px;top:84px;font:700 112px/1 Rajdhani,sans-serif;color:#fff;white-space:nowrap}
#frase{left:30px;right:30px;top:206px;font:italic 600 22px 'Playfair Display',serif}
#barras{left:36px;right:36px;bottom:96px;height:220px}
#barras i{bottom:0;width:40px;border-radius:6px 6px 2px 2px;transform-origin:50% 100%}
#eixo{left:30px;right:30px;bottom:72px;display:flex;justify-content:space-between;font:11px 'JetBrains Mono',monospace;color:#7d8597}
#eixo span{position:static}
</style>
<script>
var alvo = 0, casas = 0, barras = [], C;
function montar(c) {
  C = c;
  document.getElementById("fundo").style.background = "linear-gradient(160deg, transparent 40%," + c.cor + "40 100%), " + c.fundo;
  document.getElementById("rot").textContent = c.rotulo;
  var f = document.getElementById("frase"); f.textContent = c.frase; f.style.color = c.cor;
  var v = String(c.valor).replace(",", "."); alvo = Number(v) || 0; casas = (v.split(".")[1] || "").length;
  var b = document.getElementById("barras"); b.innerHTML = ""; barras = [];
  [210, 178, 150, 108, 64].forEach(function (h, i) { var e = document.createElement("i"); e.style.left = i * 60 + "px"; e.style.height = h + "px"; e.style.background = i === 4 ? c.cor : "#2a2f40"; b.appendChild(e); barras.push(e); });
  document.getElementById("ea").textContent = c.antes; document.getElementById("ed").textContent = c.depois;
}
function desenhar(t, dur) {
  var s = saida(t, dur);
  document.getElementById("rot").style.opacity = suave(entre(t, 0.1, 0.5)) * s;
  var n = suave(entre(t, 0.4, 2.2)), num = document.getElementById("num");
  num.textContent = C.prefixo + (alvo * n).toFixed(casas).replace(".", ",") + C.sufixo; num.style.opacity = cl(n * 4) * s; caber(num, 320);
  var fr = suave(entre(t, 2.0, 2.5)), f = document.getElementById("frase"); f.style.opacity = fr * s; f.style.transform = "translateY(" + (1 - fr) * 12 + "px)";
  barras.forEach(function (b, i) { b.style.transform = "scaleY(" + Math.max(0, mola(entre(t, 1.0 + i * 0.22, 1.6 + i * 0.22))) + ")"; b.style.opacity = s; });
  document.getElementById("eixo").style.opacity = entre(t, 2.2, 2.6) * s;
}
</script>`,
  },
};

// ---------- por cima do vídeo (07/10): fundo transparente, a pessoa continua aparecendo
Object.assign(MODELOS_DE_MOTION, {
  rodape: {
    id: "rodape", nome: "Nome com barra de cor", duracao: 4, porCima: true,
    descricao: "Nome e cargo entrando no terço de baixo, com uma barra de cor. Por cima do vídeo, sem cobrir a pessoa.",
    campos: [
      { chave: "nome", rotulo: "Nome", tipo: "texto", valor: "Seu nome" },
      { chave: "cargo", rotulo: "Cargo", tipo: "texto", valor: "Cargo · Empresa" },
      { chave: "cor", rotulo: "Cor da barra", tipo: "cor", valor: "#3D61FF" },
    ],
    codigo: `<div id="palco"><div id="etiqueta" data-parte="etiqueta"><i id="barra"></i><div id="caixa"><b id="nome"></b><span id="cargo"></span></div></div></div>
<style>${PALCO}
#etiqueta{left:24px;top:448px;height:64px;width:312px}
#barra{left:0;top:0;width:6px;height:64px;border-radius:3px;transform-origin:50% 100%}
#caixa{left:16px;top:0;right:0;height:64px;overflow:hidden}
#nome{left:0;top:4px;font:700 28px/1 Rajdhani,sans-serif;color:#fff;white-space:nowrap;text-shadow:0 2px 12px #0009}
#cargo{left:0;top:38px;font:500 13px Inter,sans-serif;color:#e6e9f2;white-space:nowrap;text-shadow:0 2px 10px #0009}
</style>
<script>
function montar(c) {
  document.getElementById("barra").style.background = c.cor;
  var n = document.getElementById("nome"); n.textContent = c.nome; caber(n, 290);
  var g = document.getElementById("cargo"); g.textContent = c.cargo; caber(g, 290);
}
function desenhar(t, dur) {
  var s = saida(t, dur);
  var b = suave(entre(t, 0.05, 0.4)), barra = document.getElementById("barra");
  barra.style.transform = "scaleY(" + b * s + ")";
  var n = suave(entre(t, 0.25, 0.75)), nome = document.getElementById("nome");
  nome.style.transform = "translateX(" + ((1 - n) * -40 + (1 - s) * -40) + "px)"; nome.style.opacity = n * s;
  var c = suave(entre(t, 0.45, 0.95)), cargo = document.getElementById("cargo");
  cargo.style.transform = "translateX(" + ((1 - c) * -30 + (1 - s) * -30) + "px)"; cargo.style.opacity = c * s;
}
</script>`,
  },
  frase: {
    id: "frase", nome: "Frase por cima", duracao: 3.5, porCima: true,
    descricao: "As palavras da frase entram uma a uma, grandes, com uma em destaque. Por cima do vídeo, no alto da tela.",
    campos: [
      { chave: "frase", rotulo: "Frase", tipo: "texto", valor: "Isso muda tudo" },
      { chave: "destaque", rotulo: "Palavra em destaque", tipo: "texto", valor: "tudo" },
      { chave: "cor", rotulo: "Cor do destaque", tipo: "cor", valor: "#3D61FF" },
    ],
    codigo: `<div id="palco"><div id="linha" data-parte="frase"></div></div>
<style>${PALCO}
#linha{left:20px;right:20px;top:110px;display:flex;flex-wrap:wrap;justify-content:center;gap:0 12px;font:700 46px/1.05 Rajdhani,sans-serif;color:#fff;text-align:center;text-shadow:0 4px 24px #000a}
#linha span{position:relative;display:inline-block}
#linha em{font-family:'Playfair Display',serif;font-style:italic;font-weight:700;position:relative;display:inline-block}
</style>
<script>
var palavras = [];
function montar(c) {
  var l = document.getElementById("linha"); l.innerHTML = ""; palavras = [];
  var d = String(c.destaque || "").toLowerCase();
  String(c.frase).split(/\\s+/).filter(Boolean).forEach(function (w) {
    var e = document.createElement(w.toLowerCase().replace(/[.,!?]/g, "") === d ? "em" : "span");
    e.textContent = w; if (e.tagName === "EM") e.style.color = c.cor;
    l.appendChild(e); palavras.push(e);
  });
}
function desenhar(t, dur) {
  var s = saida(t, dur);
  palavras.forEach(function (e, i) {
    var p = mola(entre(t, 0.1 + i * 0.16, 0.45 + i * 0.16));
    e.style.opacity = cl(p * 2) * s; e.style.transform = "translateY(" + ((1 - p) * 30 - (1 - s) * 20) + "px) scale(" + (0.8 + 0.2 * p) + ")";
  });
}
</script>`,
  },
  // título de tópico (06/10, referência da Kaw Bicalho): "Use" em serifa, o termo entre aspas em letra grossa
  topico: {
    id: "topico", nome: "Título de tópico", duracao: 3, porCima: true,
    descricao: "No alto da tela: uma palavra em serifa e o termo entre aspas em letra grossa, com um segundo termo opcional ligado por um itálico. Para listas e tutoriais.",
    campos: [
      { chave: "antes", rotulo: "Antes (serifa)", tipo: "texto", valor: "Use" },
      { chave: "termo", rotulo: "Termo (grosso, entre aspas)", tipo: "texto", valor: "KEYBOARD" },
      { chave: "ligacao", rotulo: "Ligação (itálico)", tipo: "texto", valor: "ou" },
      { chave: "termo2", rotulo: "Segundo termo (vazio = sem)", tipo: "texto", valor: "TYPING" },
      { chave: "cor", rotulo: "Cor", tipo: "cor", valor: "#F2E4B6" },
    ],
    codigo: `<div id="palco"><div id="topico" data-parte="topico"><div id="antes"></div><div id="t1"></div><div id="lig"></div><div id="t2"></div></div></div>
<style>${PALCO}
#topico{left:16px;right:16px;top:34px;text-align:center;text-shadow:0 3px 16px #0007}
#topico>div{position:relative;display:block}
#antes{font:400 36px/1 'Instrument Serif',serif}
#t1,#t2{font:400 44px/.92 'Archivo Black',sans-serif;text-transform:uppercase;letter-spacing:-.01em;white-space:nowrap}
#lig{font:italic 400 34px/.95 'Instrument Serif',serif;height:38px;z-index:2}
</style>
<script>
function montar(c) {
  var cor = c.cor || "#F2E4B6";
  ["antes", "t1", "lig", "t2"].forEach(function (id) { document.getElementById(id).style.color = cor; });
  document.getElementById("antes").textContent = c.antes || "";
  document.getElementById("antes").style.display = c.antes ? "block" : "none";
  var t1 = document.getElementById("t1"); t1.textContent = c.termo ? "\u201c" + c.termo + "\u201d" : ""; caber(t1, 328);
  var t2 = document.getElementById("t2"); t2.textContent = c.termo2 ? "\u201c" + c.termo2 + "\u201d" : ""; caber(t2, 328);
  document.getElementById("lig").textContent = c.termo2 ? (c.ligacao || "") : "";
  document.getElementById("lig").style.display = c.termo2 ? "block" : "none";
  t2.style.display = c.termo2 ? "block" : "none";
}
function desenhar(t, dur) {
  var s = saida(t, dur);
  var a = suave(entre(t, 0, 0.25)), antes = document.getElementById("antes");
  antes.style.opacity = a * s; antes.style.transform = "translateY(" + (1 - a) * 8 + "px)";
  var b = mola(entre(t, 0.12, 0.45)), t1 = document.getElementById("t1");
  t1.style.opacity = cl(b * 2) * s; t1.style.transform = "scale(" + (0.82 + 0.18 * b) + ")";
  var c = suave(entre(t, 0.5, 0.75)), lig = document.getElementById("lig");
  lig.style.opacity = c * s;
  var d = mola(entre(t, 0.6, 0.95)), t2 = document.getElementById("t2");
  t2.style.opacity = cl(d * 2) * s; t2.style.transform = "scale(" + (0.82 + 0.18 * d) + ")";
}
</script>`,
  },
  // capa de episódio (06/10, referência da Vinci Society: "Episódio 1 / AS LIÇÕES DA TAY")
  episodio: {
    id: "episodio", nome: "Capa de episódio", duracao: 3.5, porCima: true,
    descricao: "No meio da tela: \"Episódio 1\" em itálico entre linhas finas, o título em serifa alta e estreita, e os créditos embaixo. Para séries.",
    campos: [
      { chave: "episodio", rotulo: "Episódio", tipo: "texto", valor: "Episódio 1" },
      { chave: "titulo", rotulo: "Título (quebre a linha com |)", tipo: "texto", valor: "AS LIÇÕES|DA TAY" },
      { chave: "creditos", rotulo: "Créditos (separe com ·)", tipo: "texto", valor: "Direção · Roteiro · Edição" },
      { chave: "cor", rotulo: "Cor", tipo: "cor", valor: "#FFFFFF" },
    ],
    codigo: `<div id="palco"><div id="capa" data-parte="capa"><div id="ep"><i id="l1"></i><span id="ept"></span><i id="l2"></i></div><div id="tit"></div><i id="l3"></i><div id="cred"></div><i id="l4"></i></div></div>
<style>${PALCO}
#capa{left:22px;right:22px;top:170px;text-align:center;text-shadow:0 4px 24px #0008}
#capa>*{position:relative;display:block}
#ep{display:flex;align-items:center;justify-content:center;gap:10px;height:30px}
#ep *{position:static}
#ep i{display:block;height:1px;width:58px;background:currentColor;transform-origin:50% 50%}
#ept{font:italic 400 24px 'Instrument Serif',serif}
#tit{font:400 76px/.86 'Instrument Serif',serif;text-transform:uppercase;letter-spacing:-.02em;margin-top:6px}
#tit span{position:relative;display:block;white-space:nowrap}
#l3,#l4{height:1px;background:currentColor;margin:12px auto 0;width:100%;transform-origin:50% 50%}
#l4{margin-top:8px}
#cred{font:500 9px 'Inter',sans-serif;letter-spacing:.06em;margin-top:8px;white-space:nowrap}
</style>
<script>
var linhas = [];
function montar(c) {
  var cor = c.cor || "#FFFFFF"; document.getElementById("capa").style.color = cor;
  document.getElementById("ept").textContent = c.episodio || "";
  document.getElementById("ep").style.display = c.episodio ? "flex" : "none";
  var t = document.getElementById("tit"); t.innerHTML = ""; linhas = [];
  String(c.titulo || "").split("|").forEach(function (l) { var s = document.createElement("span"); s.textContent = l.trim(); t.appendChild(s); caber(s, 316); linhas.push(s); });
  document.getElementById("cred").textContent = String(c.creditos || "").split("·").map(function (x) { return x.trim(); }).filter(Boolean).join("   \u2022   ");
}
function desenhar(t, dur) {
  var s = saida(t, dur);
  var a = suave(entre(t, 0.1, 0.6));
  document.getElementById("l1").style.transform = document.getElementById("l2").style.transform = "scaleX(" + a + ")";
  var ep = document.getElementById("ept"); ep.style.opacity = suave(entre(t, 0.25, 0.7)) * s;
  document.getElementById("ep").style.opacity = s;
  linhas.forEach(function (l, i) { var p = suave(entre(t, 0.4 + i * 0.18, 1.0 + i * 0.18)); l.style.opacity = p * s; l.style.transform = "translateY(" + ((1 - p) * 24 - (1 - s) * 10) + "px)"; /* a entrada não pode comer acento e cedilha ("LIÇOES" sem til, 10/10): recorte com folga e nenhum quando a linha já entrou */ l.style.clipPath = p >= 1 ? "none" : "inset(-40% -10% " + ((1 - p) * 140 - 40) + "% -10%)"; });
  var b = suave(entre(t, 0.9, 1.5));
  document.getElementById("l3").style.transform = document.getElementById("l4").style.transform = "scaleX(" + b * s + ")";
  document.getElementById("cred").style.opacity = suave(entre(t, 1.2, 1.7)) * s;
}
</script>`,
  },
  // bolhas de conversa (06/10, referência da Kaw Bicalho: "Tipo assim" / "Ou assim ✨")
  // ---------- referência "Claude editou 100%" (07/10): base do estilo Agressivo
  // abertura cromada: frases gigantes prateadas, uma por vez, trocando seco; por cima (e pode ir atrás da pessoa)
  cromada: {
    id: "cromada", nome: "Abertura cromada", duracao: 3, porCima: true,
    descricao: "Frases gigantes em letras cromadas (prata), uma por vez, trocando seco no ritmo da fala. Por cima do vídeo; com o fundo tirado, ligue \"Atrás da pessoa\" para a cabeça passar na frente.",
    campos: [
      { chave: "frases", rotulo: "Frases (separe com |; / quebra a linha)", tipo: "texto", valor: "ISSO É / O QUE | 100% | EDITADO / PELA CORA" },
      { chave: "fundo", rotulo: "Fundo (vazio = o vídeo aparece)", tipo: "cor", valor: "" },
      // 15/10: o campo existia mas a cena não lia (o Rodrigo trocou e nada mudou). Agora pinta o metal: branco = prata
      { chave: "brilho", rotulo: "Cor do metal (branco = prata)", tipo: "cor", valor: "#FFFFFF" },
    ],
    codigo: `<div id="palco"><div id="fundo"></div><div id="frase" data-parte="frase"></div></div>
<style>${PALCO}
#fundo{inset:0}
#frase{left:10px;right:10px;top:96px;text-align:center}
#frase span{position:relative;display:block;font:400 66px/.92 'Archivo Black',sans-serif;text-transform:uppercase;letter-spacing:-.01em;white-space:nowrap;
  background:var(--metal,linear-gradient(180deg,#ffffff 0%,#d9dce1 30%,#7b818b 50%,#f4f5f7 58%,#a7adb5 78%,#fdfdfd 100%));background-size:100% 220%;
  -webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 5px 12px #000b)}
</style>
<script>
var frases = [], linhas = [];
// metal na cor escolhida: as mesmas faixas de luz e sombra do prata, tingidas (branco ou vazio = prata de sempre)
function misturar(hex, alvo, t) {
  var a = parseInt(hex.slice(1), 16), b = parseInt(alvo.slice(1), 16);
  var c = [16, 8, 0].map(function (s) { var x = (a >> s) & 255, y = (b >> s) & 255; return Math.round(x + (y - x) * t); });
  return "rgb(" + c.join(",") + ")";
}
function metal(cor) {
  var h = String(cor || "").trim();
  if (/^#[0-9a-f]{3}$/i.test(h)) h = "#" + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
  if (!/^#[0-9a-f]{6}$/i.test(h) || /^#f{6}$/i.test(h)) return "";
  return "linear-gradient(180deg," + misturar(h, "#ffffff", 0.85) + " 0%," + misturar(h, "#ffffff", 0.4) + " 30%," + misturar(h, "#000000", 0.45) + " 50%,"
    + misturar(h, "#ffffff", 0.9) + " 58%," + h + " 78%," + misturar(h, "#ffffff", 0.92) + " 100%)";
}
function montar(c) {
  var f = document.getElementById("fundo"); f.style.background = c.fundo || "transparent";
  var g = metal(c.brilho), palco = document.getElementById("palco");
  if (g) palco.style.setProperty("--metal", g); else palco.style.removeProperty("--metal");
  frases = String(c.frases || "").split("|").map(function (x) { return x.trim(); }).filter(Boolean);
  if (!frases.length) frases = ["100%"];
  var el = document.getElementById("frase"); el.innerHTML = ""; linhas = [];
  frases.forEach(function (fr) { linhas.push(fr.split("/").map(function (l) { return l.trim(); }).filter(Boolean)); });
}
var atual = -1;
function mostrar(i) {
  var el = document.getElementById("frase"); el.innerHTML = "";
  linhas[i].forEach(function (l) { var s = document.createElement("span"); s.textContent = l; el.appendChild(s); caber(s, 340); });
  atual = i;
}
function desenhar(t, dur) {
  var s = saida(t, dur), passo = dur / frases.length, i = Math.min(frases.length - 1, Math.floor(t / passo));
  if (i !== atual) mostrar(i);
  // entra seca, com um soco de escala; o brilho corre pelas letras
  var p = entre(t - i * passo, 0, 0.14), k = 1.14 - 0.14 * suave(p);
  var el = document.getElementById("frase"); el.style.transform = "scale(" + k + ")"; el.style.opacity = (i === frases.length - 1 ? s : 1);
  var g = (t - i * passo) / passo; [].forEach.call(el.children, function (sp) { sp.style.backgroundPosition = "0 " + (100 - 100 * g) + "%"; });
}
</script>`,
  },
  // ficha do produto: os dados entram um embaixo do outro, no canto de cima, com o preço numa etiqueta
  ficha: {
    id: "ficha", nome: "Ficha do produto", duracao: 5, porCima: true,
    descricao: "No canto de cima, a marca e o nome; os dados entram um embaixo do outro no ritmo da fala e o preço fecha numa etiqueta vermelha. Para produto, plano, ferramenta.",
    campos: [
      { chave: "marca", rotulo: "Marca (pequena, em cima)", tipo: "texto", valor: "Sua marca" },
      { chave: "nome", rotulo: "Nome do produto", tipo: "texto", valor: "Nome do produto" },
      { chave: "itens", rotulo: "Dados (separe com |; \"valor: rótulo\")", tipo: "texto", valor: "8 minds: no mesmo time | 24/7: trabalhando | 1 tela: tudo junto" },
      { chave: "preco", rotulo: "Preço (vazio = sem etiqueta)", tipo: "texto", valor: "R$ 997" },
      { chave: "rotulo_preco", rotulo: "Rótulo do preço", tipo: "texto", valor: "por mês" },
      { chave: "etiqueta", rotulo: "Cor da etiqueta", tipo: "cor", valor: "#E53935" },
      { chave: "cor", rotulo: "Cor do texto", tipo: "cor", valor: "#FFFFFF" },
    ],
    codigo: `<div id="palco"><div id="ficha" data-parte="ficha"></div></div>
<style>${PALCO}
#ficha{left:16px;top:64px;display:flex;flex-direction:column;align-items:flex-start;gap:5px;text-shadow:0 2px 10px #000c}
#ficha *{position:relative}
#ficha .marca{font:700 8px/1 Inter,sans-serif;letter-spacing:.12em;opacity:.85}
#ficha .nome{font:400 25px/.95 'Archivo Black',sans-serif;margin-bottom:3px}
#ficha .i{display:flex;flex-direction:column;transform-origin:0 50%}
#ficha .v{font:400 20px/1 'Archivo Black',sans-serif}
#ficha .r{font:700 7px/1.3 Inter,sans-serif;letter-spacing:.14em;text-transform:uppercase;opacity:.8}
#ficha .preco{margin-top:2px;padding:3px 7px;border-radius:4px;font:400 19px/1 'Archivo Black',sans-serif;color:#fff;text-shadow:none;box-shadow:0 4px 14px #0006}
</style>
<script>
var partes = [];
function montar(c) {
  var f = document.getElementById("ficha"); f.innerHTML = ""; partes = []; f.style.color = c.cor || "#fff";
  function add(cls, txt) { var e = document.createElement("div"); e.className = cls; e.textContent = txt; f.appendChild(e); return e; }
  var topo = document.createElement("div"); topo.className = "i";
  if (c.marca) { var m = document.createElement("span"); m.className = "marca"; m.textContent = c.marca; topo.appendChild(m); }
  var n = document.createElement("span"); n.className = "nome"; n.textContent = c.nome || ""; topo.appendChild(n); f.appendChild(topo); partes.push(topo);
  String(c.itens || "").split("|").map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (it) {
    var k = it.indexOf(":"), v = k > 0 ? it.slice(0, k).trim() : it, r = k > 0 ? it.slice(k + 1).trim() : "";
    var d = document.createElement("div"); d.className = "i";
    var a = document.createElement("span"); a.className = "v"; a.textContent = v; d.appendChild(a);
    if (r) { var b = document.createElement("span"); b.className = "r"; b.textContent = r; d.appendChild(b); }
    f.appendChild(d); partes.push(d);
  });
  if (c.preco) {
    var d = document.createElement("div"); d.className = "i";
    if (c.rotulo_preco) { var b = document.createElement("span"); b.className = "r"; b.textContent = c.rotulo_preco; d.appendChild(b); }
    var p = document.createElement("span"); p.className = "preco"; p.textContent = c.preco; p.style.background = c.etiqueta || "#E53935"; d.appendChild(p);
    f.appendChild(d); partes.push(d);
  }
}
function desenhar(t, dur) {
  var s = saida(t, dur), passo = Math.min(0.9, (dur * 0.75) / Math.max(1, partes.length));
  partes.forEach(function (e, i) { var p = mola(entre(t, 0.05 + i * passo, 0.25 + i * passo)); e.style.opacity = cl(p * 4) * s; e.style.transform = "scale(" + (0.82 + 0.18 * p) + ")"; });
}
</script>`,
  },
  // comente e receba: a chamada final com a palavra em destaque, comentários chegando e a resposta na DM
  comente: {
    id: "comente", nome: "Comente e receba", duracao: 4.5, porCima: false,
    descricao: "Chamada final: \"Comente EDIT\" com a palavra em destaque, os comentários chegando um a um e a resposta azul na DM. Tela cheia escura (ou por cima, sem fundo).",
    campos: [
      { chave: "antes", rotulo: "Antes da palavra", tipo: "texto", valor: "Comente" },
      { chave: "palavra", rotulo: "Palavra", tipo: "texto", valor: "CORA" },
      { chave: "sub", rotulo: "Embaixo", tipo: "texto", valor: "e eu te mando o guia" },
      { chave: "comentarios", rotulo: "Comentários (separe com |; \"Nome: texto\")", tipo: "texto", valor: "Maya: CORA 🙏 | Sam: CORA" },
      { chave: "resposta", rotulo: "Resposta na DM (vazio = sem)", tipo: "texto", valor: "DM enviada ✓ Confira sua caixa de entrada." },
      { chave: "entregue", rotulo: "Embaixo da resposta", tipo: "texto", valor: "Entregue" },
      { chave: "cor", rotulo: "Cor da palavra", tipo: "cor", valor: "#FF8A3D" },
      { chave: "fundo", rotulo: "Fundo (vazio = o vídeo aparece)", tipo: "cor", valor: "#0E0E10" },
    ],
    codigo: `<div id="palco"><div id="fundo"></div><div id="tit" data-parte="titulo"><div id="l1"></div><div id="l2"></div></div><div id="bolhas" data-parte="bolhas"></div></div>
<style>${PALCO}
#fundo{inset:0}
#tit{left:16px;right:16px;top:190px;text-align:center;color:#fff;text-shadow:0 3px 14px #0009}
#tit *{position:relative}
#l1{font:800 40px/1.02 'Plus Jakarta Sans',Inter,sans-serif;white-space:nowrap}
#l2{font:600 12px/1.3 Inter,sans-serif;opacity:.85;margin-top:6px}
#bolhas{left:30px;right:30px;top:300px;display:flex;flex-direction:column;gap:7px}
#bolhas *{position:relative}
#bolhas .m{display:flex;flex-direction:column;align-items:flex-start;align-self:flex-start;max-width:80%;transform-origin:0 100%}
#bolhas .m.eu{align-self:flex-end;align-items:flex-end;transform-origin:100% 100%}
#bolhas .nome{font:600 9px/1 Inter,sans-serif;color:#cfcfd6;margin:0 0 3px 10px}
#bolhas .b{padding:7px 12px;border-radius:17px;font:600 14px/1.25 Inter,sans-serif;background:#E9E9EB;color:#111;border-bottom-left-radius:5px;box-shadow:0 6px 18px #0005}
#bolhas .m.eu .b{background:#0A84FF;color:#fff;border-bottom-left-radius:17px;border-bottom-right-radius:5px;font-weight:500}
#bolhas .ok{font:500 9px/1 Inter,sans-serif;color:#bdbdc4;margin:3px 6px 0}
</style>
<script>
var itens = [];
function montar(c) {
  document.getElementById("fundo").style.background = c.fundo || "transparent";
  var l1 = document.getElementById("l1"); l1.innerHTML = "";
  l1.appendChild(document.createTextNode((c.antes || "") + " "));
  var w = document.createElement("span"); w.textContent = c.palavra || ""; w.style.color = c.cor || "#FF8A3D"; l1.appendChild(w); caber(l1, 328);
  document.getElementById("l2").textContent = c.sub || "";
  var b = document.getElementById("bolhas"); b.innerHTML = ""; itens = [];
  String(c.comentarios || "").split("|").map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (m) {
    var k = /^([^:]{1,18}):\\s+(.+)$/.exec(m), d = document.createElement("div"); d.className = "m";
    if (k) { var n = document.createElement("span"); n.className = "nome"; n.textContent = k[1]; d.appendChild(n); m = k[2]; }
    var bb = document.createElement("div"); bb.className = "b"; bb.textContent = m; d.appendChild(bb); b.appendChild(d); itens.push(d);
  });
  if (c.resposta) {
    var d = document.createElement("div"); d.className = "m eu";
    var bb = document.createElement("div"); bb.className = "b"; bb.textContent = c.resposta; d.appendChild(bb);
    if (c.entregue) { var o = document.createElement("span"); o.className = "ok"; o.textContent = c.entregue; d.appendChild(o); }
    b.appendChild(d); itens.push(d);
  }
}
function desenhar(t, dur) {
  var s = saida(t, dur), tit = document.getElementById("tit");
  var a = mola(entre(t, 0.02, 0.3)); tit.style.opacity = cl(a * 3) * s; tit.style.transform = "scale(" + (0.85 + 0.15 * a) + ")";
  document.getElementById("fundo").style.opacity = s;
  var passo = Math.min(0.5, (dur * 0.6) / Math.max(1, itens.length));
  itens.forEach(function (d, i) { var p = mola(entre(t, 0.55 + i * passo, 0.8 + i * passo)); d.style.opacity = cl(p * 4) * s; d.style.transform = "scale(" + (0.7 + 0.3 * p) + ")"; });
}
</script>`,
  },
  // colagem (07/10, referência "Claude editou 100%"): duas camadas que entram juntas. O fundo vai ATRÁS da pessoa
  // (papel kraft com um painel escuro rasgado; com contorno_pessoa a pessoa ganha o contorno branco de adesivo)
  // e a frente fica por cima (nome, frase em papel rasgado com marca-texto, adesivo com fita e círculo desenhado)
  colagem_fundo: {
    id: "colagem_fundo", nome: "Colagem · fundo de papel", duracao: 4, porCima: true,
    descricao: "Fundo de papel kraft com um painel escuro de bordas rasgadas. Vai atrás da pessoa (precisa do fundo tirado) e dá a ela um contorno branco de adesivo. Use junto com a Colagem.",
    campos: [
      { chave: "papel", rotulo: "Cor do papel", tipo: "cor", valor: "#C9A46F" },
      { chave: "painel", rotulo: "Cor do painel", tipo: "cor", valor: "#141414" },
    ],
    codigo: `<div id="palco"><div id="papel"></div><div id="painel"></div></div>
<style>${PALCO}
#papel{inset:0}
#papel::after{content:"";position:absolute;inset:0;opacity:.55;mix-blend-mode:multiply;background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' seed='4'/><feColorMatrix values='0 0 0 0 .35 0 0 0 0 .25 0 0 0 0 .15 0 0 0 .55 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>")}
#painel{left:14px;right:14px;top:42px;bottom:150px;box-shadow:0 10px 30px #0007}
</style>
<script>
function rasgado(n, amp, sem) { var p = [], r = sem; function rnd() { r = (r * 9301 + 49297) % 233280; return r / 233280; }
  for (var i = 0; i <= n; i++) p.push((i / n * 100).toFixed(2) + "% " + (rnd() * amp).toFixed(2) + "%");
  for (var j = 0; j <= n; j++) p.push((100 - rnd() * amp * 0.6).toFixed(2) + "% " + (j / n * 100).toFixed(2) + "%");
  for (var k = n; k >= 0; k--) p.push((k / n * 100).toFixed(2) + "% " + (100 - rnd() * amp).toFixed(2) + "%");
  for (var m = n; m >= 0; m--) p.push((rnd() * amp * 0.6).toFixed(2) + "% " + (m / n * 100).toFixed(2) + "%");
  return "polygon(" + p.join(",") + ")"; }
function montar(c) {
  document.getElementById("papel").style.background = c.papel || "#C9A46F";
  var pn = document.getElementById("painel"); pn.style.background = c.painel || "#141414"; pn.style.clipPath = rasgado(40, 2.2, 7);
}
function desenhar(t, dur) {
  // entra e sai seco, junto com a troca de cena
  document.getElementById("palco").style.opacity = t < dur - 0.05 ? 1 : 0;
}
</script>`,
  },
  colagem: {
    id: "colagem", nome: "Colagem", duracao: 4, porCima: true,
    descricao: "Quem fala vira uma colagem: nome numa faixa preta com etiqueta vermelha, a frase num papel rasgado com marca-texto e um adesivo com fita e círculo desenhado. Use com o Colagem · fundo de papel atrás da pessoa.",
    campos: [
      { chave: "nome", rotulo: "Nome", tipo: "texto", valor: "NOME DA PESSOA" },
      { chave: "cargo", rotulo: "Etiqueta (cargo)", tipo: "texto", valor: "Cargo na empresa" },
      { chave: "frase", rotulo: "Frase no papel", tipo: "texto", valor: "“E sinceramente… é melhor que eu.”" },
      { chave: "destaque", rotulo: "Trecho com marca-texto", tipo: "texto", valor: "é melhor que eu." },
      { chave: "icone", rotulo: "Adesivo (um símbolo ou emoji; vazio = sem)", tipo: "texto", valor: "✳" },
      { chave: "imagem", rotulo: "Adesivo com imagem (opcional)", tipo: "midia", valor: "" },
      { chave: "cor_icone", rotulo: "Cor do símbolo", tipo: "cor", valor: "#E8622C" },
      { chave: "marca_texto", rotulo: "Cor do marca-texto", tipo: "cor", valor: "#FFE14D" },
      { chave: "circulo", rotulo: "Cor do círculo desenhado", tipo: "cor", valor: "#E53935" },
    ],
    codigo: `<div id="palco"><div id="nome" data-parte="nome"><b id="n"></b><i id="cg"></i></div><div id="papel" data-parte="frase"><p id="fr"></p></div><div id="adesivo" data-parte="adesivo"><span id="fita"></span><span id="ic"></span><img id="img" alt=""><svg id="circ" viewBox="0 0 100 100"><path id="cp" d="M50 6 C78 4 96 24 95 50 C94 78 72 96 48 95 C22 94 4 74 6 48 C8 24 26 7 54 8" fill="none" stroke-width="3.2" stroke-linecap="round"/></svg></div></div>
<style>${PALCO}
#palco *{position:relative}
#nome{position:absolute;left:12px;top:398px;display:flex;flex-direction:column;align-items:flex-start}
#n{background:#111;color:#fff;font:400 17px/1 'Archivo Black',sans-serif;padding:5px 8px 4px;white-space:nowrap}
#cg{background:#E53935;color:#fff;font:700 7.5px/1 Inter,sans-serif;letter-spacing:.08em;padding:3px 6px;margin:2px 0 0 10px;font-style:normal;transform:rotate(-1.5deg)}
#papel{position:absolute;left:-12px;right:-12px;top:452px;background:#EFE6D3;padding:13px 30px 12px;transform:rotate(-2deg);box-shadow:0 8px 18px #0006}
#fr{margin:0;font:italic 400 19px/1.2 'Instrument Serif',serif;color:#1a1a1a}
#fr span{display:inline}
#fr mark{color:inherit;background-color:transparent;padding:0 2px;background-repeat:no-repeat;background-position:0 60%}
#adesivo{position:absolute;right:26px;top:92px;width:66px;height:66px;background:#F4EFE6;box-shadow:0 6px 14px #0006;transform:rotate(8deg);display:grid;place-items:center}
#ic{font:700 42px/1 Inter,sans-serif}
#img{position:absolute;inset:6px;width:54px;height:54px;object-fit:cover;display:none}
#fita{position:absolute;left:12px;top:-8px;width:44px;height:15px;background:rgba(255,255,255,.55);transform:rotate(-14deg);box-shadow:0 1px 3px #0002}
#circ{position:absolute;left:-22px;top:-22px;width:110px;height:110px;overflow:visible}
</style>
<script>
var palavras = [], marca = null;
function rasgado(n, amp, sem) { var p = [], r = sem; function rnd() { r = (r * 9301 + 49297) % 233280; return r / 233280; }
  for (var i = 0; i <= n; i++) p.push((i / n * 100).toFixed(2) + "% " + (rnd() * amp).toFixed(2) + "%");
  p.push("100% 0%", "100% 100%");
  for (var k = n; k >= 0; k--) p.push((k / n * 100).toFixed(2) + "% " + (100 - rnd() * amp).toFixed(2) + "%");
  return "polygon(" + p.join(",") + ")"; }
function montar(c) {
  document.getElementById("n").textContent = c.nome || "";
  var cg = document.getElementById("cg"); cg.textContent = c.cargo || ""; cg.style.display = c.cargo ? "block" : "none";
  document.getElementById("papel").style.clipPath = rasgado(34, 16, 3);
  var fr = document.getElementById("fr"); fr.innerHTML = ""; palavras = []; marca = null;
  var frase = String(c.frase || ""), d = String(c.destaque || ""), k = d ? frase.indexOf(d) : -1;
  function poe(txt, alvo) { txt.split(/(\\s+)/).forEach(function (w) { if (!w) return; var s = document.createElement("span"); s.textContent = w; alvo.appendChild(s); if (w.trim()) palavras.push(s); }); }
  if (k >= 0) {
    poe(frase.slice(0, k), fr);
    marca = document.createElement("mark"); marca.style.backgroundImage = "linear-gradient(" + (c.marca_texto || "#FFE14D") + "," + (c.marca_texto || "#FFE14D") + ")"; marca.style.backgroundSize = "0% 72%";
    fr.appendChild(marca); poe(d, marca); poe(frase.slice(k + d.length), fr);
  } else poe(frase, fr);
  var ic = document.getElementById("ic"), im = document.getElementById("img");
  ic.textContent = c.imagem ? "" : (c.icone || ""); ic.style.color = c.cor_icone || "#E8622C";
  if (c.imagem) { im.src = c.imagem; im.style.display = "block"; }
  document.getElementById("adesivo").style.display = (c.icone || c.imagem) ? "grid" : "none";
  document.getElementById("cp").setAttribute("stroke", c.circulo || "#E53935");
}
function desenhar(t, dur) {
  var vivo = t < dur - 0.05 ? 1 : 0; // a colagem entra e sai seca, inteira
  var a = mola(entre(t, 0.02, 0.22)), nm = document.getElementById("nome");
  nm.style.opacity = vivo * cl(a * 4); nm.style.transform = "translateX(" + (1 - a) * -30 + "px)";
  var ad = mola(entre(t, 0.12, 0.32)), adesivo = document.getElementById("adesivo");
  adesivo.style.opacity = vivo * cl(ad * 4); adesivo.style.transform = "rotate(8deg) scale(" + (0.6 + 0.4 * ad) + ")";
  var pp = document.getElementById("papel"), b = mola(entre(t, 0.2, 0.4)); pp.style.opacity = vivo * cl(b * 4); pp.style.transform = "rotate(-2deg) translateY(" + (1 - b) * 26 + "px)";
  // a frase aparece palavra a palavra; o marca-texto passa depois; o círculo se desenha por último
  var fim = Math.max(0.6, dur * 0.55), passo = (fim - 0.4) / Math.max(1, palavras.length);
  palavras.forEach(function (w, i) { w.style.opacity = t >= 0.4 + i * passo ? 1 : 0; });
  if (marca) marca.style.backgroundSize = (100 * suave(entre(t, fim, fim + 0.35))) + "% 72%";
  var cp = document.getElementById("cp"), L = 300; cp.style.strokeDasharray = L; cp.style.strokeDashoffset = L * (1 - suave(entre(t, fim + 0.25, fim + 0.7)));
}
</script>`,
  },
  // bolhas de conversa (06/10, Kaw Bicalho) → 07/10 estilo celular dos dois lados (referência "Claude editou 100%")
  conversa: {
    id: "conversa", nome: "Bolhas de conversa", duracao: 4, porCima: true,
    descricao: "Mensagens de chat entrando uma a uma, como no celular: as recebidas à esquerda (cinza, com o nome de quem mandou) e as enviadas à direita (azul), com \"Entregue\" e uma reação. Para exemplo, prova social, pergunta e resposta.",
    campos: [
      { chave: "mensagens", rotulo: "Mensagens (separe com |; > no começo = enviada, à direita; \"Nome: \" = quem mandou)", tipo: "texto", valor: "viu isso? 👀 | > quem editou?? | Cora: Eu. Tudo. | > olha isso! 🤯" },
      { chave: "entregue", rotulo: "Embaixo da última enviada (vazio = sem)", tipo: "texto", valor: "Entregue" },
      { chave: "reacao", rotulo: "Reação na última mensagem (emoji; vazio = sem)", tipo: "texto", valor: "" },
      { chave: "fundo", rotulo: "Cor da recebida", tipo: "cor", valor: "#E9E9EB" },
      { chave: "texto", rotulo: "Cor do texto da recebida", tipo: "cor", valor: "#111111" },
      { chave: "azul", rotulo: "Cor da enviada", tipo: "cor", valor: "#0A84FF" },
    ],
    codigo: `<div id="palco"><div id="bolhas" data-parte="bolhas"></div></div>
<style>${PALCO}
#bolhas{left:22px;right:22px;top:230px;display:flex;flex-direction:column;gap:6px}
#bolhas *{position:relative}
#bolhas .m{position:relative;display:flex;flex-direction:column;align-items:flex-start;align-self:flex-start;max-width:78%;transform-origin:0 100%}
#bolhas .m.eu{align-self:flex-end;align-items:flex-end;transform-origin:100% 100%}
#bolhas .nome{font:600 10px/1 Inter,system-ui,sans-serif;color:#e8e8ec;opacity:.85;margin:0 0 3px 10px;text-shadow:0 1px 4px #0008}
#bolhas .b{padding:8px 13px;border-radius:18px;font:500 15px/1.25 Inter,system-ui,sans-serif;box-shadow:0 6px 18px #0004;white-space:pre-wrap;word-break:break-word}
#bolhas .m:not(.eu) .b{border-bottom-left-radius:6px}
#bolhas .m.eu .b{border-bottom-right-radius:6px;color:#fff}
#bolhas .ok{font:500 10px/1 Inter,system-ui,sans-serif;color:#d6d6dc;margin:3px 6px 0;text-shadow:0 1px 4px #0008}
#bolhas .r{position:absolute!important;top:-12px;right:-8px;background:#2c2c2e;border:2px solid #000;border-radius:999px;padding:1px 5px;font-size:13px;line-height:18px}
#bolhas .m:not(.eu) .r{right:auto;left:-8px}
</style>
<script>
var itens = [];
function montar(c) {
  var b = document.getElementById("bolhas"); b.innerHTML = ""; itens = [];
  var lista = String(c.mensagens || "").split("|").map(function (x) { return x.trim(); }).filter(Boolean);
  if (!lista.length) lista = [c.msg1, c.msg2, c.msg3].filter(function (x) { return x && String(x).trim(); }); // cenas antigas (msg1..3)
  var ultimaEu = -1;
  lista.forEach(function (m, i) { if (m.charAt(0) === ">") ultimaEu = i; });
  lista.forEach(function (m, i) {
    var eu = m.charAt(0) === ">", texto = eu ? m.slice(1).trim() : m, nome = "";
    var k = !eu ? /^([^:]{1,18}):\\s+(.+)$/.exec(texto) : null;
    if (k) { nome = k[1]; texto = k[2]; }
    var d = document.createElement("div"); d.className = "m" + (eu ? " eu" : "");
    if (nome) { var n = document.createElement("span"); n.className = "nome"; n.textContent = nome; d.appendChild(n); }
    var bb = document.createElement("div"); bb.className = "b"; bb.textContent = texto;
    bb.style.background = eu ? (c.azul || "#0A84FF") : (c.fundo || "#E9E9EB"); if (!eu) bb.style.color = c.texto || "#111";
    d.appendChild(bb);
    if (i === lista.length - 1 && c.reacao) { var r = document.createElement("span"); r.className = "r"; r.textContent = c.reacao; d.appendChild(r); }
    if (eu && i === ultimaEu && c.entregue) { var o = document.createElement("span"); o.className = "ok"; o.textContent = c.entregue; d.appendChild(o); }
    b.appendChild(d); itens.push(d);
  });
}
function desenhar(t, dur) {
  var s = saida(t, dur), passo = Math.min(0.6, (dur * 0.7) / Math.max(1, itens.length));
  // cada bolha entra seca, com um pulinho (aparição repentina, como no celular)
  itens.forEach(function (d, i) { var p = mola(entre(t, 0.05 + i * passo, 0.3 + i * passo)); d.style.opacity = cl(p * 4) * s; d.style.transform = "scale(" + (0.7 + 0.3 * p) + ")"; });
}
</script>`,
  },
  chat_dnos: {
    id: "chat_dnos", nome: "Chat do dn.os", duracao: 8,
    descricao: "A frase sozinha primeiro; depois a janela do chat do dn.os sobe e a conversa acontece: a pessoa digita e envia, um mind digita e responde com as atividades concluídas, e outro mind pede uma decisão (\"Precisa de você\") que é aprovada. Para mostrar os minds trabalhando, em estilo SaaS. Tela cheia, 6 a 10 s.",
    campos: [
      { chave: "titulo", rotulo: "Frase (1ª linha)", tipo: "texto", valor: "Seu time de IA" },
      { chave: "destaque", rotulo: "Frase (2ª linha, em destaque)", tipo: "texto", valor: "trabalhando junto." },
      { chave: "chat", rotulo: "Nome do chat no topo", tipo: "texto", valor: "Vendas da semana" },
      { chave: "pedido", rotulo: "Mensagem da pessoa", tipo: "texto", valor: "@Milo como fechamos a semana? @Rock e os leads?" },
      { chave: "mind1", rotulo: "1º mind (nome)", tipo: "texto", valor: "Milo" },
      { chave: "area1", rotulo: "1º mind (área)", tipo: "texto", valor: "Dados" },
      { chave: "cor1", rotulo: "1º mind (cor)", tipo: "cor", valor: "#2DD4BF" },
      { chave: "avatar1", rotulo: "1º mind (foto)", tipo: "midia", valor: "" },
      { chave: "resposta", rotulo: "Resposta do 1º mind (**negrito**)", tipo: "texto", valor: "Fechamos **R$ 482 mil**, 18% acima da meta. Destaque: linha Pro com **41% da receita**." },
      { chave: "atividades", rotulo: "Atividades concluídas (separe com |)", tipo: "texto", valor: "Consultou o CRM | Comparou com a meta da semana" },
      { chave: "mind2", rotulo: "2º mind (nome; vazio = sem)", tipo: "texto", valor: "Rock" },
      { chave: "area2", rotulo: "2º mind (área)", tipo: "texto", valor: "Comercial" },
      { chave: "cor2", rotulo: "2º mind (cor)", tipo: "cor", valor: "#F04438" },
      { chave: "avatar2", rotulo: "2º mind (foto)", tipo: "midia", valor: "" },
      { chave: "pergunta", rotulo: "Pergunta do 2º mind", tipo: "texto", valor: "23 leads abriram a proposta hoje. Mando a sequência de follow-up?" },
      { chave: "opcoes", rotulo: "Opções (separe com |; a 1ª é a escolhida)", tipo: "texto", valor: "Sim, pode mandar | Só os 10 mais quentes" },
      { chave: "logo", rotulo: "Logo", tipo: "midia", valor: "" },
      { chave: "cor", rotulo: "Cor de destaque", tipo: "cor", valor: "#3D61FF" },
      { chave: "fundo", rotulo: "Fundo", tipo: "cor", valor: "#04070F" },
    ],
    codigo: `<div id="palco"><div id="fundo"></div><div id="vert"><div id="tit" data-parte="titulo"></div><img id="logo" alt="" data-parte="logo">
<div id="cena" data-parte="chat"><div id="janela">
<div id="topo"><span id="bol"><i></i><i></i><i></i></span><b id="nchat"></b><span id="rot">CHAT</span></div>
<div id="lista">
<div id="eu" class="msg"><div class="bal"></div></div>
<div id="m1" class="msg mind"><div class="cab"><i class="av"></i><b class="nm"></b><span class="ar"></span></div><div class="dig"><i></i><i></i><i></i></div><div class="bal"></div>
<div class="ativ"><div class="ok">✓ CONCLUÍDO</div><div class="lin"></div></div></div>
<div id="m2" class="msg mind"><div class="cab"><i class="av"></i><b class="nm"></b><span class="ar"></span></div>
<div class="pv"><div class="rt">● PRECISA DE VOCÊ</div><div class="pq"></div><div class="ops"></div></div></div>
</div>
<div id="campo"><span id="txt"></span><span id="ph">Mensagem para o time…</span><i id="env"></i></div>
</div></div></div></div>
<style>${PALCO_ADAPTAVEL}
#fundo{inset:0}
#tit{left:20px;right:20px;top:236px;text-align:center;font:800 33px/1.08 Sora,sans-serif;letter-spacing:-.035em;color:#F0F4FF;transform-origin:50% 0}
#tit *{position:relative}
#tit em{font-style:italic;display:block}
#logo{left:0;right:0;margin:auto;bottom:11px;height:11px;width:auto}
#cena{left:20px;right:20px;top:122px;bottom:34px;transform-origin:50% 40%}
#janela{position:absolute;inset:0;border-radius:16px;background:linear-gradient(180deg,#0F1729,#0A1020);border:1px solid #ffffff17;box-shadow:0 30px 70px #000a,0 0 0 1px #ffffff06 inset;overflow:hidden}
#janela *{position:relative}
#topo{position:absolute!important;left:0;right:0;top:0;height:38px;display:flex;align-items:center;gap:8px;padding:0 12px;border-bottom:1px solid #ffffff10;font:700 11px Sora,sans-serif;color:#F0F4FF}
#bol{display:flex;gap:4px}#bol i{width:6px;height:6px;border-radius:9px;background:#ffffff22;display:block}
#rot{margin-left:auto;font:500 7.5px 'JetBrains Mono',monospace;letter-spacing:.14em;color:#A8B3C7}
#lista{position:absolute!important;left:12px;right:12px;top:52px;bottom:56px;display:flex;flex-direction:column;gap:13px}
.msg{display:flex;flex-direction:column;align-items:flex-start}
#eu{align-items:flex-end}
#eu .bal{max-width:86%;padding:9px 12px;border-radius:14px 14px 3px 14px;font:500 12.5px/1.4 Inter,sans-serif;color:#fff}
.cab{display:flex;align-items:center;gap:6px;margin-bottom:5px}
.av{width:23px;height:23px;border-radius:7px;display:block;background-size:cover;background-position:center}
.nm{font:700 12px Sora,sans-serif;color:#F0F4FF}
.ar{font:500 7.5px 'JetBrains Mono',monospace;letter-spacing:.08em;text-transform:uppercase;padding:2px 5px;border-radius:5px}
.mind .bal{max-width:96%;padding:9px 12px;border-radius:3px 14px 14px 14px;background:#141E33;border-left:2px solid;font:400 12.5px/1.45 Inter,sans-serif;color:#DDE4F5}
.mind .bal b{color:#fff;font-weight:700}
.dig{position:absolute!important;left:0;top:30px;display:flex;gap:4px;padding:9px 11px;border-radius:3px 13px 13px 13px;background:#141E33}
.dig i{width:5px;height:5px;border-radius:9px;background:#A8B3C7;display:block}
.ativ{margin-top:7px;width:96%;border:1px solid #ffffff12;border-radius:10px;padding:7px 9px;background:#0B1120}
.ok{font:600 8px 'JetBrains Mono',monospace;letter-spacing:.12em;margin-bottom:4px}
.lin div{display:flex;align-items:center;gap:6px;font:500 11px/1.9 Inter,sans-serif;color:#C9D2E6}
.lin s{text-decoration:none;font-weight:700}
.pv{width:96%;border-radius:12px;padding:10px 11px}
.rt{font:600 8px 'JetBrains Mono',monospace;letter-spacing:.12em;margin-bottom:5px}
.pq{font:500 12.5px/1.4 Inter,sans-serif;color:#F0F4FF;margin-bottom:8px}
.ops{display:flex;flex-wrap:nowrap;gap:6px}
.ops span{display:inline-block;padding:7px 11px;border-radius:9px;border:1px solid #ffffff26;font:600 10.5px Inter,sans-serif;color:#E6ECFA;background:#ffffff08;white-space:nowrap}
#campo{position:absolute!important;left:12px;right:12px;bottom:12px;height:34px;border-radius:11px;border:1px solid #ffffff17;background:#0B1120;display:flex;align-items:center;padding:0 40px 0 12px;font:500 11.5px Inter,sans-serif;color:#F0F4FF;white-space:nowrap;overflow:hidden}
#ph{position:absolute!important;left:12px;color:#6B7895}
#env{position:absolute!important;right:5px;top:5px;width:24px;height:24px;border-radius:8px;display:block}
/* deitado (16:9): a frase à esquerda e a janela do chat à direita */
body.fmt-horizontal #tit{left:30px;right:auto;width:270px;top:132px;text-align:left;font-size:31px;transform-origin:0 50%}
body.fmt-horizontal #cena{left:322px;right:auto;top:22px;bottom:auto;width:450px;height:478px;transform-origin:0 0}
body.fmt-horizontal #logo{left:30px;right:auto;margin:0;bottom:24px}
#env:after{content:"";position:absolute;left:8px;top:7px;border-left:9px solid #fff;border-top:5px solid transparent;border-bottom:5px solid transparent}
</style>
<script>
${PRELUDIO_ADAPTAVEL}var dxTit = null, Q = {}, palavrasTit = [], linhas = [], opcoes = [], pedido = "", temM2 = true, cor = "#3D61FF";
function q(s) { return document.querySelector(s); }
function esc(s) { return String(s || "").replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
function negrito(s) { return esc(s).replace(/\\*\\*(.+?)\\*\\*/g, "<b>$1</b>").replace(/(@[\\wÀ-ú.]+)/g, "<b>$1</b>"); }
function mind(el, nome, area, c, foto) {
  el.querySelector(".nm").textContent = nome;
  var ar = el.querySelector(".ar"); ar.textContent = area; ar.style.color = c; ar.style.background = c + "22";
  var av = el.querySelector(".av");
  if (foto) av.style.backgroundImage = "url('" + foto + "')";
  else { av.style.background = "linear-gradient(135deg," + c + "," + c + "99)"; av.textContent = String(nome || "?").charAt(0); av.style.cssText += ";font:700 11px/23px Sora,sans-serif;color:#fff;text-align:center"; }
}
function montar(c) {
  cor = c.cor || "#3D61FF";
  // minds oficiais: imagem e cor certas pelo nome (a foto de outro mind ou a cor padrão não passam)
  c.avatar1 = fotoDoMind(c.mind1, c.avatar1); c.cor1 = corDoMind(c.mind1, c.cor1, "#2DD4BF");
  c.avatar2 = fotoDoMind(c.mind2, c.avatar2); c.cor2 = corDoMind(c.mind2, c.cor2, "#F04438");
  q("#fundo").style.background = "radial-gradient(90% 55% at 50% 30%," + cor + "2e 0%,transparent 65%)," + (c.fundo || "#04070F");
  var tit = q("#tit"); tit.innerHTML = "";
  var l1 = document.createElement("div"); tit.appendChild(l1);
  var l2 = document.createElement("em"); l2.style.color = cor; tit.appendChild(l2);
  palavrasTit = mov.palavras(l1, c.titulo || "").concat(c.destaque ? mov.palavras(l2, c.destaque) : []);
  caber(l1, HORIZONTAL ? 270 : 320); caber(l2, HORIZONTAL ? 270 : 320);
  q("#logo").src = c.logo || ""; q("#logo").style.display = c.logo ? "block" : "none";
  q("#nchat").textContent = c.chat || "";
  pedido = String(c.pedido || "");
  var eu = q("#eu .bal"); eu.innerHTML = negrito(pedido); eu.style.background = "linear-gradient(135deg," + cor + "," + cor + "cc)";
  q("#env").style.background = cor;
  var m1 = q("#m1"); mind(m1, c.mind1, c.area1, c.cor1 || "#2DD4BF", c.avatar1);
  var b1 = m1.querySelector(".bal"); b1.innerHTML = negrito(c.resposta); b1.style.borderLeftColor = c.cor1 || "#2DD4BF";
  var ok = m1.querySelector(".ok"); ok.style.color = c.cor1 || "#2DD4BF";
  var lin = m1.querySelector(".lin"); lin.innerHTML = ""; linhas = [];
  String(c.atividades || "").split("|").map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (a) {
    var d = document.createElement("div"); d.innerHTML = "<s>✓</s>" + esc(a); d.querySelector("s").style.color = c.cor1 || "#2DD4BF"; lin.appendChild(d); linhas.push(d);
  });
  m1.querySelector(".ativ").style.display = linhas.length ? "block" : "none";
  temM2 = !!String(c.mind2 || "").trim();
  var m2 = q("#m2"); m2.style.display = temM2 ? "flex" : "none";
  if (temM2) {
    mind(m2, c.mind2, c.area2, c.cor2 || "#F04438", c.avatar2);
    var pv = m2.querySelector(".pv"); pv.style.background = cor + "14"; pv.style.border = "1px solid " + cor + "55";
    m2.querySelector(".rt").style.color = "#7D97FF";
    m2.querySelector(".pq").textContent = c.pergunta || "";
    var ops = m2.querySelector(".ops"); ops.innerHTML = ""; opcoes = [];
    String(c.opcoes || "").split("|").map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 3).forEach(function (o) {
      var s = document.createElement("span"); s.textContent = o; ops.appendChild(s); opcoes.push(s);
    });
  }
}
function desenhar(t, dur) {
  var k = (dur || 8) / 8, T = function (x) { return x * k; }, s = saida(t, dur);
  // 1. a frase sozinha (palavras subindo da máscara), depois sobe e encolhe para o topo
  palavrasTit.forEach(function (w, i) { mov.subir(w, mov.assenta(t, T(0.15) + i * 0.07, 0.55)); });
  var sobe = mov.firme(entre(t, T(1.75), T(2.35))), tit = q("#tit");
  // vertical: a frase sobe e encolhe para o topo; deitado: sai do meio da tela para a coluna da esquerda
  if (HORIZONTAL && dxTit === null) { // quanto a frase anda do meio da tela até a coluna (medido com a fonte já carregada)
    var rg = document.createRange(), larg = 0;
    [].forEach.call(tit.children, function (l) { rg.selectNodeContents(l); larg = Math.max(larg, rg.getBoundingClientRect().width / 3); });
    dxTit = 320 - (30 + larg / 2);
  }
  tit.style.transform = HORIZONTAL ? "translateX(" + ((dxTit || 155) * (1 - sobe)) + "px) scale(" + (1 + 0.12 * (1 - sobe)) + ")" : "translateY(" + (-196 * sobe) + "px) scale(" + (1 - 0.42 * sobe) + ")";
  tit.style.opacity = s;
  var lg = mov.assenta(t, T(2.2), 0.6), logo = q("#logo"); logo.style.opacity = 0.85 * lg * s;
  // 2. a janela do chat sobe e a câmera respira
  var j = mov.assenta(t, T(1.95), 0.7), cena = q("#cena");
  var zoom = 1 + 0.022 * vai(entre(t, T(2.4), dur));
  cena.style.opacity = cl(j * 1.6) * s;
  cena.style.transform = "translateY(" + ((1 - j) * 90 - (1 - s) * 30) + "px) scale(" + (HORIZONTAL ? 0.66 : 1) * (0.94 + 0.06 * j) * zoom + ")";
  // 3. a pessoa digita e envia
  var dig = entre(t, T(2.25), T(2.85)), enviou = t >= T(2.95);
  q("#txt").textContent = enviou ? "" : mov.digitar(pedido, dig);
  q("#ph").style.opacity = (dig > 0 && !enviou) ? 0 : 1;
  q("#env").style.transform = "scale(" + (1 + 0.18 * Math.sin(entre(t, T(2.85), T(3.10)) * Math.PI)) + ")";
  var e = mola(entre(t, T(2.95), T(3.30))), eu = q("#eu");
  eu.style.opacity = cl(e * 3); eu.style.transform = "translateY(" + (1 - e) * 14 + "px) scale(" + (0.9 + 0.1 * e) + ")"; eu.style.transformOrigin = "100% 100%";
  // 4. o 1º mind digita e responde, com as atividades
  var m1 = q("#m1"), c1 = mov.assenta(t, T(3.40), 0.5);
  m1.querySelector(".cab").style.opacity = c1; m1.querySelector(".cab").style.transform = "translateX(" + (1 - c1) * -10 + "px)";
  var d = m1.querySelector(".dig"), digitando = t >= T(3.50) && t < T(4.15);
  d.style.opacity = digitando ? 1 : 0;
  [].forEach.call(d.children, function (b, i) { b.style.transform = "translateY(" + (-2.5 * Math.max(0, Math.sin((t * 7 - i * 0.9)))) + "px)"; });
  var r = mov.assenta(t, T(4.15), 0.5), b1 = m1.querySelector(".bal");
  b1.style.opacity = cl(r * 2); mov.mascara(b1, mov.firme(entre(t, T(4.15), T(4.55))), "baixo");
  var at = m1.querySelector(".ativ"), pa = mov.assenta(t, T(4.70), 0.45);
  at.style.opacity = pa; at.style.transform = "translateY(" + (1 - pa) * 10 + "px)";
  linhas.forEach(function (l, i) { var p = mov.assenta(t, T(4.85) + i * 0.16, 0.4); l.style.opacity = p; l.style.transform = "translateX(" + (1 - p) * -8 + "px)"; });
  // 5. o 2º mind pede uma decisão, e a 1ª opção é escolhida
  if (temM2) {
    var m2 = q("#m2"), p2 = mov.assenta(t, T(5.45), 0.55);
    m2.style.opacity = p2; m2.style.transform = "translateY(" + (1 - p2) * 18 + "px)";
    opcoes.forEach(function (o, i) {
      var po = mola(entre(t, T(5.85) + i * 0.1, T(6.15) + i * 0.1)); o.style.opacity = cl(po * 3);
      var escolheu = i === 0 ? entre(t, T(6.55), T(6.70)) : 0;
      var aperto = i === 0 ? Math.sin(entre(t, T(6.50), T(6.75)) * Math.PI) : 0;
      o.style.transform = "scale(" + ((0.75 + 0.25 * po) * (1 - 0.06 * aperto)) + ")";
      o.style.background = escolheu ? mov.corEntre("#151c2c", cor, escolheu) : "#ffffff08";
      o.style.borderColor = escolheu ? cor : "#ffffff26";
      o.style.color = escolheu ? "#fff" : "#E6ECFA";
      if (i > 0) o.style.opacity = cl(po * 3) * (1 - 0.55 * entre(t, T(6.55), T(6.70)));
    });
  }
}
</script>`,
  },
  apresentacao_mind: {
    id: "apresentacao_mind", nome: "Apresentação de um mind", duracao: 8,
    descricao: "O mind cai no centro (amassa no chão, onda de luz na cor dele), o nome entra grande com a área; depois ele vira o avatar de uma tela do dn.os e mostra o trabalho: título, números contando, gráfico e passos concluídos. Para apresentar um mind ou o que ele entrega. Tela cheia, 7 a 10 s.",
    campos: [
      { chave: "mind", rotulo: "Nome do mind", tipo: "texto", valor: "Milo" },
      { chave: "area", rotulo: "Área", tipo: "texto", valor: "Dados" },
      { chave: "cor", rotulo: "Cor do mind", tipo: "cor", valor: "#2DD4BF" },
      { chave: "foto", rotulo: "Imagem do mind (fundo transparente)", tipo: "midia", valor: "" },
      { chave: "titulo", rotulo: "Título da tela", tipo: "texto", valor: "Resultados · setembro" },
      { chave: "numeros", rotulo: "Números (valor: rótulo, separe com |; até 3)", tipo: "texto", valor: "R$ 1,92 mi: Receita | 312: Negócios | +18%: vs meta" },
      { chave: "passos", rotulo: "Passos concluídos (separe com |; até 3)", tipo: "texto", valor: "Puxou o CRM | Comparou com a meta | Montou o painel" },
      { chave: "pronto", rotulo: "Selo no fim", tipo: "texto", valor: "✓ pronto agora" },
      { chave: "logo", rotulo: "Logo", tipo: "midia", valor: "" },
      { chave: "fundo", rotulo: "Fundo", tipo: "cor", valor: "#04070F" },
    ],
    codigo: `<div id="palco"><div id="fundo"></div><div id="vert">
<div id="tela" data-parte="tela"><div id="topo"><i id="slot"></i><b id="tnome"></b><span id="tarea"></span><span id="sel"></span></div>
<div id="tt"></div><div id="nums"></div><div id="graf"></div><div id="pas"></div></div>
<div id="mind" data-parte="mind"><div id="luz"></div><div id="sombra"></div><div id="onda"></div><div id="corpo"><img id="img" alt=""><div id="ini"></div></div></div>
<div id="nome" data-parte="nome"><div id="nm"></div><div id="ar"></div></div>
<img id="logo" alt="" data-parte="logo"></div></div>
<style>${PALCO_ADAPTAVEL}
#fundo{inset:0}
#mind{left:85px;top:150px;width:190px;height:190px;transform-origin:50% 50%}
#luz{left:-114px;top:-114px;width:418px;height:418px;border-radius:50%}
#sombra{left:28px;top:174px;width:134px;height:22px;border-radius:50%;background:rgba(0,0,0,.55);filter:blur(5px)}
#onda{left:0;top:0;border-radius:50%;border:2px solid}
#corpo{inset:0;transform-origin:50% 100%}
#img{inset:0;width:100%;height:100%;object-fit:contain}
#ini{inset:22px;border-radius:44px;display:none;align-items:center;justify-content:center;font:800 90px Sora,sans-serif;color:#fff}
#nome{left:16px;right:16px;top:372px;text-align:center}
#nome *{position:relative}
#nm{font:800 96px/0.95 Sora,sans-serif;letter-spacing:-.045em;color:#F0F4FF;white-space:nowrap;display:inline-block}
#ar{font:700 14px 'JetBrains Mono',monospace;letter-spacing:.42em;margin-top:14px;padding-left:.42em;text-transform:uppercase}
#tela{left:18px;right:18px;top:118px;bottom:46px;border-radius:16px;background:linear-gradient(180deg,#0F1729,#0A1020);border:1px solid #ffffff17;box-shadow:0 30px 70px #000a;overflow:hidden;transform-origin:50% 30%}
#tela *{position:relative}
#topo{position:absolute!important;left:0;right:0;top:0;height:46px;display:flex;align-items:center;gap:8px;padding:0 12px;border-bottom:1px solid #ffffff10}
#slot{width:30px;height:30px;display:block}
#tnome{font:700 13px Sora,sans-serif;color:#F0F4FF}
#tarea{font:500 7.5px 'JetBrains Mono',monospace;letter-spacing:.08em;text-transform:uppercase;padding:2px 6px;border-radius:5px}
#sel{margin-left:auto;font:600 8px 'JetBrains Mono',monospace;padding:4px 8px;border-radius:99px;border:1px solid #ffffff2a;color:#A8B3C7;white-space:nowrap}
#tt{position:absolute!important;left:14px;right:14px;top:62px;font:700 16px Sora,sans-serif;letter-spacing:-.02em;color:#F0F4FF}
#nums{position:absolute!important;left:14px;right:14px;top:96px;display:flex;gap:7px}
#nums>div{flex:1;min-width:0;border-radius:11px;background:#0E1630;border:1px solid #ffffff14;padding:9px 9px 10px}
#nums span{display:block;font:500 8px Inter,sans-serif;color:#A8B3C7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#nums b{display:block;font:800 17px Sora,sans-serif;letter-spacing:-.03em;color:#F0F4FF;margin-top:5px;white-space:nowrap}
#graf{position:absolute!important;left:14px;right:14px;top:172px;height:184px;border-radius:11px;background:#0E1630;border:1px solid #ffffff14;display:flex;align-items:flex-end;gap:7px;padding:14px 12px}
#graf i{flex:1;display:block;border-radius:5px 5px 2px 2px;transform-origin:50% 100%}
#pas{position:absolute!important;left:14px;right:14px;top:372px;display:flex;flex-direction:column;gap:11px}
#pas>div{display:flex;align-items:center;gap:9px;font:500 12.5px Inter,sans-serif;color:#C9D2E6}
#pas s{width:16px;height:16px;border-radius:9px;border:2px solid #ffffff33;text-decoration:none;display:flex;align-items:center;justify-content:center;font:700 9px Inter,sans-serif;flex:none}
#logo{left:0;right:0;margin:auto;bottom:16px;height:11px;width:auto}
/* deitado (16:9): o mind à esquerda com o nome grande ao lado; a tela com gráfico e passos lado a lado */
body.fmt-horizontal #mind{left:70px;top:72px}
body.fmt-horizontal #nome{left:290px;right:24px;top:122px;text-align:left}
body.fmt-horizontal #ar{padding-left:0}
body.fmt-horizontal #tela{left:100px;right:100px;top:20px;bottom:34px}
body.fmt-horizontal #tt{top:56px}
body.fmt-horizontal #nums{top:86px}
body.fmt-horizontal #graf{right:auto;width:52%;top:150px;height:134px}
body.fmt-horizontal #pas{left:auto;right:14px;width:38%;top:158px}
body.fmt-horizontal #logo{bottom:12px}
</style>
<script>
${PRELUDIO_ADAPTAVEL}var C = "#2DD4BF", numeros = [], passos = [], barras = [], temFoto = false;
function q(s) { return document.querySelector(s); }
function partes(v) { var m = /^(.*?)(\\d+(?:[.,]\\d+)?)(.*)$/.exec(v || ""); if (!m) return null; var casas = (m[2].split(/[.,]/)[1] || "").length; return { antes: m[1], num: parseFloat(m[2].replace(",", ".")), casas: casas, depois: m[3], virgula: m[2].indexOf(",") >= 0 }; }
function fmt(p, k) { if (!p) return ""; var n = (p.num * k).toFixed(p.casas); if (p.virgula) n = n.replace(".", ","); return p.antes + n + p.depois; }
function montar(c) {
  c.foto = fotoDoMind(c.mind, c.foto); // mind oficial: sempre a imagem dele (12/10)
  C = corDoMind(c.mind, c.cor, "#2DD4BF");
  q("#fundo").style.background = "radial-gradient(70% 45% at 50% 32%," + C + "33 0%,transparent 70%)," + (c.fundo || "#04070F");
  q("#luz").style.background = "radial-gradient(closest-side," + C + ",transparent)";
  q("#onda").style.borderColor = C;
  temFoto = !!c.foto;
  if (temFoto) q("#img").src = c.foto; else { q("#img").style.display = "none"; var ini = q("#ini"); ini.style.display = "flex"; ini.textContent = String(c.mind || "?").charAt(0); ini.style.background = "linear-gradient(135deg," + C + "," + C + "88)"; }
  var nm = q("#nm"); nm.textContent = c.mind || ""; caber(nm, HORIZONTAL ? 326 : 320);
  var ar = q("#ar"); ar.textContent = c.area || ""; ar.style.color = C;
  q("#tnome").textContent = c.mind || "";
  var ta = q("#tarea"); ta.textContent = c.area || ""; ta.style.color = C; ta.style.background = C + "22";
  q("#tt").textContent = c.titulo || "";
  window.__pronto = c.pronto || "✓ pronto agora"; window.__fazendo = "● " + (c.mind || "mind") + " trabalhando…";
  var nums = q("#nums"); nums.innerHTML = ""; numeros = [];
  String(c.numeros || "").split("|").map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 3).forEach(function (x) {
    var i = x.lastIndexOf(":"), valor = i > 0 ? x.slice(0, i).trim() : x, rot = i > 0 ? x.slice(i + 1).trim() : "";
    var d = document.createElement("div"), s = document.createElement("span"), b = document.createElement("b");
    s.textContent = rot; d.appendChild(s); d.appendChild(b); nums.appendChild(d); caber(b, 86);
    numeros.push({ el: d, b: b, p: partes(valor), valor: valor });
  });
  var g = q("#graf"); g.innerHTML = ""; barras = [];
  var alt = [0.42, 0.55, 0.48, 0.66, 0.6, 0.78, 0.72, 0.9];
  alt.forEach(function (h, i) { var b = document.createElement("i"); b.style.height = (h * 100) + "%"; b.style.background = i === alt.length - 1 ? C : C + "55"; g.appendChild(b); barras.push(b); });
  var pas = q("#pas"); pas.innerHTML = ""; passos = [];
  String(c.passos || "").split("|").map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 3).forEach(function (x) {
    var d = document.createElement("div"), s = document.createElement("s"), t = document.createElement("span"); t.textContent = x; d.appendChild(s); d.appendChild(t); pas.appendChild(d); passos.push({ el: d, s: s });
  });
  q("#logo").src = c.logo || ""; q("#logo").style.display = c.logo ? "block" : "none";
}
function desenhar(t, dur) {
  var k = (dur || 8) / 8, T = function (x) { return x * k; }, s = saida(t, dur), u = (t - 0.333) * 30;
  // 1. o mind cai (6 quadros), amassa no chão, solta a onda de luz e passa a flutuar
  var mind = q("#mind"), corpo = q("#corpo");
  var queda = (t - 0.133) / 0.2, dy = 0, sx = 1, sy = 1, luz = 1;
  if (queda < 0) { mind.style.opacity = 0; } else {
    mind.style.opacity = 1;
    if (queda < 1) { dy = -173 * (1 - queda * queda); sx = 0.86; sy = 1.2; luz = 0.55; }
    else { var d = Math.exp(-u / 5) * Math.cos(u * 0.85); sx = 1 + 0.26 * d; sy = 1 - 0.32 * d; luz = 1 + 0.7 * Math.exp(-u / 4); dy = Math.sin(t * 30 / 16) * 190 * 0.035 * cl((u - 10) / 20); }
  }
  corpo.style.transform = "translateY(" + dy + "px) scale(" + sx + "," + sy + ") rotate(" + (u > 8 ? Math.sin(t * 30 / 22) * 3 : 0) + "deg)";
  corpo.style.filter = temFoto ? "brightness(" + luz + ")" : "";
  q("#sombra").style.transform = "scale(" + (queda < 1 ? 0.4 + 0.6 * cl(queda) : sx) + ")";
  var brilho = u < 0 ? 0.15 : 0.28 + 0.9 * Math.exp(-u / 5) + 0.06 * Math.sin(t * 30 / 9);
  q("#luz").style.opacity = brilho * 0.55;
  var on = q("#onda"), o = u >= 0 && u < 18 ? u / 18 : -1;
  on.style.display = o >= 0 ? "block" : "none";
  if (o >= 0) { var w = 190 * (0.8 + 2.6 * o), h = w * 0.28; on.style.width = w + "px"; on.style.height = h + "px"; on.style.left = (95 - w / 2) + "px"; on.style.top = (184 - h / 2) + "px"; on.style.opacity = 1 - o; }
  // 2. o nome entra grande ao lado (12–17 quadros depois)
  var ne = mov.firme(entre(t, 0.4, 0.62)), vai2 = mov.firme(entre(t, T(2.75), T(3.25))), nome = q("#nome");
  nome.style.opacity = ne * (1 - vai2); nome.style.transform = "translateY(" + ((1 - ne) * 24 - vai2 * 40) + "px)";
  // 3. o mind vira o avatar da tela do dn.os
  var vira = mov.firme(entre(t, T(2.85), T(3.45)));
  // vira o avatar no topo da tela (o lugar do avatar muda com o formato)
  mind.style.transform = "translate(" + ((HORIZONTAL ? -38 : -135) * vira) + "px," + ((HORIZONTAL ? -124 : -104) * vira) + "px) scale(" + (1 - 0.81 * vira) + ")";
  q("#luz").style.opacity = brilho * 0.55 * (1 - vira * 0.8); q("#sombra").style.opacity = 1 - vira;
  var tl = mov.assenta(t, T(2.95), 0.7), tela = q("#tela");
  tela.style.opacity = cl(tl * 1.6) * s;
  tela.style.transform = "translateY(" + (1 - tl) * 90 + "px) scale(" + (0.95 + 0.05 * tl) * (1 + 0.015 * vai(entre(t, T(3.6), dur))) + ")";
  mind.style.opacity = (queda < 0 ? 0 : 1) * s;
  var pr = t >= T(6.4);
  var sel = q("#sel"); sel.textContent = pr ? window.__pronto : window.__fazendo;
  sel.style.color = pr ? C : "#A8B3C7"; sel.style.borderColor = pr ? C : "#ffffff2a"; sel.style.background = pr ? C + "1f" : "transparent";
  sel.style.transform = "scale(" + (1 + 0.12 * Math.sin(entre(t, T(6.4), T(6.7)) * Math.PI)) + ")";
  var ti = mov.assenta(t, T(3.55), 0.5), tt = q("#tt"); tt.style.opacity = ti; tt.style.transform = "translateY(" + (1 - ti) * 10 + "px)";
  numeros.forEach(function (n, i) {
    var a = T(3.8) + i * 0.18, p = mola(entre(t, a, a + 0.3));
    n.el.style.opacity = cl(p * 3); n.el.style.transform = "scale(" + (0.86 + 0.14 * p) + ")";
    n.b.textContent = n.p ? fmt(n.p, mov.firme(entre(t, a, a + 0.75))) : n.valor;
  });
  var gp = mov.assenta(t, T(4.3), 0.4); q("#graf").style.opacity = gp;
  barras.forEach(function (b, i) { b.style.transform = "scaleY(" + mov.firme(entre(t, T(4.4) + i * 0.06, T(4.4) + i * 0.06 + 0.5)) + ")"; });
  passos.forEach(function (p, i) {
    var a = T(4.95) + i * 0.45, ap = mov.assenta(t, a, 0.4), ok = t >= a + 0.35;
    p.el.style.opacity = ap; p.el.style.transform = "translateX(" + (1 - ap) * -10 + "px)";
    p.s.textContent = ok ? "✓" : ""; p.s.style.borderColor = ok ? C : "#ffffff33"; p.s.style.borderTopColor = C; p.s.style.background = ok ? C + "33" : "transparent"; p.s.style.color = C;
    p.s.style.transform = ok ? "scale(" + (1 + 0.25 * Math.sin(entre(t, a + 0.35, a + 0.55) * Math.PI)) + ")" : "rotate(" + (t * 720) + "deg)";
    p.el.style.color = ok ? "#F0F4FF" : "#A8B3C7";
  });
  var lg = q("#logo"); lg.style.opacity = 0.85 * mov.assenta(t, 0.6, 0.6) * s;
}
</script>`,
  },
} satisfies Record<string, ModeloDeMotion>);

// ---------- cena de blocos (18/11): a cena que a Cora mais escrevia à mão, agora por campos.
// Em 36 projetos ela escreveu 76 cenas próprias (contra 52 de modelo) e ajustou cada uma 4,5 vezes em média, quase
// sempre mexendo no código (272 de 343 ajustes; 93 reescritas grandes). Cena de modelo: 1,2 ajuste. E quase todas as
// próprias são a mesma coisa: uma pilha de blocos (rótulo, título, número que conta, barra, lista, botão, logo)
// entrando em sequência. Aqui a pilha vem escrita num campo de texto; tipografia, margens, tempos e saída já vêm certos.
Object.assign(MODELOS_DE_MOTION, {
  blocos: {
    id: "blocos", nome: "Cena de blocos", duracao: 4.5,
    descricao: "Cena de tela cheia montada com blocos que entram em sequência, sem escrever código. No campo blocos, um bloco por trecho separado por | no formato tipo: conteúdo. Tipos: rotulo, titulo, texto, numero (conta até o valor; 100>48 conta de um ao outro; aceita R$, %, mil), barra (48 ou 100>48), barras (Jan 120, Fev 180, Mar 310), lista (itens separados por ;), botao, selo, linha, logo, imagem. *palavra* entre asteriscos sai em destaque. // separa partes: cada parte troca a tela (a seguinte entra enquanto a anterior sai). Até 5 blocos por parte e 4 partes. Use antes de escrever uma cena sua.",
    campos: [
      { chave: "blocos", rotulo: "Blocos (tipo: conteúdo, separados por | ; // troca de parte)", tipo: "texto", valor: "rotulo: tempo de edição por vídeo | numero: -52% | barra: 100>48 | texto: com a *Cora* no time" },
      { chave: "alinhamento", rotulo: "Alinhamento (vazio = esquerda; centro)", tipo: "texto", valor: "" },
      { chave: "posicao", rotulo: "Posição (vazio = meio; topo; baixo)", tipo: "texto", valor: "" },
      { chave: "imagem", rotulo: "Imagem (bloco imagem)", tipo: "midia", valor: "" },
      { chave: "logo", rotulo: "Logo (bloco logo)", tipo: "midia", valor: "" },
      { chave: "cor", rotulo: "Cor de destaque", tipo: "cor", valor: "#3D61FF" },
      { chave: "fundo", rotulo: "Fundo", tipo: "cor", valor: "#0A0A0A" },
    ],
    codigo: `<div id="palco"><div id="fundo"></div><div id="pilha" data-parte="blocos"></div></div>
<style>#palco{position:absolute;left:0;top:0;width:360px;height:640px;transform:scale(3);transform-origin:0 0;overflow:hidden}
#fundo{position:absolute;inset:0}
#pilha{position:absolute;left:30px;right:30px;top:0;bottom:0}
.parte{position:absolute;left:0;right:0;display:flex;flex-direction:column;align-items:flex-start;gap:16px}
.parte.centro{align-items:center;text-align:center}
.b{position:relative;max-width:100%}
.rotulo{font:600 11.5px/1.3 Inter,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#9aa3b8}
.titulo{font:700 46px/1.02 Rajdhani,sans-serif;color:#fff;text-wrap:balance}
.titulo em,.texto em{font-family:'Playfair Display',serif;font-style:italic;font-weight:600}
.texto{font:500 18px/1.35 Inter,sans-serif;color:#d5dae8;text-wrap:balance}
.numero{font:700 112px/.95 Rajdhani,sans-serif;color:#fff;white-space:nowrap}
.barra{width:100%;display:flex;align-items:center;gap:10px}
.barra i{flex:1;height:10px;border-radius:99px;background:#232838;overflow:hidden;position:relative;display:block}
.barra i u{position:absolute;left:0;top:0;bottom:0;border-radius:99px}
.barra span{font:600 14px Inter,sans-serif;font-variant-numeric:tabular-nums;color:#fff;min-width:46px;text-align:right}
.barras{width:100%;height:170px;display:flex;align-items:flex-end;gap:12px}
.barras div{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:6px}
.barras i{width:100%;border-radius:6px 6px 2px 2px;transform-origin:50% 100%;display:block}
.barras b{font:600 12px Inter,sans-serif;font-variant-numeric:tabular-nums;color:#fff}
.barras span{font:500 11px Inter,sans-serif;color:#7d8597;white-space:nowrap}
.lista{display:flex;flex-direction:column;gap:11px;font:500 18px/1.3 Inter,sans-serif;color:#fff;text-align:left}
.lista div{display:flex;gap:10px;align-items:flex-start}
.lista u{width:18px;height:18px;margin-top:3px;border-radius:50%;flex:none;display:flex;align-items:center;justify-content:center;font:700 11px Inter,sans-serif;color:#fff;text-decoration:none}
.botao{padding:10px 20px;border-radius:99px;font:600 15px Inter,sans-serif;color:#fff}
.selo{padding:7px 16px;border-radius:99px;font:500 13px Inter,sans-serif;color:#fff}
.linha{height:3px;width:120px;border-radius:2px;transform-origin:0 50%}
.centro .linha{transform-origin:50% 50%}
.logo{height:26px;width:auto}
.imagem{width:100%;max-height:230px;border-radius:14px;object-fit:cover}
</style>
<script>
var PS = [], C;
function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }
function destaque(s, cor) { return esc(s).replace(/\\*([^*]+)\\*/g, '<em style="color:' + cor + '">$1</em>'); }
function num(x) { var s = String(x).replace(/[^0-9,.]/g, ""); if (/,/.test(s)) s = s.replace(/\\./g, "").replace(",", "."); else if (/^\\d{1,3}(\\.\\d{3})+$/.test(s)) s = s.replace(/\\./g, ""); return Number(s) || 0; }
function casasDe(x) { var m = /,(\\d+)\\s*$/.exec(String(x).replace(/[^0-9,.]/g, "")); return m ? m[1].length : 0; }
function par(s) { var m = String(s).split(">"); return m.length > 1 ? [num(m[0]), num(m[1])] : [0, num(m[0])]; }
function montar(c) {
  C = c; var cor = c.cor || "#3D61FF";
  document.getElementById("fundo").style.background = "radial-gradient(120% 70% at 50% 30%, " + cor + "2e 0%, transparent 62%), " + (c.fundo || "#0A0A0A");
  var pilha = document.getElementById("pilha"); pilha.innerHTML = ""; PS = [];
  var centro = /centro/i.test(c.alinhamento || ""), pos = /topo/i.test(c.posicao || "") ? "topo" : /baixo/i.test(c.posicao || "") ? "baixo" : "meio";
  String(c.blocos || "").split("//").slice(0, 4).forEach(function (trecho) {
    var itens = trecho.split("|").map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 5);
    if (!itens.length) return;
    var el = document.createElement("div"); el.className = "parte" + (centro ? " centro" : "");
    // área segura do Reels: nada acima de 11% nem abaixo de 76% da altura
    if (pos === "topo") el.style.top = "78px"; else if (pos === "baixo") el.style.bottom = "164px"; else { el.style.top = "44%"; el.style.transform = "translateY(-50%)"; }
    pilha.appendChild(el);
    var blocos = [];
    itens.forEach(function (item) {
      var m = /^([A-Za-zÀ-ú]+)\\s*:\\s*([\\s\\S]*)$/.exec(item), tipo = m ? m[1].toLowerCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g, "") : "", txt = m ? m[2].trim() : item;
      if (!/^(rotulo|titulo|texto|numero|barra|barras|lista|botao|selo|linha|logo|imagem)$/.test(tipo)) { tipo = /^(linha|logo|imagem)$/i.test(item) ? item.toLowerCase() : "texto"; txt = tipo === "texto" ? item : ""; }
      var e = document.createElement(tipo === "logo" || tipo === "imagem" ? "img" : "div"), b = { e: e, tipo: tipo };
      e.className = "b " + tipo;
      if (tipo === "rotulo") e.textContent = txt;
      else if (tipo === "titulo") { e.innerHTML = destaque(txt, cor); var n = txt.replace(/\\*/g, "").length; e.style.fontSize = (n <= 10 ? 66 : n <= 16 ? 54 : n <= 22 ? 46 : n <= 44 ? 40 : 32) + "px"; }
      else if (tipo === "texto") e.innerHTML = destaque(txt, cor);
      else if (tipo === "numero") {
        var q = /^([^0-9]*)([0-9][0-9.,]*)(?:\\s*>\\s*([0-9][0-9.,]*))?([\\s\\S]*)$/.exec(txt);
        if (q) { b.pre = q[1]; b.de = q[3] ? num(q[2]) : 0; b.ate = num(q[3] || q[2]); b.casas = casasDe(q[3] || q[2]); b.pos = q[4]; } else { b.pre = txt; b.de = b.ate = 0; b.casas = 0; b.pos = ""; b.fixo = true; }
        e.textContent = b.pre + b.ate.toLocaleString("pt-BR", { minimumFractionDigits: b.casas, maximumFractionDigits: b.casas }) + b.pos; caber(e, 300);
      } else if (tipo === "barra") {
        var p2 = par(txt); b.de = p2[0]; b.ate = p2[1];
        e.innerHTML = "<i><u></u></i><span></span>"; b.u = e.querySelector("u"); b.s = e.querySelector("span"); b.u.style.background = cor;
      } else if (tipo === "barras") {
        var dados = txt.split(/[,;]/).map(function (x) { x = x.trim(); var k = /^(.*?)\\s*(-?[0-9][0-9.,]*)\\s*([^0-9]*)$/.exec(x); return k ? { r: k[1].trim(), v: num(k[2]), t: k[2] + k[3] } : null; }).filter(Boolean).slice(0, 6);
        var maior = Math.max.apply(null, dados.map(function (d) { return d.v; }).concat([1]));
        b.is = [];
        dados.forEach(function (d, j) {
          var col = document.createElement("div"), v = document.createElement("b"), i = document.createElement("i"), r = document.createElement("span");
          v.textContent = d.t.trim(); r.textContent = d.r; i.style.height = Math.max(6, Math.round(110 * d.v / maior)) + "px"; i.style.background = j === dados.length - 1 ? cor : "#2a2f40";
          col.appendChild(v); col.appendChild(i); col.appendChild(r); e.appendChild(col); b.is.push({ i: i, v: v, r: r });
        });
      } else if (tipo === "lista") {
        b.is = [];
        txt.split(";").map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 5).forEach(function (x) {
          var l = document.createElement("div"), u = document.createElement("u"), s = document.createElement("span");
          u.textContent = "\\u2713"; u.style.background = cor; s.innerHTML = destaque(x, cor); l.appendChild(u); l.appendChild(s); e.appendChild(l); b.is.push(l);
        });
      } else if (tipo === "botao") { e.textContent = txt; e.style.background = cor; }
      else if (tipo === "selo") { e.textContent = txt; e.style.border = "1px solid " + cor + "88"; e.style.background = cor + "22"; }
      else if (tipo === "linha") e.style.background = cor;
      else if (tipo === "logo") { if (!c.logo) return; e.alt = ""; e.src = c.logo; }
      else if (tipo === "imagem") { if (!c.imagem) return; e.alt = ""; e.src = c.imagem; }
      el.appendChild(e); blocos.push(b);
    });
    if (blocos.length) PS.push({ el: el, blocos: blocos, meio: pos === "meio" }); else pilha.removeChild(el);
  });
}
function desenhar(t, dur) {
  if (!PS.length) return;
  // cada parte fica o tempo do seu peso (mais blocos, mais tempo)
  var pesos = PS.map(function (p) { return 1.2 + p.blocos.length * 0.45; }), total = pesos.reduce(function (a, b) { return a + b; }, 0), t0 = 0;
  PS.forEach(function (p, k) {
    var a = t0, fim = t0 + dur * pesos[k] / total; t0 = fim;
    var ultima = k === PS.length - 1, sai = ultima ? saida(t, dur) : 1 - vai(entre(t, fim - 0.3, fim - 0.02));
    // a parte seguinte começa a entrar 0,2 s antes de a anterior acabar de sair (sem tela vazia na troca)
    var e0 = k === 0 ? 0.1 : a - 0.2, dentro = t >= e0 - 0.02 && (ultima || t <= fim);
    p.el.style.display = dentro ? "flex" : "none";
    if (!dentro) return;
    var segura = Math.max(0.6, Math.min(1.3, (fim - a) * 0.34));
    p.blocos.forEach(function (b, i) {
      var ini = e0 + i * 0.2, en = mov.assenta(t, ini, 0.55);
      b.e.style.opacity = cl(en * 1.4) * sai;
      b.e.style.transform = "translateY(" + ((1 - en) * 16 - (1 - sai) * 12) + "px)";
      var n = suave(entre(t, ini + 0.15, ini + 0.15 + segura));
      if (b.tipo === "numero" && !b.fixo) b.e.textContent = b.pre + mov.contar(b.de, b.ate, n, b.casas) + b.pos;
      else if (b.tipo === "barra") { var v = b.de + (b.ate - b.de) * n; b.u.style.width = Math.max(0, Math.min(100, v)) + "%"; b.s.textContent = Math.round(v) + "%"; }
      else if (b.tipo === "barras") b.is.forEach(function (x, j) { var g = mov.firme(entre(t, ini + 0.1 + j * 0.14, ini + 0.65 + j * 0.14)); x.i.style.transform = "scaleY(" + g + ")"; x.v.style.opacity = cl(g * 2 - 1); x.r.style.opacity = cl(g * 2); });
      else if (b.tipo === "lista") b.is.forEach(function (l, j) { var g = suave(entre(t, ini + j * 0.28, ini + 0.4 + j * 0.28)); l.style.opacity = g; l.style.transform = "translateX(" + (1 - g) * -14 + "px)"; });
      else if (b.tipo === "linha") b.e.style.transform = "translateY(" + (-(1 - sai) * 12) + "px) scaleX(" + suave(entre(t, ini, ini + 0.6)) + ")";
    });
  });
}
</script>`,
  },
} satisfies Record<string, ModeloDeMotion>);

/** O que a cena usa: o código (próprio ou do modelo) e os campos com os valores do efeito por cima dos do modelo. */
/** Deslocamento de cada parte arrastada no editor (frações do quadro), só nomes simples e números. */
export function partesDoEfeito(p: Record<string, unknown>): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {};
  const bruto = p.partes_motion;
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return out;
  for (const [k, v] of Object.entries(bruto as Record<string, unknown>)) {
    if (!/^[a-z0-9_-]{1,30}$/i.test(k) || !Array.isArray(v)) continue;
    const [x, y] = v.map(Number);
    if (Number.isFinite(x) && Number.isFinite(y) && (x || y)) out[k] = [Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, y))];
  }
  return out;
}

export function cenaDoEfeito(p: Record<string, unknown>): { codigo: string; campos: CampoMotion[]; modelo?: ModeloDeMotion } {
  const proprio = typeof p.codigo === "string" && p.codigo.trim() ? p.codigo : "";
  const modelo = !proprio ? MODELOS_DE_MOTION[String(p.modelo || "abertura")] ?? MODELOS_DE_MOTION.abertura : undefined;
  const base = modelo?.campos ?? [];
  const dados = Array.isArray(p.campos_motion) ? (p.campos_motion as Partial<CampoMotion>[]) : [];
  const campos: CampoMotion[] = base.map((c) => ({ ...c }));
  for (const d of dados) {
    if (!d || typeof d.chave !== "string" || !/^[a-z_][a-z0-9_]{0,30}$/i.test(d.chave)) continue;
    const i = campos.findIndex((c) => c.chave === d.chave);
    const tipo: TipoDeCampoMotion = d.tipo === "cor" || d.tipo === "midia" ? d.tipo : "texto";
    const novo = { chave: d.chave, rotulo: String(d.rotulo || campos[i]?.rotulo || d.chave), tipo: i >= 0 ? campos[i].tipo : tipo, valor: String(d.valor ?? "") };
    if (i >= 0) campos[i] = novo; else campos.push(novo);
  }
  return { codigo: proprio || modelo!.codigo, campos, modelo };
}

/** Kit do vídeo (14/11): no modelo, o campo de cor que ainda está com o azul ou o amarelo de fábrica vira a cor do kit;
    campo que a pessoa (ou o mind) preencheu fica como está. Cena com código próprio usa KIT.cor / var(--kit-cor). */
const COR_DE_FABRICA = new Set(["#3D61FF", "#FFE14D"]);
export function camposComKit(p: Record<string, unknown>, cena: { campos: CampoMotion[]; modelo?: ModeloDeMotion }): CampoMotion[] {
  const cor = typeof p.kit_cor === "string" ? p.kit_cor : "";
  if (!cor || !cena.modelo) return cena.campos;
  const mexidos = new Set((Array.isArray(p.campos_motion) ? (p.campos_motion as Partial<CampoMotion>[]) : []).map((d) => d?.chave));
  return cena.campos.map((c) => (c.tipo === "cor" && !mexidos.has(c.chave) && COR_DE_FABRICA.has(c.valor.toUpperCase()) ? { ...c, valor: cor } : c));
}

/** A cena roda no dn.os da própria dn.ia? (no remix do cliente, nada da dn.ia aparece sozinho, 24/10) */
function ehDnosDaDnia(): boolean {
  try {
    const w = globalThis as unknown as { __dnosEndereco?: string; location?: { origin?: string } };
    const endereco = String(w.__dnosEndereco || w.location?.origin || "");
    return /^https:\/\/dnos\.dnia\.ai\/?$/.test(endereco);
  } catch {
    return false;
  }
}

/** Valores que a cena recebe em montar(c): mídia vira endereço. "logo" vazio = logo da dn.ia só no dn.os da dn.ia; no cliente fica sem logo. */
export function valoresDaCena(campos: CampoMotion[], midias?: Record<string, { url: string }>): Record<string, string> {
  const v: Record<string, string> = {};
  const logoPadrao = ehDnosDaDnia() ? LOGO_DNIA : "";
  // Mídia: id de uma mídia do projeto ou, desde 12/10, um endereço https direto (ex.: a foto pública de um mind).
  for (const c of campos) v[c.chave] = c.tipo === "midia" ? (midias?.[c.valor]?.url ?? (/^https:\/\/\S+$/.test(c.valor) ? c.valor : (c.chave === "logo" ? logoPadrao : ""))) : c.valor;
  return v;
}

// ---------- no navegador (prévia e motor)
type Desenho = (tl: number, dur: number, tg: number) => string;
const esperas = new Set<Promise<void>>();
/** Outras cenas (catálogo de animações, 28/11) pedem ao motor que espere antes da foto, pelo mesmo caminho (":m"). */
export function esperarAntesDaFoto(p: Promise<unknown>) { esperas.add(p.then(() => undefined, () => undefined)); }
/** Motor: espera todas as cenas desenharem o quadro pedido (a prévia não espera). */
export function esperarMotion(): Promise<void> {
  const lista = [...esperas]; esperas.clear();
  return Promise.all(lista).then(() => undefined);
}

/** Onde o quadro 1080×1920 da cena fica num vídeo de outra proporção (07/10, QA: no 1:1 o "Nome na tela" saía do
    quadro e no 16:9 o título cobria o rosto). Por cima do vídeo: a cena inteira cabe, centrada; de tela cheia: cobre,
    centrada. No vertical: escala da largura, sem deslocamento (como sempre foi). */
export function encaixeDaCena(escala: number, proporcao: number, porCima: boolean, quadro: { w: number; h: number } = { w: 1080, h: 1920 }) {
  const W = 1080 * escala, H = W * proporcao;
  const s = porCima ? Math.min(W / quadro.w, H / quadro.h) : Math.max(W / quadro.w, H / quadro.h);
  return { s, left: (W - quadro.w * s) / 2, top: (H - quadro.h * s) / 2, W, H };
}

export function montarMotion(raiz: HTMLElement, p: Record<string, unknown>, escala: number, midias?: Record<string, { url: string }>, proporcao = 1920 / 1080): Desenho {
  const doc = raiz.ownerDocument, win = doc.defaultView!;
  const motor = !!(win as unknown as { __dnosMotor?: boolean }).__dnosMotor;
  const cena = cenaDoEfeito(p);
  const porCima = !!cena.modelo?.porCima || p.por_cima === true || p.por_cima === "sim";
  const quadro = cenaAdaptavel(cena.codigo) ? quadroDaCena(proporcao) : { w: 1080, h: 1920 };
  const enc = encaixeDaCena(escala, proporcao, porCima, quadro);
  // fração do quadro da cena → fração do vídeo (e o contrário para o arrasto)
  const fx = (quadro.w * enc.s) / enc.W, fy = (quadro.h * enc.s) / enc.H;
  const paraVideo = (b: { x: number; y: number; w: number; h: number }) => ({ x: enc.left / enc.W + b.x * fx, y: enc.top / enc.H + b.y * fy, w: b.w * fx, h: b.h * fy });
  const f = doc.createElement("iframe");
  f.setAttribute("sandbox", "allow-scripts");
  f.setAttribute("aria-hidden", "true");
  f.setAttribute("title", "cena animada");
  f.tabIndex = -1;
  f.style.cssText = `position:absolute;left:${enc.left}px;top:${enc.top}px;width:${quadro.w}px;height:${quadro.h}px;border:0;margin:0;transform:scale(${enc.s});transform-origin:0 0;pointer-events:none;background:transparent;color-scheme:normal`;
  // as partes movidas ficam salvas em frações do vídeo; a cena trabalha em frações do quadro dela
  const partes = Object.fromEntries(Object.entries(partesDoEfeito(p)).map(([k, [x, y]]) => [k, [x / fx, y / fy] as [number, number]]));
  const kit: KitDaCena | null = typeof p.kit_fonte === "string" || typeof p.kit_cor === "string" ? { fonte: p.kit_fonte as string | undefined, cor: p.kit_cor as string | undefined } : null;
  f.srcdoc = documentoDaCena(cena.codigo, valoresDaCena(camposComKit(p, cena), midias), partes, motor, quadro, kit);
  raiz.appendChild(f);
  // alças invisíveis por cima de cada parte (o editor não enxerga dentro do iframe): o arrasto da prévia
  // pega a alça (data-parte) e manda o deslocamento para a cena ao vivo (__arrastar)
  const alcas = new Map<string, HTMLElement>();
  const caixa = doc.createElement("div");
  caixa.style.cssText = "position:absolute;display:none;pointer-events:none";
  raiz.appendChild(caixa);
  const pos = (el: HTMLElement, b: { x: number; y: number; w: number; h: number }) => {
    el.style.left = `${(b.x * 100).toFixed(3)}%`; el.style.top = `${(b.y * 100).toFixed(3)}%`;
    el.style.width = `${(b.w * 100).toFixed(3)}%`; el.style.height = `${(b.h * 100).toFixed(3)}%`;
  };
  const receberPartes = (partes: { nome: string; x: number; y: number; w: number; h: number }[], cx: { x: number; y: number; w: number; h: number } | null) => {
    if (cx) { pos(caixa, paraVideo(cx)); caixa.style.display = "block"; } else caixa.style.display = "none";
    const vistos = new Set<string>();
    for (const pt of partes) {
      if (!/^[a-z0-9_-]{1,30}$/i.test(pt.nome)) continue;
      vistos.add(pt.nome);
      let a = alcas.get(pt.nome);
      if (!a) {
        a = doc.createElement("div");
        a.dataset.parte = pt.nome;
        a.style.cssText = "position:absolute;pointer-events:none";
        (a as HTMLElement & { __arrastar?: (dx: number, dy: number) => void }).__arrastar = (dx, dy) =>
          f.contentWindow?.postMessage({ motion: 1, tipo: "arrastar", nome: pt.nome, dx: dx / fx, dy: dy / fy }, "*");
        raiz.appendChild(a); alcas.set(pt.nome, a);
      }
      pos(a, paraVideo(pt));
    }
    for (const [n, a] of alcas) if (!vistos.has(n)) { a.remove(); alcas.delete(n); }
  };
  let avisarPronto: () => void = () => {};
  const pronto = new Promise<void>((ok) => { avisarPronto = ok; win.setTimeout(ok, 20_000); });
  const feitos = new Map<number, () => void>();
  const ouvir = (ev: MessageEvent) => {
    if (!f.isConnected) { win.removeEventListener("message", ouvir); return; }
    if (ev.source !== f.contentWindow) return;
    const m = ev.data as { motion?: number; tipo?: string; n?: number; erro?: string };
    if (!m || m.motion !== 1) return;
    if (m.tipo === "pronto") avisarPronto();
    else if (m.tipo === "desenhou" && typeof m.n === "number") { feitos.get(m.n)?.(); feitos.delete(m.n); }
    else if (m.tipo === "partes") receberPartes((m as unknown as { partes: { nome: string; x: number; y: number; w: number; h: number }[] }).partes ?? [], (m as unknown as { caixa: { x: number; y: number; w: number; h: number } | null }).caixa ?? null);
    else if (m.tipo === "erro") console.warn(`cena animada: ${m.erro}`);
  };
  win.addEventListener("message", ouvir);
  let n = 0;
  return (tl, dur) => {
    const k = ++n;
    // o prazo de cada quadro só conta depois que a cena carregou (fontes e imagens)
    if (motor) esperas.add(new Promise<void>((ok) => { feitos.set(k, ok); void pronto.then(() => win.setTimeout(ok, 8000)); }));
    void pronto.then(() => f.contentWindow?.postMessage({ motion: 1, tipo: "desenhar", t: tl, dur, n: k }, "*"));
    return `m${tl.toFixed(3)}`;
  };
}

/** O que a Cora lê no catálogo: o contrato e os modelos (o código só quando pede a receita motion). */
export const CONTRATO_DA_CENA = [
  "A cena é HTML + <style> + <script> num quadro de 1080×1920 px. Fundo: pinte o quadro inteiro (cena de tela cheia) ou deixe transparente (por cima do vídeo).",
  "Formato (12/10): se o código ler FORMATO, a cena recebe o quadro na proporção do vídeo — FORMATO = {w, h, orientacao: vertical|horizontal|quadrado} (16:9 = 1920×1080, 1:1 = 1080×1080). Monte o layout para a orientação; sem ler FORMATO, a cena fica 1080×1920 e num vídeo deitado é cortada.",
  "Minds: fotoDoMind(nome) devolve a imagem oficial (fundo transparente) e corDoMind(nome, cor, padrao) a cor oficial de cada um dos 8 minds — use sempre, nunca desenhe um mind como letra ou ícone.",
  "function montar(c) roda uma vez com os valores dos campos (c.titulo, c.cor…; campo midia chega como endereço da imagem). function desenhar(t, dur) roda a cada quadro: t = segundos desde o início da cena.",
  "Só o tempo manda: posições, opacidade e escala calculadas a partir de t. Nada de animação/transition CSS, setTimeout, setInterval, requestAnimationFrame, Date ou Math.random sem semente — o vídeo final é gravado quadro a quadro e tem que sair igual à prévia.",
  "Ajudas prontas: entre(t,a,b) vai de 0 a 1 entre a e b; suave(x) desacelera; vai(x) entra e sai macio; mola(x) passa um pouco e volta; cl(x) prende em 0..1; saida(t,dur) some nos últimos 0,6 s; caber(el, largura) diminui a letra até caber.",
  "Biblioteca de movimento em mov (use no lugar de curvas feitas à mão): mov.assenta(t, inicio, dur) entra e assenta sem passar do ponto — padrão para texto e blocos; mov.quique(t, inicio, dur) passa um pouco e volta — só para botão, ícone ou selo; mov.rapido(x) e mov.firme(x) curvas de saída rápida; mov.kf(t, [[0,0],[0.4,1],[2,1],[2.3,0]]) valor por tempos-chave (números ou listas); mov.cada(t, i, inicio, passo, dur) progresso do item i, escalonado; mov.palavras(el, texto) quebra em palavras com máscara e devolve os spans, e mov.subir(span, p) faz a palavra subir de trás da linha; mov.mascara(el, p, 'direita'|'esquerda'|'cima'|'baixo') revela por recorte; mov.inundar(el, p, x, y) cor que se espalha em círculo a partir de um ponto (em %; boa transição); mov.digitar(texto, p) e mov.contar(de, ate, p, casas) para digitação e número subindo (formato pt-BR); mov.camera(el, t, dur, zoom) aproximação lenta com leve deriva — dá vida a uma cena parada; mov.deriva(t, amp, s) flutuação suave; mov.por(el, {x, y, s, r, o}) aplica posição, escala, giro e opacidade de uma vez; mov.mix(a, b, p) e mov.corEntre('#hex', '#hex', p) misturam número e cor; mov.semente(n) dá um sorteio que se repete igual em todo quadro.",
  "Roteiro de uma cena sua, nesta ordem: (1) intenção numa frase e a palavra da fala em que a cena entra; (2) zona: por cima do vídeo, use o topo (de 12% a 28% da altura) ou logo abaixo do rosto (de 55% a 64%), deixando a legenda (perto de 69%) livre; em vídeo em pé nada acima de 11% nem abaixo de 76% (a interface do Instagram cobre); nada cobre o rosto; (3) paleta com papel: um fundo, uma cor de texto e um único acento; duas fontes no máximo; (4) tempos: entra em 0,3 a 0,6 s, cada texto parado pelo menos 1,2 s, o dado principal (número, total, nome do produto) parado pelo menos 1,5 s, sai em 0,3 s; a parte seguinte entra enquanto a anterior sai (nunca tela vazia); (5) movimento: texto entra por máscara (mov.palavras + mov.subir) ou mov.assenta, nunca girando nem quicando; um objeto liga uma parte à outra (a linha que vira sublinhado, o círculo que vira botão); (6) proibido: animação CSS, piscar, arco-íris, emoji como desenho, sombra pesada, mais de três coisas mexendo ao mesmo tempo, texto encostado na borda (margem de 60 px); (7) conferir os quadros (logo após a entrada, no meio, no meio de cada troca de parte e 0,3 s antes do fim) com gerar imagem antes de mostrar; nomes com a grafia da marca (dn.os, dn.sheets minúsculos, nunca em caixa alta) e 48 px entre blocos, inclusive o logo.",
  "Fontes da marca já carregadas: Rajdhani (títulos), Inter (texto), Playfair Display itálico (destaque), JetBrains Mono (rótulos), Sora. Azul #3D61FF, fundo #0A0A0A. Sem internet: imagens só pelos campos midia.",
  "Kit do vídeo (14/11): com kit no projeto, a cena recebe KIT = {fonte, cor} e as variáveis CSS --kit-fonte e --kit-cor. Escreva os títulos e textos em Rajdhani, Inter ou Sora como sempre — elas viram a letra do kit sozinhas — e use var(--kit-cor, #3D61FF) na cor de destaque. Não escolha outra família nem outra cor de destaque sem motivo: o vídeo tem uma letra e uma cor.",
  "Todo texto que a pessoa pode querer trocar vira campo em campos_motion (chave, rotulo, tipo texto|cor|midia, valor) — aparece no painel do editor.",
];
export function catalogoDeMotion(comCodigo: boolean) {
  return {
    como_funciona: CONTRATO_DA_CENA,
    como_usar: "operar → {tipo: efeito, receita: motion, duracao, parametros: {modelo: <id>, campos_motion: [{chave, valor}]}} para usar um modelo; ou parametros: {codigo: <a cena inteira>, campos_motion: [{chave, rotulo, tipo, valor}]} para uma cena sua (parta do código de um modelo: acao catalogo com receita motion)",
    modelos: Object.values(MODELOS_DE_MOTION).map((m) => ({ id: m.id, nome: m.nome, descricao: m.descricao, duracao: m.duracao,
      campos: m.campos.map(({ chave, rotulo, tipo, valor }) => ({ chave, rotulo, tipo, padrao: tipo === "midia" ? "" : valor })), ...(comCodigo ? { codigo: m.codigo } : {}) })),
  };
}
