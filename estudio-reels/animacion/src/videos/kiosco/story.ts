// «La caja no cierra»: línea de tiempo sincronizada con la voz de Facundo (2-crudo/la-caja-no-cierra/palabras.json).
// Cuadros de cada palabra (30 fps): faltan 0 · cuarenta 30 · pesos 55 · será 70 · vuelto 121 · fiado 177 · anotar 204
// alguien 251 · llevó 280 · Con 302 · Alitienda 332 · eso 349 · registrado 452 · podés 497 · demo 514 · mismo 543 (fin 550)
export const FPS = 30;
export const TOTAL = 573;
export type V3 = [number, number, number];

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const glide = (u: number) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };

export type Look = "kiosco" | "camara" | "calle";
export type ShotDef = { id: number; a: number; b: number; look: Look };
export const SHOTS: ShotDef[] = [
  { id: 1, a: 0, b: 115, look: "kiosco" },    // «Faltan cuarenta mil pesos… será»
  { id: 2, a: 115, b: 250, look: "kiosco" },  // «un vuelto mal dado o un fiado sin anotar»
  { id: 3, a: 250, b: 318, look: "camara" },  // «¿Alguien se lo llevó?»
  { id: 4, a: 318, b: 470, look: "kiosco" },  // «Con Alitienda eso no pasa, queda todo registrado»
  { id: 5, a: 470, b: TOTAL, look: "calle" }, // «y podés probar la demo ya mismo»
];
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];

export type Cam = { pos: V3; look: V3; fov: number; roll: number };
type K = { f: number; pos: V3; look: V3; fov?: number; roll?: number; dur?: number };
const lerp3 = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** llaves de cámara por toma: cada una se desliza (smootherstep) desde la anterior; nunca queda quieta */
const KEYS: Record<number, K[]> = {
  1: [
    { f: 0, pos: [0.0, 1.62, 5.2], look: [0.0, 1.15, -0.6], fov: 42 },
    { f: 20, pos: [0.2, 1.64, 2.5], look: [0.25, 1.32, -0.6], fov: 40, dur: 30 },   // entra rápido al mostrador
    { f: 50, pos: [0.3, 1.62, 1.85], look: [0.3, 1.38, -0.6], fov: 38, dur: 65 }, // acercamiento lento
  ],
  2: [
    { f: 115, pos: [0.95, 1.7, 1.15], look: [0.4, 1.1, -0.2], fov: 40, roll: 0.03 }, // manos y billetes
    { f: 150, pos: [-0.1, 1.85, 1.2], look: [0.15, 1.22, -0.3], fov: 42, dur: 40 },     // al cuaderno de fiado
    { f: 195, pos: [-0.1, 1.8, 1.05], look: [0.15, 1.2, -0.3], fov: 39, dur: 55 },
  ],
  3: [
    { f: 250, pos: [2.55, 2.75, 2.7], look: [0.0, 0.9, -0.7], fov: 72 },               // cámara de seguridad
    { f: 270, pos: [2.5, 2.72, 2.62], look: [-0.2, 0.9, -0.7], fov: 70, dur: 48 },
  ],
  4: [
    { f: 318, pos: [-0.35, 1.38, 0.95], look: [-0.05, 1.06, 0.1], fov: 36 },             // celular sobre el mostrador
    { f: 330, pos: [-0.2, 1.3, 0.7], look: [-0.05, 1.05, 0.1], fov: 30, dur: 30 },
    { f: 400, pos: [-0.55, 1.55, 1.85], look: [0.1, 1.3, -0.45], fov: 40, dur: 40 },      // abre a Ramón sonriendo
    { f: 440, pos: [-0.5, 1.52, 1.7], look: [0.1, 1.3, -0.45], fov: 39, dur: 30 },
  ],
  5: [
    { f: 470, pos: [0.0, 1.8, 10.5], look: [0.0, 2.2, 3.0], fov: 60 },                   // afuera, frente a la persiana
    { f: 480, pos: [0.0, 2.0, 13.0], look: [0.0, 2.3, 3.0], fov: 60, dur: 80 },         // se aleja
  ],
};
export const camAt = (f: number): Cam => {
  const ks = KEYS[shotAt(f).id];
  let c: Cam = { pos: ks[0].pos, look: ks[0].look, fov: ks[0].fov ?? 40, roll: ks[0].roll ?? 0 };
  for (let i = 1; i < ks.length; i++) {
    const k = ks[i];
    if (f < k.f) break;
    const u = glide((f - k.f) / (k.dur ?? 24));
    c = { pos: lerp3(c.pos, k.pos, u), look: lerp3(c.look, k.look, u), fov: c.fov + ((k.fov ?? c.fov) - c.fov) * u, roll: c.roll + ((k.roll ?? 0) - c.roll) * u };
  }
  // sacudida corta en «cuarenta» (cuadro 30): cambia de signo cada cuadro y se apaga en 7
  const kick = f >= 30 && f < 37 ? (f % 2 ? 1 : -1) * 0.012 * (1 - (f - 30) / 7) : 0;
  return { ...c, pos: [c.pos[0] + kick, c.pos[1] + kick * 0.5, c.pos[2]] };
};

/** foco del desenfoque por toma (punto que queda nítido) */
export const focusAt = (f: number): V3 => {
  const id = shotAt(f).id;
  if (id === 1) return [0.3, 1.5, -0.6];
  if (id === 2) return f < 160 ? [0.4, 1.02, 0.15] : [0.05, 1.1, 0.0];
  if (id === 4) return f < 395 ? [-0.05, 1.06, 0.1] : [0.3, 1.5, -0.6];
  if (id === 5) return [0, 1.6, 3.0];
  return [0, 1.0, -0.6];
};
export const blurAt = (f: number) => [9, 14, 0, 13, 6][shotAt(f).id - 1];

/** estado de la historia en el cuadro f */
export const drawerOpen = (f: number) => f < 318;
export const persiana = (f: number) => (f < 470 ? 0.15 : 0.15 + 0.7 * smooth((f - 485) / 60)); // 0 arriba .. 1 cerrada
export const phoneOn = (f: number) => clamp01((f - 332) / 8);
export const closeOk = (f: number) => f >= 452;
export type Expr = "shock" | "nervous" | "stern" | "smile" | "relief";
export const ramonExpr = (f: number): Expr =>
  f < 70 ? "shock" : f < 250 ? "nervous" : f < 330 ? "stern" : f < 440 ? "relief" : "smile";

/** cifras discretas arriba del cuadro (aparecen 2 cuadros antes de su palabra) */
export const overlayAt = (f: number): { text: string; color: string } | null => {
  if (f >= 28 && f < 115) return { text: "−$40.000", color: "#ff5a4e" };
  if (f >= 115 && f < 175) return { text: f < 145 ? "$340.000" : "$352.000", color: "#ffffff" };
  if (f >= 175 && f < 250) return { text: "Fiado: ?", color: "#ffffff" };
  if (f >= 450 && f < 470) return { text: "$380.000 ✔", color: "#3fd39a" };
  if (f >= 495) return { text: "Probá la demo gratis", color: "#ffffff" };
  return null;
};
