import React from 'react';
import {AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, interpolate, random, spring, staticFile, useCurrentFrame, useVideoConfig, Easing} from 'remotion';

export type Escena = {
  tipo: 'clip' | 'cuenta' | 'regalo' | 'familia' | 'fecha' | 'texto' | 'foto' | 'mitad'; antes?: string; cambia?: number; seg: number; img?: string; cta2?: string; contener?: boolean; barras?: boolean; entra?: boolean;
  clip?: string; desde?: number; vel?: number; zoom?: [number, number];
  titulo?: string; sub?: string; kicker?: string; cta?: string; pos?: 'arriba' | 'centro' | 'abajo'; flash?: number; entraTexto?: number; cine?: boolean;
  ap?: number; gancho?: string; ganchoY?: number; sello?: boolean;
  cx?: number; cy?: number; explota?: number; modelo?: string; precio?: string; etiqueta?: string; color?: string; grande?: boolean; auto?: string; fondo?: string;
};
export type Props = {fps: number; voz: string | null; apertura?: string; tono?: string; escenas: Escena[]};

const F = '"Inter Display", Inter, "Noto Color Emoji", sans-serif';
const ORO = '#f5c542';
const ORO_GRAD = 'linear-gradient(180deg, #fff3c4 0%, #f5c542 45%, #b8860b 100%)';
const ROJO = '#c1121f';
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ease = Easing.bezier(0.22, 1, 0.36, 1);

/* ---------- acabado cinematográfico ---------- */
const Grano: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{mixBlendMode: 'overlay', opacity: 0.2, pointerEvents: 'none'}}>
      <svg width="1080" height="1920">
        <filter id={`g${f}`}><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={f % 50} /><feColorMatrix type="saturate" values="0" /></filter>
        <rect width="100%" height="100%" filter={`url(#g${f})`} />
      </svg>
    </AbsoluteFill>
  );
};
const Vineta: React.FC = () => <AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 45%, transparent 45%, #000c 100%)', pointerEvents: 'none'}} />;
const Grade: React.FC = () => (
  <>
    <AbsoluteFill style={{background: 'linear-gradient(180deg, #0b3d4a 0%, transparent 45%, transparent 60%, #ff8a3d 100%)', mixBlendMode: 'soft-light', opacity: 0.55}} />
    <AbsoluteFill style={{background: 'linear-gradient(0deg, #000d, transparent 40%)'}} />
  </>
);
const Barras: React.FC<{on: boolean}> = ({on}) => {
  const f = useCurrentFrame();
  const h = on ? 210 : interpolate(f, [0, 12], [210, 0], {...clamp, easing: ease});
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      <div style={{position: 'absolute', top: 0, left: 0, right: 0, height: h, background: '#000'}} />
      <div style={{position: 'absolute', bottom: 0, left: 0, right: 0, height: h, background: '#000'}} />
    </AbsoluteFill>
  );
};
const Destello: React.FC<{en?: number; dur?: number}> = ({en = 0, dur = 14}) => {
  const f = useCurrentFrame() - en;
  const o = interpolate(f, [0, 3, dur], [0, 0.85, 0], clamp);
  const x = interpolate(f, [0, dur], [-300, 1300], clamp);
  return (
    <AbsoluteFill style={{pointerEvents: 'none', mixBlendMode: 'screen', opacity: o}}>
      <div style={{position: 'absolute', left: x - 400, top: -200, width: 800, height: 2400, transform: 'rotate(18deg)',
        background: 'linear-gradient(90deg, transparent, #ffb34766, #fff2d0cc, #ff6b3544, transparent)', filter: 'blur(30px)'}} />
    </AbsoluteFill>
  );
};
const Nieve: React.FC<{n?: number}> = ({n = 55}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      {Array.from({length: n}).map((_, i) => {
        const z = random(`z${i}`);
        const s = 4 + z * 16;
        const y = ((random(`y${i}`) * 2100 + f * (1.5 + z * 4)) % 2100) - 100;
        const x = random(`x${i}`) * 1080 + Math.sin((f + i * 20) / 28) * 18;
        return <div key={i} style={{position: 'absolute', left: x, top: y, width: s, height: s, borderRadius: '50%', background: '#fff', opacity: 0.35 + z * 0.5, filter: `blur(${z > 0.8 ? 3 : 1}px)`}} />;
      })}
    </AbsoluteFill>
  );
};

