import {AbsoluteFill, Audio, Loop, OffthreadVideo, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';

export type Escena = {segundos: number; fondo: string; acento: string; icono: string; texto: string; locucion?: string; emocion?: string; clip?: string; clips?: {src: string; desde?: number; blur?: boolean}[]; centro?: boolean};
export type Palabra = {p: string; i: number; f: number; escena: number};
export type Guion = {fps: number; ancho: number; alto: number; audio: string | null; escenas: Escena[]; palabras?: Palabra[]; usuario?: string; fondo3d?: string};

const FUENTE = 'Montserrat, "Arial Black", sans-serif';

const EscenaView = ({e, conSubtitulos, con3d}: {e: Escena; conSubtitulos: boolean; con3d: boolean}) => {
  const f = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const entra = spring({frame: f, fps, config: {damping: 12}});
  const sale = interpolate(f, [durationInFrames - 6, durationInFrames], [1, 0], {extrapolateLeft: 'clamp'});
  const flota = Math.sin(f / 12) * 12;
  const palabras = e.texto.split(' ');
  const porPalabra = 2;
  const conClip = !!e.clip || !!e.clips?.length;
  const tomas = e.clips?.length ? e.clips : e.clip ? [{src: e.clip, desde: 0}] : [];
  const porToma = Math.ceil(durationInFrames / Math.max(1, tomas.length));
  return (
    <AbsoluteFill style={{background: con3d ? 'transparent' : `radial-gradient(circle at 50% 35%, ${e.acento}33, ${e.fondo} 60%)`, alignItems: 'center', opacity: con3d ? 1 : sale}}>
      {conClip ? <AbsoluteFill>{tomas.map((t, k) => (
        <Sequence key={k} from={k * porToma} durationInFrames={porToma}>
          <OffthreadVideo src={staticFile(t.src)} startFrom={Math.round((t.desde ?? 0) * fps)} muted style={{width: '100%', height: '100%', objectFit: 'cover', filter: t.blur ? 'blur(14px)' : 'none', transform: `scale(${(k % 2 ? 1.18 : 1.05) + ((f - k * porToma) / porToma) * (k % 2 ? -0.1 : 0.1)})`}} />
        </Sequence>))}<AbsoluteFill style={{background: 'linear-gradient(180deg, #000c 0%, #0004 35%, #0004 60%, #000d 100%)'}} /></AbsoluteFill> : null}
      <div style={{position: 'absolute', top: e.centro ? '34%' : '12%', width: '90%', textAlign: 'center', fontFamily: FUENTE, fontWeight: 900, fontSize: e.centro ? 150 : 100, lineHeight: 1.1, color: 'white', textShadow: '0 6px 18px #000a'}}>
        {palabras.map((p, i) => {
          const t = spring({frame: f - i * porPalabra, fps, config: {damping: 14}});
          const tachar = p.startsWith('~');
          if (tachar) {
            const linea = interpolate(f, [Math.round(fps * 1.2), Math.round(fps * 1.6)], [0, 100], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
            return <span key={i} style={{position: 'relative', display: 'inline-block', margin: '0 10px', opacity: t, color: 'white', background: '#0b1d4acc', padding: '0 14px', borderRadius: 14}}>{p.slice(1)}
              <span style={{position: 'absolute', left: 0, top: '48%', height: 16, width: `${linea}%`, background: '#e02424', borderRadius: 8, transform: 'rotate(-6deg)'}} /></span>;
          }
          return <span key={i} style={{display: 'inline-block', margin: '0 10px', opacity: t, transform: `translateY(${(1 - t) * 40}px)`, color: /[$0-9]/.test(p) || i === palabras.length - 1 ? e.acento : 'white', background: /[$0-9]/.test(p) ? '#0b1d4acc' : 'transparent', padding: /[$0-9]/.test(p) ? '0 14px' : 0, borderRadius: 14}}>{p}</span>;
        })}
      </div>
      {con3d || conClip ? null : <div style={{position: 'absolute', top: '36%', fontSize: 340, transform: `translateY(${flota}px) scale(${entra}) rotate(${(1 - entra) * -20}deg)`}}>{e.icono}</div>}
    </AbsoluteFill>
  );
};

// Subtítulos karaoke: grupos de hasta 3 palabras, la que suena se resalta.
const Subtitulos = ({palabras, acentoDe}: {palabras: Palabra[]; acentoDe: (escena: number) => string}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = f / fps;
  const idx = palabras.findIndex((p, k) => t >= p.i && t < (palabras[k + 1]?.i ?? p.f + 0.4));
  if (idx < 0) return null;
  const desde = idx - (idx % 3);
  const grupo = palabras.slice(desde, desde + 3).filter((p) => p.escena === palabras[idx].escena);
  const pop = spring({frame: f - Math.round(palabras[idx].i * fps), fps, config: {damping: 10, stiffness: 200}});
  return (
    <AbsoluteFill style={{justifyContent: 'flex-end', alignItems: 'center', paddingBottom: '22%'}}>
      <div style={{fontFamily: FUENTE, fontWeight: 900, fontSize: 92, textTransform: 'uppercase', textAlign: 'center', width: '90%',
        WebkitTextStroke: '6px black', paintOrder: 'stroke fill'}}>
        {grupo.map((p, k) => {
          const activa = p === palabras[idx];
          return <span key={p.i} style={{display: 'inline-block', marginRight: k < grupo.length - 1 ? '0.55em' : 0, color: activa ? acentoDe(p.escena) : 'white',
            transform: activa ? `scale(${0.9 + 0.2 * pop})` : 'none'}}>{p.p}</span>;
        })}
      </div>
    </AbsoluteFill>
  );
};

export const Video = (g: Guion) => {
  let desde = 0;
  const hay = !!g.palabras?.length;
  return (
    <AbsoluteFill style={{background: '#000'}}>
      {g.fondo3d ? <OffthreadVideo src={staticFile(g.fondo3d)} muted /> : null}
      {g.audio ? <Audio src={staticFile(g.audio)} /> : null}
      {g.escenas.map((e, i) => {
        const dur = Math.max(1, Math.round(e.segundos * g.fps));
        const s = <Sequence key={i} from={desde} durationInFrames={dur}><EscenaView e={e} conSubtitulos={hay} con3d={!!g.fondo3d} /></Sequence>;
        desde += dur;
        return s;
      })}
      {hay ? <Subtitulos palabras={g.palabras!} acentoDe={(k) => g.escenas[k]?.acento ?? '#ffd166'} /> : null}
      {g.usuario ? <div style={{position: 'absolute', bottom: '6%', width: '100%', textAlign: 'center', fontFamily: FUENTE, fontSize: 36, color: '#ffffffaa'}}>{g.usuario}</div> : null}
    </AbsoluteFill>
  );
};
