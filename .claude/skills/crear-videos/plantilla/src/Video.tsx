import {AbsoluteFill, Audio, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';

export type Escena = {segundos: number; fondo: string; acento: string; icono: string; texto: string};
export type Guion = {fps: number; ancho: number; alto: number; audio: string | null; escenas: Escena[]};

const EscenaView = ({e}: {e: Escena}) => {
  const f = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const entra = spring({frame: f, fps, config: {damping: 12}});
  const sale = interpolate(f, [durationInFrames - 8, durationInFrames], [1, 0], {extrapolateLeft: 'clamp'});
  const palabras = e.texto.split(' ');
  const porPalabra = Math.max(2, Math.floor((durationInFrames * 0.6) / palabras.length));
  return (
    <AbsoluteFill style={{background: e.fondo, alignItems: 'center', justifyContent: 'center', opacity: sale}}>
      <div style={{fontSize: 360, transform: `scale(${entra}) rotate(${(1 - entra) * -20}deg)`, marginBottom: 80}}>{e.icono}</div>
      <div style={{width: '85%', textAlign: 'center', fontFamily: 'sans-serif', fontWeight: 800, fontSize: 84, lineHeight: 1.15, color: 'white'}}>
        {palabras.map((p, i) => {
          const t = spring({frame: f - i * porPalabra, fps, config: {damping: 14}});
          return <span key={i} style={{display: 'inline-block', margin: '0 12px', opacity: t, transform: `translateY(${(1 - t) * 40}px)`, color: i === palabras.length - 1 ? e.acento : 'white'}}>{p}</span>;
        })}
      </div>
    </AbsoluteFill>
  );
};

export const Video = (g: Guion) => {
  let desde = 0;
  return (
    <AbsoluteFill style={{background: '#000'}}>
      {g.audio ? <Audio src={staticFile(g.audio)} /> : null}
      {g.escenas.map((e, i) => {
        const dur = Math.round(e.segundos * g.fps);
        const s = <Sequence key={i} from={desde} durationInFrames={dur}><EscenaView e={e} /></Sequence>;
        desde += dur;
        return s;
      })}
    </AbsoluteFill>
  );
};
