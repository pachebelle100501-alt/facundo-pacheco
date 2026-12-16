import React from 'react';
import {AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, interpolate, random, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';

export type Escena = {
  tipo: 'clip' | 'cuenta' | 'regalo'; seg: number;
  clip?: string; desde?: number; vel?: number; zoom?: [number, number];
  titulo?: string; sub?: string; cta?: string; pos?: 'arriba' | 'centro' | 'abajo'; flash?: number; entraTexto?: number;
  cx?: number; cy?: number; explota?: number; modelo?: string; precio?: string; etiqueta?: string; color?: string; grande?: boolean;
};
export type Props = {fps: number; voz: string | null; escenas: Escena[]};

const F = '"Inter Display", Inter, "Noto Color Emoji", sans-serif';
const ROJO = '#d62828';
const ORO = '#ffd60a';
const borde = (w: number) => ({WebkitTextStroke: `${w}px #000`, paintOrder: 'stroke fill' as const});

const Nieve: React.FC<{n?: number}> = ({n = 70}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      {Array.from({length: n}).map((_, i) => {
        const x = random(`x${i}`) * 1080;
        const v = 2 + random(`v${i}`) * 4;
        const s = 6 + random(`s${i}`) * 14;
        const y = ((random(`y${i}`) * 2100 + f * v) % 2100) - 100;
        const dx = Math.sin((f + i * 20) / 25) * 20;
        return <div key={i} style={{position: 'absolute', left: x + dx, top: y, width: s, height: s, borderRadius: '50%', background: 'white', opacity: 0.55 + random(`o${i}`) * 0.4, filter: 'blur(1px)'}} />;
      })}
    </AbsoluteFill>
  );
};

const Titulo: React.FC<{e: Escena}> = ({e}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const d = Math.round((e.entraTexto ?? 0) * fps);
  const t = spring({frame: f - d, fps, config: {damping: 11, stiffness: 160}});
  const t2 = spring({frame: f - d - 8, fps, config: {damping: 13}});
  const t3 = spring({frame: f - d - 20, fps, config: {damping: 9}});
  const top = e.pos === 'abajo' ? 1180 : e.pos === 'centro' ? 640 : 230;
  const late = 1 + Math.sin(f / 5) * 0.03;
  return (
    <AbsoluteFill style={{alignItems: 'center'}}>
      <div style={{position: 'absolute', top, width: 980, textAlign: 'center', fontFamily: F}}>
        {e.titulo ? <div style={{display: 'inline-block', background: ROJO, color: 'white', fontWeight: 900, fontSize: 96, lineHeight: 1.05, padding: '18px 30px', borderRadius: 22,
          boxShadow: '0 14px 40px #000a, inset 0 -8px 0 #0003', transform: `scale(${t}) rotate(${(1 - t) * -8}deg)`, opacity: t}}>{e.titulo}</div> : null}
        {e.sub ? <div style={{marginTop: 26, color: 'white', fontWeight: 900, fontSize: 64, ...borde(10), opacity: t2, transform: `translateY(${(1 - t2) * 40}px)`}}>{e.sub}</div> : null}
        {e.cta ? <div style={{marginTop: 60, display: 'inline-block', background: ORO, color: '#111', fontWeight: 900, fontSize: 62, padding: '20px 34px', borderRadius: 999,
          transform: `scale(${t3 * late})`, boxShadow: '0 0 60px #ffd60acc'}}>{e.cta}</div> : null}
      </div>
    </AbsoluteFill>
  );
};

const Clip: React.FC<{e: Escena}> = ({e}) => {
  const f = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const [z0, z1] = e.zoom ?? [1, 1];
  const z = interpolate(f, [0, durationInFrames], [z0, z1]);
  const flash = e.flash !== undefined ? interpolate(f, [e.flash * fps, e.flash * fps + 4, e.flash * fps + 18], [0, 0.95, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}) : 0;
  return (
    <AbsoluteFill style={{background: '#000'}}>
      <AbsoluteFill style={{transform: `scale(${z})`}}>
        <OffthreadVideo src={staticFile(e.clip!)} startFrom={Math.round((e.desde ?? 0) * fps)} playbackRate={e.vel ?? 1} muted style={{width: '100%', height: '100%', objectFit: 'cover'}} />
      </AbsoluteFill>
      <AbsoluteFill style={{background: 'linear-gradient(#0009, #0000 35%, #0000 65%, #000a)'}} />
      <AbsoluteFill style={{background: `radial-gradient(circle at 50% 55%, #fff6c8, ${ORO}aa 40%, transparent 75%)`, opacity: flash}} />
      {e.tipo === 'cuenta' ? <Cuenta /> : null}
      <Titulo e={e} />
    </AbsoluteFill>
  );
};

