import {Composition} from 'remotion';
import {Navidad, Props, total} from './Navidad';
import escenas from '../escenas.json';

export const Root = () => (
  <Composition id="Navidad" component={Navidad} defaultProps={escenas as Props} fps={30} width={1080} height={1920}
    durationInFrames={total(escenas as Props)} calculateMetadata={({props}) => ({durationInFrames: total(props)})} />
);
