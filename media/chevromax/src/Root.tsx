import {Composition} from 'remotion';
import {Video, Guion} from './Video';
import guion from '../guion.json';

const total = (g: Guion) => Math.max(1, Math.round(g.escenas.reduce((s, e) => s + e.segundos, 0) * g.fps));

export const Root = () => (
  <Composition
    id="Video"
    component={Video}
    defaultProps={guion as Guion}
    fps={guion.fps}
    width={guion.ancho}
    height={guion.alto}
    durationInFrames={total(guion as Guion)}
    calculateMetadata={({props}) => ({durationInFrames: total(props), fps: props.fps, width: props.ancho, height: props.alto})}
  />
);