const Cuenta: React.FC = () => {
  const f = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const paso = Math.floor(durationInFrames / 3);
  const n = 3 - Math.min(2, Math.floor(f / paso));
  const local = f % paso;
  const s = spring({frame: local, fps, config: {damping: 8, stiffness: 220}});
  const o = interpolate(local, [paso - 5, paso], [1, 0], {extrapolateLeft: 'clamp'});
  return (
    <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center'}}>
      <div style={{fontFamily: F, fontWeight: 900, fontSize: 460, color: ORO, ...borde(16), transform: `scale(${0.4 + s * 0.8})`, opacity: o, textShadow: '0 0 80px #ffd60a'}}>{n}</div>
    </AbsoluteFill>
  );
};

const Confeti: React.FC<{desde: number; cx: number; cy: number; mucho?: boolean}> = ({desde, cx, cy, mucho}) => {
  const f = useCurrentFrame() - desde;
  if (f < 0) return null;
  const colores = [ROJO, ORO, '#2a9d8f', '#ffffff', '#e9c46a', '#06d6a0'];
  const n = mucho ? 160 : 100;
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      {Array.from({length: n}).map((_, i) => {
        const a = random(`a${i}`) * Math.PI * 2;
        const v = (18 + random(`v${i}`) * (mucho ? 42 : 30));
        const x = cx + Math.cos(a) * v * f;
        const y = cy + Math.sin(a) * v * f + 0.9 * f * f;
        const r = f * (10 + random(`r${i}`) * 20);
        const w = 14 + random(`w${i}`) * 16;
        return <div key={i} style={{position: 'absolute', left: x, top: y, width: w, height: w * 0.5, background: colores[i % colores.length], transform: `rotate(${r}deg)`, opacity: interpolate(f, [40, 70], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})}} />;
      })}
    </AbsoluteFill>
  );
};

