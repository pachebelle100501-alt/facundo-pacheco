// «Vendí sidra que no tenía»: sincronizado con 2-crudo/vendi-sidra/palabras.json (30 fps).
// 31 16 · diciembre 40 · pedido 65 · sidras 112 · cobrás 139 · heladera 172 · ninguna 199 · cliente 218 · furioso 235
// Con 265 · Alitienda 272 · mostrador 331 · online 385 · stock 419 · Si no hay 443 · no se vende 470
// Pero aparte 519 · cliente vuelve 571 · Probá 617 · demo 632 · gratis 640 (fin ~680)
export const FPS = 30;
export const TOTAL = 700;
export type V3 = [number, number, number];

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const glide = (u: number) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };

export type Look = "kiosco" | "calle";
export type ShotDef = { id: number; a: number; b: number; look: Look };
export const SHOTS: ShotDef[] = [
  { id: 1, a: 0, b: 132, look: "kiosco" },   // «31 de diciembre. Entra un pedido online: 6 sidras»
  { id: 2, a: 132, b: 212, look: "kiosco" }, // «las cobrás… y en la heladera no queda ninguna»
  { id: 3, a: 212, b: 262, look: "kiosco" }, // «El cliente, furioso»
  { id: 4, a: 262, b: 512, look: "kiosco" }, // «Con Alitienda… mismo stock. Si no hay, no se vende»
  { id: 5, a: 512, b: 605, look: "kiosco" }, // «Pero aparte, el cliente vuelve»
  { id: 6, a: 605, b: TOTAL, look: "calle" },// «Probá la demo gratis»
];
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];