/* ---------- textos ---------- */
const Kicker: React.FC<{t: string; d?: number}> = ({t, d = 0}) => {
  const f = useCurrentFrame();
  const o = interpolate(f - d, [0, 12], [0, 1], clamp);
  const ls = interpolate(f - d, [0, 25], [24, 10], {...clamp, easing: ease});
  return (
    <div style={{display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 22, opacity: o, color: ORO, fontFamily: F, fontWeight: 700, fontSize: 30, letterSpacing: ls}}>
      <span style={{width: 70, height: 2, background: ORO}} />{t}<span style={{width: 70, height: 2, background: ORO}} />
    </div>
  );
};
const Titulo: React.FC<{e: Escena}> = ({e}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const d = Math.round((e.entraTexto ?? 0.15) * fps);
  const p = interpolate(f - d, [0, 18], [0, 1], {...clamp, easing: ease});
  const p2 = interpolate(f - d - 10, [0, 18], [0, 1], {...clamp, easing: ease});
  const p3 = spring({frame: f - d - 22, fps, config: {damping: 12}});
  const top = e.pos === 'abajo' ? 1230 : e.pos === 'centro' ? 700 : (e.cine ? 260 : 300);
  return (
    <AbsoluteFill style={{alignItems: 'center', fontFamily: F}}>
      <div style={{position: 'absolute', top, width: 960, textAlign: 'center'}}>
        {e.kicker ? <Kicker t={e.kicker} d={d - 6} /> : null}
        {e.titulo ? <div style={{marginTop: 18, color: '#fff', fontWeight: 900, fontSize: 92, lineHeight: 1.02, letterSpacing: -2, opacity: p,
          transform: `translateY(${(1 - p) * 50}px)`, filter: `blur(${(1 - p) * 10}px)`, textShadow: '0 8px 30px #000c'}}>{e.titulo}</div> : null}
        {e.sub ? <div style={{marginTop: 18, color: '#ffffffdd', fontWeight: 600, fontSize: 50, fontStyle: 'italic', opacity: p2, transform: `translateY(${(1 - p2) * 30}px)`, textShadow: '0 4px 18px #000'}}>{e.sub}</div> : null}
        {e.cta ? <div style={{marginTop: 54, display: 'inline-block', background: ORO_GRAD, color: '#1a1200', padding: '22px 46px', borderRadius: 36,
          transform: `scale(${p3 * (1 + Math.sin(f / 5) * 0.03)})`, boxShadow: '0 0 60px #f5c54299, 0 12px 30px #000a'}}>
          {e.cta.split('|').map((l, i) => <div key={i} style={{fontWeight: i ? 700 : 900, fontSize: i ? 44 : 64, letterSpacing: i ? 1 : -1, lineHeight: 1.15}}>{l}</div>)}
        </div> : null}
        {e.cta2 ? <div style={{marginTop: 34, color: '#fff', fontWeight: 900, fontSize: 56, letterSpacing: 3, textShadow: '0 4px 20px #000',
          opacity: spring({frame: f - d - 34, fps, config: {damping: 14}}), transform: `translateY(${Math.sin(f / 4) * 6}px)`}}>{e.cta2}</div> : null}
      </div>
    </AbsoluteFill>
  );
};

/* ---------- escenas ---------- */
const Entrada: React.FC<{children: React.ReactNode}> = ({children}) => {
  const f = useCurrentFrame();
  const s = interpolate(f, [0, 10], [1.12, 1], {...clamp, easing: ease});
  const b = interpolate(f, [0, 8], [14, 0], clamp);
  return <AbsoluteFill style={{transform: `scale(${s})`, filter: `blur(${b}px)`}}>{children}</AbsoluteFill>;
};

const Video: React.FC<{e: Escena; extra?: string}> = ({e, extra = ''}) => {
  const f = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const [z0, z1] = e.zoom ?? [1, 1.08];
  const z = interpolate(f, [0, durationInFrames], [z0, z1]);
  return (
    <AbsoluteFill style={{transform: `scale(${z})`}}>
      <OffthreadVideo src={staticFile(e.clip!)} startFrom={Math.round((e.desde ?? 0) * fps)} playbackRate={e.vel ?? 1} muted
        style={{width: '100%', height: '100%', objectFit: 'cover', filter: `contrast(1.15) saturate(1.18) brightness(0.9) ${extra}`}} />
    </AbsoluteFill>
  );
};

