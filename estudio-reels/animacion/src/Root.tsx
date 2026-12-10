import React from "react";
import { Composition } from "remotion";
import { Kiosco } from "./videos/kiosco/Kiosco";
import { TOTAL, FPS } from "./videos/kiosco/story";
import { Sidra } from "./videos/sidra/Kiosco";
import { TOTAL as TOTAL_S } from "./videos/sidra/story";
import { Precio } from "./videos/precio/Kiosco";
import { TOTAL as TOTAL_P } from "./videos/precio/story";
import { Fiado } from "./videos/fiado/Kiosco";
import { TOTAL as TOTAL_F } from "./videos/fiado/story";
export const Root: React.FC = () => (
  <>
    <Composition id="Kiosco" component={Kiosco} durationInFrames={TOTAL} fps={FPS} width={1080} height={1920} />
    <Composition id="Sidra" component={Sidra} durationInFrames={TOTAL_S} fps={FPS} width={1080} height={1920} />
    <Composition id="Precio" component={Precio} durationInFrames={TOTAL_P} fps={FPS} width={1080} height={1920} />
    <Composition id="Fiado" component={Fiado} durationInFrames={TOTAL_F} fps={FPS} width={1080} height={1920} />
  </>
);