export type Cam = { pos: V3; look: V3; fov: number; roll: number };
type K = { f: number; pos: V3; look: V3; fov?: number; roll?: number; dur?: number };
const lerp3 = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const KEYS: Record<number, K[]> = {
  1: [
    { f: 0, pos: [0.0, 1.9, 2.7], look: [0.0, 1.7, -1.5], fov: 52 },                    // kiosco con guirnaldas
    { f: 55, pos: [-0.3, 1.45, 1.1], look: [-0.05, 1.06, 0.12], fov: 36, dur: 30 },     // al celular: pedido
    { f: 95, pos: [-0.2, 1.32, 0.72], look: [-0.05, 1.05, 0.12], fov: 30, dur: 30 },
  ],
  2: [
    { f: 132, pos: [0.5, 1.6, 1.8], look: [0.3, 1.35, -0.6], fov: 40 },                  // Ramón cobra, contento
    { f: 160, pos: [-1.6, 1.4, 0.6], look: [-2.55, 1.2, -1.19], fov: 42, dur: 22 },      // gira a la heladera
    { f: 182, pos: [-2.2, 1.35, 0.2], look: [-2.55, 1.25, -1.19], fov: 38, dur: 30 },    // fila de sidras vacía
  ],
  3: [
    { f: 212, pos: [1.7, 1.55, 2.3], look: [-0.5, 1.45, 1.3], fov: 44 },                // cliente en la puerta
    { f: 222, pos: [1.3, 1.55, 2.1], look: [-0.5, 1.5, 1.3], fov: 36, dur: 35 },
  ],
  4: [
    { f: 262, pos: [-0.35, 1.38, 0.95], look: [-0.05, 1.06, 0.12], fov: 36 },           // celular: Alitienda
    { f: 272, pos: [-0.2, 1.3, 0.7], look: [-0.05, 1.05, 0.12], fov: 30, dur: 30 },
    { f: 380, pos: [-0.15, 1.28, 0.62], look: [-0.05, 1.05, 0.12], fov: 28, dur: 60 },
  ],
  5: [
    { f: 512, pos: [0.0, 1.6, 3.1], look: [-0.2, 1.35, 0.0], fov: 46 },                // cliente vuelve, sonríen
    { f: 530, pos: [-0.1, 1.58, 2.7], look: [-0.2, 1.4, 0.0], fov: 42, dur: 70 },
  ],
  6: [
    { f: 605, pos: [0.0, 1.8, 10.5], look: [0.0, 2.6, 3.0], fov: 60 },                  // afuera: fuegos artificiales
    { f: 615, pos: [0.0, 2.0, 13.0], look: [0.0, 2.9, 3.0], fov: 62, dur: 80 },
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
  // sacudidas cortas: «ninguna» (199) y «furioso» (235)
  const hit = (a: number) => (f >= a && f < a + 7 ? (f % 2 ? 1 : -1) * 0.012 * (1 - (f - a) / 7) : 0);
  const kick = hit(199) + hit(235);
  return { ...c, pos: [c.pos[0] + kick, c.pos[1] + kick * 0.5, c.pos[2]] };
};

export const focusAt = (f: number): V3 => {
  const id = shotAt(f).id;
  if (id === 1) return f < 50 ? [0.3, 1.5, -0.6] : [-0.05, 1.06, 0.12];
  if (id === 2) return f < 160 ? [0.3, 1.5, -0.6] : [-2.55, 1.25, -1.19];
  if (id === 3) return [-0.5, 1.45, 1.3];
  if (id === 4) return [-0.05, 1.06, 0.12];
  if (id === 5) return [-0.2, 1.4, 0.4];
  return [0, 1.6, 3.0];
};
export const blurAt = (f: number) => [8, 11, 12, 13, 9, 5][shotAt(f).id - 1];

/** estado de la historia */
export const drawerOpen = (f: number) => f >= 139 && f < 212;
export const persiana = (f: number) => (f < 605 ? 0.15 : 0.15 + 0.7 * smooth((f - 615) / 60));
/** pantalla del celular: 0 pedido entrante · 1 Alitienda stock compartido · 2 sidra agotada */
export const phoneScreen = (f: number) => (f < 262 ? 0 : f < 447 ? 1 : 2);
export const phoneOn = (f: number) => (f < 262 ? clamp01((f - 60) / 8) : clamp01((f - 268) / 8));
export const closeOk = (f: number) => f >= 447;
export type Expr = "shock" | "nervous" | "stern" | "grin" | "relief" | "laugh";
export const ramonExpr = (f: number): Expr =>
  f < 140 ? "grin" : f < 199 ? "relief" : f < 262 ? "shock" : f < 447 ? "nervous" : f < 512 ? "relief" : "laugh";
export const clienteOn = (f: number) => (f >= 212 && f < 262) || (f >= 512 && f < 605);
export const clienteExpr = (f: number): Expr => (f < 300 ? "stern" : "grin");

export const overlayAt = (f: number): { text: string; color: string } | null => {
  if (f >= 14 && f < 100) return { text: "31/12 · 22:40", color: "#ffd84a" };
  if (f >= 100 && f < 132) return { text: "Pedido online: 6 sidras", color: "#ffffff" };
  if (f >= 137 && f < 182) return { text: "Cobrado ✔", color: "#3fd39a" };
  if (f >= 182 && f < 212) return { text: "Sidras: 0", color: "#ff5a4e" };
  if (f >= 329 && f < 447) return { text: "Mostrador + online = 1 stock", color: "#ffffff" };
  if (f >= 447 && f < 512) return { text: "Sidra: AGOTADA", color: "#ff5a4e" };
  if (f >= 569 && f < 605) return { text: "El cliente vuelve ✔", color: "#3fd39a" };
  if (f >= 615) return { text: "Probá la demo gratis", color: "#ffffff" };
  return null;
};

// ---- datos para world.ts (genérico entre reels del kiosco) ----
export const BURSTS = [[620, -3, 9], [640, 3.5, 10], [662, -0.5, 11], [680, 2, 8.5]];
export const clientePos = (f: number): V3 => {
  if (f < 512) return [-0.5, 0, 1.3];
  return [-0.45, 0, 1.7 - 0.9 * smooth((f - 512) / 25)];
};
export const priceCard = (_f: number) => "$4.200";
const header = (g: CanvasRenderingContext2D, col = "#0B7A52", title = "Alitienda", logo = true) => {
  g.fillStyle = col; g.beginPath(); g.roundRect(18, 30, 324, 120, [30, 30, 0, 0]); g.fill();
  if (logo) {
    g.fillStyle = "#ffffff"; g.beginPath(); g.roundRect(40, 58, 64, 64, 14); g.fill();
    g.fillStyle = col; g.font = "bold 50px sans-serif"; g.textAlign = "center"; g.fillText("A", 72, 108);
  }
  g.fillStyle = "#ffffff"; g.font = "bold 34px sans-serif"; g.textAlign = "left"; g.fillText(title, logo ? 120 : 40, 102);
};
export { header };
export const drawPhone = (g: CanvasRenderingContext2D, scr: number) => {
  if (scr === 0) {
    header(g, "#2f7fd6", "Pedido online", false);
    g.fillStyle = "#1f2a33"; g.font = "bold 40px sans-serif"; g.fillText("Sidra x 6", 40, 240);
    g.font = "30px sans-serif"; g.fillText("Total  $33.000", 40, 300); g.fillText("Pago: aprobado", 40, 350);
    g.fillStyle = "#2f7fd6"; g.beginPath(); g.roundRect(40, 430, 280, 90, 20); g.fill();
    g.fillStyle = "#ffffff"; g.font = "bold 34px sans-serif"; g.textAlign = "center"; g.fillText("Nuevo pedido", 180, 488);
    return;
  }
  header(g);
  g.fillStyle = "#1f2a33"; g.font = "bold 30px sans-serif"; g.fillText("Stock", 40, 210);
  const rows: [string, string, boolean][] = [["Fernet", "12", false], ["Pan dulce", "8", false], ["Sidra", scr === 2 ? "0" : "1", scr === 2]];
  rows.forEach(([n, q, bad], i) => {
    const y = 270 + i * 70; g.font = "30px sans-serif"; g.fillStyle = bad ? "#c4302b" : "#1f2a33"; g.textAlign = "left"; g.fillText(n, 40, y); g.textAlign = "right"; g.fillText(q, 320, y);
  });
  g.textAlign = "center";
  if (scr === 2) { g.fillStyle = "#c4302b"; g.beginPath(); g.roundRect(40, 500, 280, 90, 20); g.fill(); g.fillStyle = "#ffffff"; g.font = "bold 36px sans-serif"; g.fillText("AGOTADA", 180, 558); }
  else { g.fillStyle = "#0B7A52"; g.font = "bold 26px sans-serif"; g.fillText("Mostrador + Online", 180, 540); }
};