const Clip: React.FC<{e: Escena}> = ({e}) => {
  const {fps} = useVideoConfig();
  return (
    <AbsoluteFill style={{background: '#000'}}>
      <Entrada><Video e={e} extra={e.cta ? 'blur(8px) brightness(0.5)' : ''} /><Grade /></Entrada>
      {e.pos === 'abajo' && !e.cine ? <AbsoluteFill style={{background: 'linear-gradient(180deg, transparent 45%, #000e 75%)'}} /> : null}
      {e.flash !== undefined ? <Destello en={Math.round(e.flash * fps)} dur={22} /> : <Destello dur={12} />}
      {e.tipo === 'cuenta' ? <Cuenta /> : null}
      <Titulo e={e} />
      <Barras on={!!e.cine} />
    </AbsoluteFill>
  );
};

const Cuenta: React.FC = () => {
  const f = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  const paso = Math.floor(durationInFrames / 3);
  const n = 3 - Math.min(2, Math.floor(f / paso));
  const l = f % paso;
  const s = interpolate(l, [0, paso], [1.25, 0.9]);
  const o = interpolate(l, [0, 4, paso - 6, paso], [0, 1, 1, 0], clamp);
  return (
    <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center'}}>
      <div style={{width: 360, height: 360, borderRadius: '50%', border: `3px solid ${ORO}88`, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: o, transform: `scale(${s})`}}>
        <div style={{fontFamily: F, fontWeight: 900, fontSize: 240, background: ORO_GRAD, WebkitBackgroundClip: 'text', color: 'transparent', filter: 'drop-shadow(0 0 30px #f5c54288)'}}>{n}</div>
      </div>
    </AbsoluteFill>
  );
};

const Chispas: React.FC<{mucho?: boolean}> = ({mucho}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  return <ChispasDesde f={f} mucho={mucho} fps={fps} />;
};
const ChispasDesde: React.FC<{f: number; mucho?: boolean; fps: number}> = ({f, mucho}) => {
  if (f < 0) return null;
  const n = mucho ? 140 : 90;
  return (
    <AbsoluteFill style={{pointerEvents: 'none', mixBlendMode: 'screen'}}>
      {Array.from({length: n}).map((_, i) => {
        const a = random(`a${i}`) * Math.PI * 2, v = 10 + random(`v${i}`) * (mucho ? 34 : 26);
        const x = 540 + Math.cos(a) * v * f, y = 980 + Math.sin(a) * v * f + 0.6 * f * f;
        const s = 4 + random(`s${i}`) * 10;
        const c = [ORO, '#fff', '#ffd9a0', ROJO][i % 4];
        return <div key={i} style={{position: 'absolute', left: x, top: y, width: s, height: s, borderRadius: '50%', background: c, boxShadow: `0 0 ${s * 2}px ${c}`,
          opacity: interpolate(f, [30, 60], [1, 0], clamp)}} />;
      })}
    </AbsoluteFill>
  );
};

