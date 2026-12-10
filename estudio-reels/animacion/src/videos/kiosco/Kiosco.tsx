// «La caja no cierra» · composición. Un mundo three.js (world.ts) posado por cuadro desde story.ts.
// Post (igual que la plantilla del puente): tinta -> desenfoque -> bloom -> tono NEUTRAL -> corrección de color.
import React, { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { AbsoluteFill, Audio, continueRender, delayRender, getInputProps, staticFile, useCurrentFrame } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { EffectComposer } from "@react-three/postprocessing";
import { BlendFunction, BloomEffect, ToneMappingEffect, ToneMappingMode } from "postprocessing";
import { World } from "./world";
import { InkPass, noInkFallback } from "./ink";
import { LensBlur } from "./lensblur";
import { GradeEffect, GRADES, gradeFor } from "./grade";
import { focusAt, blurAt, overlayAt, shotAt } from "./story";

const fwd = new THREE.Vector3(), fpt = new THREE.Vector3();

const Inner: React.FC = () => {
  const f = useCurrentFrame();
  const { camera, scene, advance } = useThree();
  // render sin ventana: la primera pasada del post sale vacía; se pinta 3 veces antes de la foto (no quitar)
  const [warm] = useState(() => delayRender("calentar post-proceso"));
  useEffect(() => {
    let n = 0;
    const tick = () => { advance(performance.now()); if (++n < 3) requestAnimationFrame(tick); else continueRender(warm); };
    requestAnimationFrame(tick);
  }, [advance, warm]);
  const world = useMemo(() => new World(), []);
  const fx = useMemo(() => ({
    ink: new InkPass(scene, camera as THREE.PerspectiveCamera),
    lens: new LensBlur({ maxCoC: 24, nearScale: 1.2 }),
    bloom: new BloomEffect({ blendFunction: BlendFunction.ADD, intensity: 0.6, luminanceThreshold: 1.0, luminanceSmoothing: 0.2, mipmapBlur: true, levels: 6, radius: 0.6 }),
    tone: new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }),
    grade: new GradeEffect(GRADES.day, 1),
  }), [camera, scene]);
  useEffect(() => () => fx.ink.dispose(), [fx]);
  const cam = camera as THREE.PerspectiveCamera;
  world.update(f, cam);
  noInkFallback(world.root);
  cam.getWorldDirection(fwd);
  fpt.set(...focusAt(f));
  fx.lens.focus = Math.max(0.3, fpt.sub(cam.position).dot(fwd));
  fx.lens.cInf = blurAt(f);
  gradeFor(fx.grade, "day");
  return (
    <>
      <primitive object={world.root} dispose={null} />
      <EffectComposer multisampling={4}>
        <primitive object={fx.ink} dispose={null} />
        <primitive object={fx.lens.pre} dispose={null} />
        <primitive object={fx.lens.main} dispose={null} />
        <primitive object={fx.bloom} dispose={null} />
        <primitive object={fx.tone} dispose={null} />
        <primitive object={fx.grade} dispose={null} />
      </EffectComposer>
    </>
  );
};

const FONT = "'DejaVu Sans', 'Arial Black', Arial, sans-serif";
const OUTLINE = "#241726";
const stroke = (w: number) => [[-1,-1],[1,-1],[-1,1],[1,1],[0,-1.4],[0,1.4],[-1.4,0],[1.4,0]].map(([x,y]) => `${x*w}px ${y*w}px 0 ${OUTLINE}`).join(",");

export const Kiosco: React.FC = () => {
  const f = useCurrentFrame();
  const mute = (getInputProps() as { mute?: boolean }).mute;
  const ov = overlayAt(f);
  const secCam = shotAt(f).look === "camara";

  return (
    <AbsoluteFill style={{ background: "#0a0e18" }}>
      <ThreeCanvas width={1080} height={1920} shadows gl={{ antialias: false, stencil: false, powerPreference: "high-performance" }} camera={{ fov: 40, near: 0.05, far: 200 }}>
        <Inner />
      </ThreeCanvas>
      {secCam && <AbsoluteFill style={{ background: "rgba(60,150,90,.55)", mixBlendMode: "multiply" }} />}
      {secCam && <AbsoluteFill style={{ backgroundImage: "repeating-linear-gradient(0deg, rgba(0,0,0,.12) 0 2px, transparent 2px 6px)" }} />}
      {secCam && (
        <AbsoluteFill>
          <div style={{ position: "absolute", top: 150, left: 70, color: "#ff3b30", fontFamily: FONT, fontWeight: 900, fontSize: 54 }}>● REC</div>
          <div style={{ position: "absolute", top: 150, right: 70, color: "#e8ffe8", fontFamily: "monospace", fontWeight: 700, fontSize: 50 }}>23:04:{String(12 + Math.floor((f - 250) / 30)).padStart(2, "0")}</div>
          <div style={{ position: "absolute", bottom: 260, left: 70, color: "#ffffff", fontFamily: "monospace", fontWeight: 700, fontSize: 46, textShadow: "0 0 6px #000" }}>CAM 01 · MOSTRADOR</div>
        </AbsoluteFill>
      )}
      {ov && (
        <div style={{ position: "absolute", top: 230, width: "100%", textAlign: "center", fontFamily: FONT, fontWeight: 900, fontSize: ov.text.length > 14 ? 70 : 92, whiteSpace: "nowrap", color: ov.color, textShadow: stroke(5) }}>{ov.text}</div>
      )}
      {!mute && <Audio src={staticFile("voz.m4a")} />}
    </AbsoluteFill>
  );
};