const Regalo: React.FC<{e: Escena}> = ({e}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const bf = Math.round(e.explota! * fps);
  const cx = e.cx!, cy = e.cy!;
  const Z = e.grande ? 2.1 : 2.3;
  const acerca = interpolate(f, [0, bf - 4], [1.15, Z], {extrapolateRight: 'clamp'});
  const tiembla = f < bf ? interpolate(f, [0, bf], [2, 26]) : 0;
  const sx = Math.sin(f * 2.3) * tiembla, sy = Math.cos(f * 3.1) * tiembla * 0.6;
  const tras = f >= bf ? interpolate(f, [bf, bf + 10], [0, 1], {extrapolateRight: 'clamp'}) : 0;
  const flash = interpolate(f, [bf - 2, bf + 2, bf + 16], [0, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const tc = spring({frame: f - bf - 4, fps, config: {damping: 9, stiffness: 140}});
  const tp = spring({frame: f - bf - 14, fps, config: {damping: 8, stiffness: 180}});
  const rayos = (f - bf) * 1.5;
  const late = 1 + Math.sin(f / 4) * 0.025;
  // pantalla: centra el regalo y lo acerca
  const prog = (acerca - 1.15) / (Z - 1.15);
  const tx = (540 - cx) * prog / acerca;
  const ty = (900 - cy) * prog / acerca;
  return (
    <AbsoluteFill style={{background: '#000', overflow: 'hidden'}}>
      <AbsoluteFill style={{transform: `scale(${acerca}) translate(${tx + sx}px, ${ty + sy}px)`, transformOrigin: `${cx}px ${cy}px`, filter: `blur(${tras * 14}px) brightness(${1 - tras * 0.55})`}}>
        <Img src={staticFile('regalos.jpg')} style={{width: 1080, height: 1920}} />
      </AbsoluteFill>
      {f < bf ? (
        <AbsoluteFill style={{alignItems: 'center'}}>
          <div style={{position: 'absolute', top: 220, fontFamily: F, fontWeight: 900, fontSize: 84, color: 'white', background: '#000a', padding: '14px 30px', borderRadius: 20,
            transform: `scale(${spring({frame: f, fps, config: {damping: 12}})})`}}>🎁 {e.etiqueta}…</div>
        </AbsoluteFill>
      ) : null}
      {f >= bf ? (
        <AbsoluteFill style={{background: `repeating-conic-gradient(from ${rayos}deg at 50% 47%, ${ORO}55 0deg 9deg, transparent 9deg 22deg)`, opacity: tras * 0.9}} />
      ) : null}
      <AbsoluteFill style={{background: `radial-gradient(circle at 50% 47%, #fffbe6, ${ORO} 30%, transparent 70%)`, opacity: flash}} />
      <Confeti desde={bf} cx={540} cy={860} mucho={e.grande} />
      {f >= bf ? (
        <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', fontFamily: F}}>
          <div style={{marginTop: -120, textAlign: 'center'}}>
            <div style={{fontWeight: 900, fontSize: Math.min(e.grande ? 270 : 230, 1260 / e.modelo!.length), color: 'white', letterSpacing: -6, ...borde(14), transform: `scale(${tc * late}) rotate(${(1 - tc) * 12}deg)`,
              textShadow: `0 0 70px ${e.color}`}}>{e.modelo}</div>
            <div style={{marginTop: 20, display: 'inline-block', background: ROJO, color: 'white', fontWeight: 900, fontSize: 46, padding: '10px 28px', borderRadius: 14, opacity: tp,
              transform: `translateY(${(1 - tp) * 30}px)`}}>RETIRALO SÍ O SÍ CON</div>
            <div style={{marginTop: 18, display: 'block'}}>
              <span style={{display: 'inline-block', background: ORO, color: '#111', fontWeight: 900, fontSize: e.grande ? 150 : 140, padding: '6px 36px', borderRadius: 26, letterSpacing: -3,
                transform: `scale(${tp})`, boxShadow: '0 18px 50px #000b, 0 0 90px #ffd60a99'}}>{e.precio}</span>
            </div>
          </div>
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};

const Sello: React.FC = () => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = spring({frame: f, fps, config: {damping: 12}});
  const pulso = 1 + Math.max(0, Math.sin(f / 6)) * 0.05;
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', top: 70, right: 40, fontFamily: F, fontWeight: 900, fontSize: 40, color: 'white', background: ROJO, padding: '12px 22px', borderRadius: 14,
        border: '4px solid white', transform: `scale(${s * pulso}) rotate(3deg)`, boxShadow: '0 8px 24px #000a'}}>⏰ HASTA EL 24/12</div>
    </AbsoluteFill>
  );
};

export const total = (p: Props) => Math.round(p.escenas.reduce((s, e) => s + e.seg, 0) * p.fps);

export const Navidad: React.FC<Props> = (p) => {
  let desde = 0;
  const inicioSello = Math.round((p.escenas[0].seg + p.escenas[1].seg + p.escenas[2].seg) * p.fps);
  const fin = total(p);
  return (
    <AbsoluteFill style={{background: '#000'}}>
      {p.escenas.map((e, i) => {
        const d = Math.round(e.seg * p.fps);
        const el = (
          <Sequence key={i} from={desde} durationInFrames={d}>
            {e.tipo === 'regalo' ? <Regalo e={e} /> : <Clip e={e} />}
          </Sequence>
        );
        desde += d;
        return el;
      })}
      <Nieve />
      <Sequence from={inicioSello} durationInFrames={fin - inicioSello - Math.round(p.escenas[p.escenas.length - 2].seg * p.fps) - Math.round(p.escenas[p.escenas.length - 1].seg * p.fps)}>
        <Sello />
      </Sequence>
      {p.voz ? <Audio src={staticFile(p.voz)} /> : null}
    </AbsoluteFill>
  );
};