const Regalo: React.FC<{e: Escena}> = ({e}) => {
  const f = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const bf = Math.round(e.explota! * fps);
  const cx = e.cx!, cy = e.cy!;
  const Z = e.grande ? 2.1 : 2.3;
  const acerca = interpolate(f, [0, bf], [1.0, Z], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const tiembla = f < bf ? interpolate(f, [bf - 18, bf], [0, 16], clamp) : 0;
  const sx = Math.sin(f * 2.3) * tiembla, sy = Math.cos(f * 3.1) * tiembla * 0.6;
  const prog = (acerca - 1) / (Z - 1);
  const tx = (540 - cx) * prog / acerca, ty = (900 - cy) * prog / acerca;
  const post = f - bf;
  const resto = Math.max(1, durationInFrames - bf);
  const flash = interpolate(post, [-2, 1, 14], [0, 1, 0], clamp);
  const pa = interpolate(post, [0, 22], [0, 1], {...clamp, easing: ease});
  const autoS = interpolate(pa, [0, 1], [0.05, 1]);
  const autoY = interpolate(pa, [0, 1], [140, 0]);
  const autoR = interpolate(pa, [0, 1], [-12, 0]);
  const deriva = interpolate(post, [22, resto], [0, 1], clamp);
  const tn = interpolate(post - 12, [0, 16], [0, 1], {...clamp, easing: ease});
  const tp = spring({frame: post - 22, fps, config: {damping: 11, stiffness: 150}});
  const fondoZ = interpolate(post, [0, resto], [1.25, 1.1], clamp);
  const sale = interpolate(f, [durationInFrames - 8, durationInFrames], [0, 1], {...clamp, easing: Easing.in(Easing.quad)});
  const cuerpo = (
    <AbsoluteFill style={{background: '#000', overflow: 'hidden', fontFamily: F, transform: `scale(${1 + sale * 0.35})`, filter: `blur(${sale * 18}px) brightness(${1 + sale * 0.6})`}}>
      {post < 0 ? (
        <>
          <AbsoluteFill style={{transform: `scale(${acerca}) translate(${tx + sx}px, ${ty + sy}px)`, transformOrigin: `${cx}px ${cy}px`}}>
            <Img src={staticFile('regalos.jpg')} style={{width: 1080, height: 1920, filter: 'contrast(1.15) saturate(1.2) brightness(0.9)'}} />
          </AbsoluteFill>
          <Grade />
          <AbsoluteFill style={{background: 'radial-gradient(circle at 50% 47%, transparent 20%, #000a 70%)'}} />
          <AbsoluteFill style={{alignItems: 'center'}}>
            <div style={{position: 'absolute', top: 300}}><Kicker t={e.etiqueta!.toUpperCase()} d={2} /></div>
          </AbsoluteFill>
        </>
      ) : (
        <>
          <AbsoluteFill style={{transform: `scale(${fondoZ})`}}>
            <Img src={staticFile(e.fondo!)} style={{width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(16px) brightness(0.42) saturate(1.2)'}} />
          </AbsoluteFill>
          <AbsoluteFill style={{background: `radial-gradient(ellipse at 50% 55%, ${ORO}55 0%, transparent 55%)`, opacity: pa}} />
          <AbsoluteFill style={{background: `repeating-conic-gradient(from ${post * 0.6}deg at 50% 55%, #ffffff10 0deg 6deg, transparent 6deg 18deg)`, opacity: pa}} />
          <div style={{position: 'absolute', left: 0, right: 0, top: 1260, height: 660, background: 'linear-gradient(#0000, #000d 60%)'}} />
          <AbsoluteFill style={{alignItems: 'center'}}>
            <div style={{position: 'absolute', top: 340, textAlign: 'center', opacity: tn, transform: `translateY(${(1 - tn) * 40}px)`}}>
              <Kicker t="RETIRALO SÍ O SÍ" />
              <div style={{marginTop: 8, fontWeight: 900, fontSize: Math.min(e.grande ? 250 : 220, 1180 / e.modelo!.length), letterSpacing: -6, lineHeight: 1,
                background: 'linear-gradient(180deg, #ffffff 30%, #c9d3dc 100%)', WebkitBackgroundClip: 'text', color: 'transparent', filter: 'drop-shadow(0 10px 30px #000)'}}>{e.modelo}</div>
            </div>
            <div style={{position: 'absolute', top: 760, width: 1040, display: 'flex', justifyContent: 'center',
              transform: `translateY(${autoY - deriva * 10}px) scale(${autoS * (1 + deriva * 0.06)}) rotate(${autoR}deg)`}}>
              <Img src={staticFile(e.auto!)} style={{width: e.grande ? 1000 : 960, filter: `drop-shadow(0 30px 40px #000) drop-shadow(0 0 ${40 * pa}px #f5c54266)`}} />
            </div>
            <div style={{position: 'absolute', top: 1380, textAlign: 'center', transform: `scale(${tp})`}}>
              <div style={{color: '#fff', fontWeight: 600, fontSize: 40, letterSpacing: 6, marginBottom: 10, opacity: 0.9}}>RETIRÁS CON</div>
              <div style={{display: 'inline-block', padding: '10px 40px', borderRadius: 24, background: ORO_GRAD, color: '#1a1200', fontWeight: 900, fontSize: e.grande ? 140 : 132, letterSpacing: -3,
                boxShadow: '0 20px 50px #000c, 0 0 80px #f5c54277'}}>{e.precio}</div>
            </div>
          </AbsoluteFill>
          <ChispasDesde f={post} mucho={e.grande} fps={fps} />
        </>
      )}
      <AbsoluteFill style={{background: `radial-gradient(circle at 50% 50%, #fffbe6, ${ORO} 30%, transparent 70%)`, opacity: flash}} />
      {e.barras ? <Barras on={false} /> : null}
    </AbsoluteFill>
  );
  return e.entra ? <Entrada>{cuerpo}</Entrada> : cuerpo;
};


/* precio de antes tachado -> hoy la mitad */
const Mitad: React.FC<{e: Escena}> = ({e}) => {
  const f = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const cf = Math.round((e.cambia ?? 1.6) * fps);
  const post = f - cf;
  const pa = interpolate(f, [0, 18], [0, 1], {...clamp, easing: ease});
  const linea = interpolate(f, [cf - 14, cf - 2], [0, 100], clamp);
  const flash = interpolate(post, [-2, 1, 12], [0, 1, 0], clamp);
  const sello = spring({frame: post - 2, fps, config: {damping: 9, stiffness: 180}});
  const tp = spring({frame: post - 8, fps, config: {damping: 11, stiffness: 150}});
  const antesY = interpolate(post, [0, 14], [0, -150], {...clamp, easing: ease});
  const antesS = interpolate(post, [0, 14], [1, 0.62], {...clamp, easing: ease});
  const deriva = interpolate(f, [0, durationInFrames], [0, 1]);
  const tiembla = post >= 0 && post < 10 ? Math.sin(post * 3) * (10 - post) * 1.5 : 0;
  const sale = interpolate(f, [durationInFrames - 8, durationInFrames], [0, 1], {...clamp, easing: Easing.in(Easing.quad)});
  return (
    <AbsoluteFill style={{background: '#000', overflow: 'hidden', fontFamily: F, transform: `scale(${1 + sale * 0.35}) translate(${tiembla}px, ${tiembla * 0.6}px)`, filter: `blur(${sale * 18}px) brightness(${1 + sale * 0.6})`}}>
      <AbsoluteFill style={{transform: `scale(${1.3 - deriva * 0.12})`}}>
        <OffthreadVideo src={staticFile(e.clip!)} startFrom={Math.round((e.desde ?? 0) * fps)} muted style={{width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(18px) brightness(0.38) saturate(1.2)'}} />
      </AbsoluteFill>
      <AbsoluteFill style={{background: `radial-gradient(ellipse at 50% 52%, ${post >= 0 ? ORO : '#8fb8ff'}55 0%, transparent 55%)`, opacity: pa}} />
      <AbsoluteFill style={{background: `repeating-conic-gradient(from ${f * 0.6}deg at 50% 52%, #ffffff10 0deg 6deg, transparent 6deg 18deg)`, opacity: pa}} />
      <div style={{position: 'absolute', left: 0, right: 0, top: 1240, height: 680, background: 'linear-gradient(#0000, #000d 55%)'}} />
      <AbsoluteFill style={{alignItems: 'center'}}>
        <div style={{position: 'absolute', top: 300, textAlign: 'center', opacity: pa, transform: `translateY(${(1 - pa) * 40}px)`}}>
          <Kicker t="PARA RETIRARLO" />
          <div style={{marginTop: 8, fontWeight: 900, fontSize: Math.min(220, 1180 / e.modelo!.length), letterSpacing: -6, lineHeight: 1,
            background: 'linear-gradient(180deg, #ffffff 30%, #c9d3dc 100%)', WebkitBackgroundClip: 'text', color: 'transparent', filter: 'drop-shadow(0 10px 30px #000)'}}>{e.modelo}</div>
        </div>
        <div style={{position: 'absolute', top: 700, width: 1040, display: 'flex', justifyContent: 'center',
          transform: `translateY(${(1 - pa) * 160 - deriva * 12}px) scale(${(0.6 + pa * 0.4) * (1 + deriva * 0.06)})`, opacity: pa}}>
          <Img src={staticFile(e.auto!)} style={{width: 960, filter: `drop-shadow(0 30px 40px #000) drop-shadow(0 0 ${post >= 0 ? 50 : 0}px #f5c54266)`}} />
        </div>
        <div style={{position: 'absolute', top: 1300, textAlign: 'center', transform: `translateY(${antesY}px) scale(${antesS})`, opacity: pa}}>
          <div style={{color: '#fff', fontWeight: 600, fontSize: 40, letterSpacing: 6, marginBottom: 6, opacity: 0.85}}>HACE UN MES</div>
          <div style={{position: 'relative', display: 'inline-block', color: '#fff', fontWeight: 900, fontSize: 130, letterSpacing: -3, textShadow: '0 10px 30px #000'}}>
            {e.antes}
            <div style={{position: 'absolute', left: -10, top: '50%', height: 18, width: `calc(${linea}% + 20px)`, background: ROJO, borderRadius: 9, transform: 'rotate(-7deg)', boxShadow: '0 0 20px #c1121f'}} />
          </div>
        </div>
        {post >= 0 ? (
          <div style={{position: 'absolute', top: 1400, textAlign: 'center', transform: `scale(${tp})`}}>
            <div style={{display: 'inline-block', padding: '10px 40px', borderRadius: 24, background: ORO_GRAD, color: '#1a1200', fontWeight: 900, fontSize: 132, letterSpacing: -3,
              boxShadow: '0 20px 50px #000c, 0 0 80px #f5c54277'}}>{e.precio}</div>
          </div>
        ) : null}
        {post >= 0 ? (
          <div style={{position: 'absolute', top: 1610, padding: '10px 34px', border: `6px solid ${ROJO}`, color: '#fff', background: '#c1121fdd', borderRadius: 16, fontWeight: 900, fontSize: (e.etiqueta ?? '').length > 14 ? 60 : 78, letterSpacing: 2, whiteSpace: 'nowrap',
            transform: `rotate(-6deg) scale(${interpolate(sello, [0, 1], [2.6, 1])})`, opacity: Math.min(1, sello * 1.4), boxShadow: '0 12px 30px #000b'}}>{e.etiqueta ?? 'HOY: LA MITAD'}</div>
        ) : null}
      </AbsoluteFill>
      <ChispasDesde f={post} fps={fps} />
      <AbsoluteFill style={{background: `radial-gradient(circle at 50% 50%, #fffbe6, ${ORO} 30%, transparent 70%)`, opacity: flash}} />
    </AbsoluteFill>
  );
};

/* textos sobre la toma continua de la apertura */
const Texto: React.FC<{e: Escena}> = ({e}) => {
  const {fps} = useVideoConfig();
  return (
    <AbsoluteFill>
      {e.flash !== undefined ? <Destello en={Math.round(e.flash * fps)} dur={26} /> : null}
      <Titulo e={e} />
      <Barras on />
    </AbsoluteFill>
  );
};
const Apertura: React.FC<{src: string; desde?: number}> = ({src, desde}) => {
  const f0 = useCurrentFrame();
  const {durationInFrames, fps} = useVideoConfig();
  const ini = desde === undefined ? 0 : Math.round(desde * fps);
  const f = f0 + ini, larga = desde === undefined ? durationInFrames : Math.round(10.2 * fps);
  const z = interpolate(f, [0, larga], [1.07, 1.0], {...clamp, easing: Easing.out(Easing.quad)});
  return (
    <AbsoluteFill style={{background: '#000'}}>
      <AbsoluteFill style={{transform: `scale(${z})`}}>
        <OffthreadVideo src={staticFile(src)} startFrom={ini} muted style={{width: '100%', height: '100%', objectFit: 'cover', filter: 'contrast(1.15) saturate(1.2) brightness(0.9)'}} />
      </AbsoluteFill>
      <Grade />
    </AbsoluteFill>
  );
};
const Foto: React.FC<{e: Escena}> = ({e}) => {
  const f = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  const z = interpolate(f, [0, durationInFrames], [1.0, 1.08]);
  return (
    <AbsoluteFill style={{background: '#000', overflow: 'hidden'}}>
      <Entrada>
        {e.contener ? (
          <AbsoluteFill>
            <Img src={staticFile(e.img!)} style={{width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(40px) brightness(0.55) saturate(1.3)', transform: 'scale(1.2)'}} />
          </AbsoluteFill>
        ) : null}
        <AbsoluteFill style={{transform: `scale(${z})`, alignItems: 'center', justifyContent: 'center'}}>
          <Img src={staticFile(e.img!)} style={e.contener ? {height: 1720, borderRadius: 18, boxShadow: '0 30px 80px #000c'} : {width: '100%', height: '100%', objectFit: 'cover', filter: 'contrast(1.12) saturate(1.15) brightness(0.95)'}} />
        </AbsoluteFill>
        <AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 45%, transparent 55%, #0008 100%)'}} />
      </Entrada>
      <Destello dur={12} />
    </AbsoluteFill>
  );
};

/* caravana de la familia Chevrolet andando sobre una ruta */
const FAMILIA = ['onix', 'tracker', 's10', 'trailblazer', 'spin', 'captiva', 'silverado'];
const NOMBRES: Record<string, string> = {onix: 'ONIX', tracker: 'TRACKER', s10: 'S10', trailblazer: 'TRAILBLAZER', montana: 'MONTANA', spin: 'SPIN', captiva: 'CAPTIVA', silverado: 'SILVERADO', sonic: 'SONIC', spark: 'SPARK EUV'};
const Familia: React.FC<{e: Escena}> = ({e}) => {
  const f = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  const ANCHO = 780, PASO = 980;
  const vel = (1080 + (FAMILIA.length - 1) * PASO - (540 - ANCHO / 2)) / durationInFrames;
  const fondoX = interpolate(f, [0, durationInFrames], [0, -260]);
  const o = interpolate(f, [0, 10], [0, 1], clamp);
  const ruta = 1440;
  return (
    <AbsoluteFill style={{background: '#000', overflow: 'hidden', fontFamily: F}}>
      <AbsoluteFill style={{transform: `scale(1.35) translateX(${fondoX / 1.35}px)`}}>
        <Img src={staticFile(e.fondo!)} style={{width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(10px) brightness(0.5) saturate(1.15)'}} />
      </AbsoluteFill>
      <Grade />
      {/* asfalto con líneas en movimiento */}
      <div style={{position: 'absolute', left: 0, right: 0, top: ruta - 40, height: 260, background: 'linear-gradient(#0000, #111c 30%, #000e)'}} />
      {Array.from({length: 8}).map((_, i) => {
        const x = ((i * 300 - f * vel * 1.2) % 2400 + 2400) % 2400 - 300;
        return <div key={i} style={{position: 'absolute', left: x, top: ruta + 70, width: 160, height: 10, background: '#f5c542cc', borderRadius: 5, filter: 'blur(1px)'}} />;
      })}
      <AbsoluteFill style={{opacity: o}}>
        {FAMILIA.map((a, i) => {
          const x = 1080 + i * PASO - f * vel;
          if (x < -ANCHO - 50 || x > 1150) return null;
          const rebote = Math.sin((f + i * 7) / 2.2) * 2.5;
          const foco = 1 - Math.min(1, Math.abs(x + ANCHO / 2 - 540) / 600);
          return (
            <div key={a} style={{position: 'absolute', left: x, top: ruta - 470 + rebote, width: ANCHO, textAlign: 'center'}}>
              <div style={{position: 'absolute', left: ANCHO * 0.7, top: 190, width: 320, height: 120, background: 'linear-gradient(90deg, #fff0, #ffffff22)', filter: 'blur(14px)'}} />
              <Img src={staticFile(`autos/${a}.png`)} style={{width: ANCHO, filter: 'drop-shadow(0 26px 18px #000)'}} />
              <div style={{marginTop: 26, color: '#fff', fontWeight: 800, fontSize: 36, letterSpacing: 6, opacity: 0.4 + foco * 0.6}}>{NOMBRES[a]}</div>
            </div>
          );
        })}
      </AbsoluteFill>
      <Titulo e={{...e, pos: 'arriba'}} />
      <Destello dur={14} />
    </AbsoluteFill>
  );
};

const Fecha: React.FC<{e: Escena}> = ({e}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = spring({frame: f - 10, fps, config: {damping: 10, stiffness: 120}});
  const p = interpolate(f, [0, 16], [0, 1], {...clamp, easing: ease});
  return (
    <AbsoluteFill style={{background: '#000'}}>
      <Entrada><Video e={e} extra="brightness(0.6)" /><Grade /></Entrada>
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', fontFamily: F}}>
        <div style={{textAlign: 'center', marginTop: -100}}>
          <Kicker t={e.kicker!} />
          <div style={{marginTop: 20, color: '#fff', fontWeight: 800, fontSize: 70, opacity: p}}>{e.titulo}</div>
          <div style={{fontWeight: 900, fontSize: 380, lineHeight: 0.95, letterSpacing: -14, background: ORO_GRAD, WebkitBackgroundClip: 'text', color: 'transparent',
            transform: `scale(${s})`, filter: 'drop-shadow(0 0 40px #f5c54266) drop-shadow(0 16px 30px #000)'}}>24</div>
          <div style={{color: '#fff', fontWeight: 800, fontSize: 70, opacity: p}}>{e.sub}</div>
        </div>
      </AbsoluteFill>
      <Destello dur={12} />
    </AbsoluteFill>
  );
};

const Gancho: React.FC<{t: string; y?: number}> = ({t, y = 250}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = spring({frame: f - 2, fps, config: {damping: 11, stiffness: 160}});
  const o = interpolate(f, [2.6 * fps, 3.0 * fps], [1, 0], clamp);
  return (
    <AbsoluteFill style={{alignItems: 'center', fontFamily: F, opacity: o}}>
      <div style={{position: 'absolute', top: y, maxWidth: 940, textAlign: 'center', background: '#fff', color: '#111', fontWeight: 900, fontSize: 78,
        lineHeight: 1.08, letterSpacing: -1.5, padding: '22px 34px', borderRadius: 22, boxShadow: '0 14px 40px #000b', transform: `scale(${s}) rotate(${(1 - s) * -4}deg)`}}>{t}</div>
    </AbsoluteFill>
  );
};

const Sello: React.FC = () => {
  const f = useCurrentFrame();
  const o = interpolate(f, [0, 12], [0, 1], clamp);
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', top: 80, right: 44, fontFamily: F, fontWeight: 800, fontSize: 30, letterSpacing: 3, color: '#fff', padding: '12px 22px', borderRadius: 12,
        background: '#000a', border: `2px solid ${ORO}`, opacity: o}}>HASTA EL <span style={{color: ORO}}>24/12</span></div>
      <div style={{position: 'absolute', top: 92, left: 44, fontFamily: F, fontWeight: 900, fontSize: 30, letterSpacing: 6, color: '#fff', opacity: o * 0.9}}>CHEVROMAX</div>
    </AbsoluteFill>
  );
};

export const total = (p: Props) => Math.round(p.escenas.reduce((s, e) => s + e.seg, 0) * p.fps);

export const Navidad: React.FC<Props> = (p) => {
  let desde = 0;
  const fr = p.escenas.map((e) => Math.round(e.seg * p.fps));
  const ini = fr.map((_, i) => fr.slice(0, i).reduce((a, b) => a + b, 0));
  const conSello = p.escenas.map((e, i) => (e.sello ? i : -1)).filter((i) => i >= 0);
  const porEscena = p.escenas.some((e) => e.ap !== undefined);
  const inicioSello = conSello.length ? ini[conSello[0]] : fr[0] + fr[1] + fr[2];
  const finSello = conSello.length ? ini[conSello[conSello.length - 1]] + fr[conSello[conSello.length - 1]] : fr.slice(0, 8).reduce((a, b) => a + b, 0);
  return (
    <AbsoluteFill style={{background: '#000'}}>
     <AbsoluteFill style={{filter: p.tono || undefined}}>
      {p.apertura && !porEscena ? <Sequence from={0} durationInFrames={inicioSello}><Apertura src={p.apertura} /></Sequence> : null}
      {p.escenas.map((e, i) => {
        const el = (
          <Sequence key={i} from={desde} durationInFrames={fr[i]}>
            {e.ap !== undefined && p.apertura ? <Apertura src={p.apertura} desde={e.ap} /> : null}
            {e.tipo === 'mitad' ? <Mitad e={e} /> : e.tipo === 'regalo' ? <Regalo e={e} /> : e.tipo === 'familia' ? <Familia e={e} /> : e.tipo === 'fecha' ? <Fecha e={e} /> : e.tipo === 'texto' ? <Texto e={e} /> : e.tipo === 'foto' ? <Foto e={e} /> : <Clip e={e} />}
          </Sequence>
        );
        desde += fr[i];
        return el;
      })}
      <Nieve />
      <Sequence from={inicioSello} durationInFrames={finSello - inicioSello}><Sello /></Sequence>
      <Vineta />
     </AbsoluteFill>
      {p.escenas[0].gancho ? <Sequence from={0} durationInFrames={Math.round(3.1 * p.fps)}><Gancho t={p.escenas[0].gancho} y={p.escenas[0].ganchoY} /></Sequence> : null}
      <Grano />
      {p.voz ? <Audio src={staticFile(p.voz)} /> : null}
    </AbsoluteFill>
  );
};
