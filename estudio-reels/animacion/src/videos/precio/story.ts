// «Vendiste al precio viejo» · 2-crudo/precio-viejo/palabras.json
export const FPS = 30;
export const TOTAL = 700;
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const glide = (u: number) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };

export type Look = "kiosco" | "calle";
export type ShotDef = { id: number; a: number; b: number; look: Look };
export const SHOTS: ShotDef[] = [
  { id: 1, a: 0, b: 125, look: "kiosco" },
  { id: 2, a: 125, b: 200, look: "kiosco" },
  { id: 3, a: 200, b: 276, look: "kiosco" },
  { id: 4, a: 276, b: 560, look: "kiosco" },
  { id: 5, a: 560, b: 640, look: "kiosco" },
  { id: 6, a: 640, b: 700, look: "calle" },
];
// encuadres probados en «sidra»
const WIDE = (f: number): K[] => [{ f, pos: [0.0, 1.9, 2.7], look: [0.0, 1.7, -1.5], fov: 52 }, { f: f + 20, pos: [0.5, 1.6, 1.8], look: [0.3, 1.35, -0.6], fov: 40, dur: 60 }];
const PHONE = (f: number): K[] => [{ f, pos: [-0.35, 1.38, 0.95], look: [-0.05, 1.06, 0.12], fov: 36 }, { f: f + 10, pos: [-0.2, 1.3, 0.7], look: [-0.05, 1.05, 0.12], fov: 30, dur: 30 }, { f: f + 120, pos: [-0.15, 1.28, 0.62], look: [-0.05, 1.05, 0.12], fov: 28, dur: 60 }];
const DUO = (f: number): K[] => [{ f, pos: [0.0, 1.6, 3.1], look: [-0.2, 1.35, 0.0], fov: 46 }, { f: f + 15, pos: [-0.1, 1.58, 2.7], look: [-0.2, 1.4, 0.0], fov: 42, dur: 70 }];
const SHELF = (f: number): K[] => [{ f, pos: [-1.0, 2.0, 0.2], look: [-1.6, 2.5, -1.9], fov: 40 }, { f: f + 10, pos: [-1.3, 2.3, -0.6], look: [-1.6, 2.55, -1.9], fov: 34, dur: 50 }];
const NOTE = (f: number): K[] => [{ f, pos: [-0.1, 1.75, 1.0], look: [-0.32, 1.0, 0.16], fov: 40 }, { f: f + 10, pos: [-0.2, 1.75, 0.95], look: [-0.32, 1.0, 0.16], fov: 40, dur: 60 }];
const STREET = (f: number): K[] => [{ f, pos: [0.0, 1.8, 10.5], look: [0.0, 2.6, 3.0], fov: 60 }, { f: f + 10, pos: [0.0, 2.0, 13.0], look: [0.0, 2.9, 3.0], fov: 62, dur: 80 }];
type Kind = "wide" | "phone" | "duo" | "shelf" | "note" | "street";
const FOCUS: Record<Kind, V3> = { wide: [0.3, 1.5, -0.6], phone: [-0.05, 1.06, 0.12], duo: [-0.2, 1.4, 0.4], shelf: [-1.6, 2.55, -1.9], note: [-0.32, 1.0, 0.16], street: [0, 1.6, 3.0] };
const BLUR: Record<Kind, number> = { wide: 8, phone: 13, duo: 9, shelf: 10, note: 12, street: 5 };
const KEYS: Record<number, K[]> = {
  1: WIDE(0),
  2: SHELF(125),
  3: DUO(200),
  4: PHONE(276),
  5: SHELF(560),
  6: STREET(640),
};
const KIND: Record<number, Kind> = { 1: "wide", 2: "shelf", 3: "duo", 4: "phone", 5: "shelf", 6: "street" };
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export type Cam = { pos: V3; look: V3; fov: number; roll: number };
type K = { f: number; pos: V3; look: V3; fov?: number; roll?: number; dur?: number };
const lerp3 = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const camAt = (f: number): Cam => {
  const ks = KEYS[shotAt(f).id];
  let c: Cam = { pos: ks[0].pos, look: ks[0].look, fov: ks[0].fov ?? 40, roll: ks[0].roll ?? 0 };
  for (let i = 1; i < ks.length; i++) {
    const k = ks[i];
    if (f < k.f) break;
    const u = glide((f - k.f) / (k.dur ?? 24));
    c = { pos: lerp3(c.pos, k.pos, u), look: lerp3(c.look, k.look, u), fov: c.fov + ((k.fov ?? c.fov) - c.fov) * u, roll: c.roll + ((k.roll ?? 0) - c.roll) * u };
  }
  const hit = (a: number) => (f >= a && f < a + 7 ? (f % 2 ? 1 : -1) * 0.012 * (1 - (f - a) / 7) : 0);
  const kick = HITS.reduce((s, a) => s + hit(a), 0);
  return { ...c, pos: [c.pos[0] + kick, c.pos[1] + kick * 0.5, c.pos[2]] };
};
export const focusAt = (f: number): V3 => FOCUS[shotKind(f)];
export const blurAt = (f: number) => BLUR[shotKind(f)];
const shotKind = (f: number) => KIND[shotAt(f).id];
export const BURSTS = [[99999, 0, 0], [99999, 0, 0], [99999, 0, 0], [99999, 0, 0]];
export type Expr = "shock" | "nervous" | "stern" | "grin" | "relief" | "laugh";
const header = (g: CanvasRenderingContext2D, col = "#0B7A52", title = "Alitienda", logo = true) => {
  g.fillStyle = col; g.beginPath(); g.roundRect(18, 30, 324, 120, [30, 30, 0, 0]); g.fill();
  if (logo) {
    g.fillStyle = "#ffffff"; g.beginPath(); g.roundRect(40, 58, 64, 64, 14); g.fill();
    g.fillStyle = col; g.font = "bold 50px sans-serif"; g.textAlign = "center"; g.fillText("A", 72, 108);
  }
  g.fillStyle = "#ffffff"; g.font = "bold 34px sans-serif"; g.textAlign = "left"; g.fillText(title, logo ? 120 : 40, 102);
};

const HITS = [201, 251];
export const drawerOpen = (f: number) => f >= 220 && f < 276;
export const persiana = (f: number) => (f < 640 ? 0.15 : 0.15 + 0.7 * smooth((f - 650) / 50));
export const phoneOn = (f: number) => clamp01((f - 280) / 8);
export const phoneScreen = (f: number) => (f < 440 ? 0 : f < 459 ? 1 : f < 476 ? 2 : f < 506 ? 3 : f < 540 ? 2 : 4);
export const ramonExpr = (f: number): Expr => (f < 276 ? "grin" : f < 540 ? "relief" : "laugh");
export const clienteOn = (f: number) => f >= 200 && f < 276;
export const clienteExpr = (_f: number): Expr => "grin";
export const clientePos = (_f: number): V3 => [-0.45, 0, 0.8];
export const priceCard = (f: number) => (f >= 548 ? "$5.040" : "$4.200");
export const drawPhone = (g: CanvasRenderingContext2D, scr: number) => {
  header(g);
  g.fillStyle = "#1f2a33"; g.textAlign = "left";
  if (scr < 4) {
    g.font = "bold 32px sans-serif"; g.fillText("Actualizar precios", 40, 215);
    g.font = "26px sans-serif"; g.fillText("Aumento del proveedor:", 40, 265);
    ["+4%", "+20%", "+5%"].forEach((t, i) => {
      const on = scr === i + 1, y = 310 + i * 95;
      g.fillStyle = on ? "#0B7A52" : "#eef2f0"; g.beginPath(); g.roundRect(40, y, 280, 76, 18); g.fill();
      g.fillStyle = on ? "#ffffff" : "#1f2a33"; g.font = "bold 38px sans-serif"; g.textAlign = "center"; g.fillText(t, 180, y + 52);
    });
    return;
  }
  g.fillStyle = "#0B7A52"; g.font = "bold 30px sans-serif"; g.fillText("✔ Precios +20%", 40, 215);
  [["Yerba", "$5.040"], ["Alfajor", "$1.080"], ["Gaseosa", "$3.480"]].forEach(([n, p], i) => {
    const y = 290 + i * 70; g.fillStyle = "#1f2a33"; g.font = "30px sans-serif"; g.textAlign = "left"; g.fillText(n, 40, y); g.textAlign = "right"; g.fillText(p, 320, y);
  });
  g.textAlign = "center"; g.fillStyle = "#0B7A52"; g.font = "bold 26px sans-serif"; g.fillText("Mostrador + Online", 180, 540);
};
export const overlayAt = (f: number): { text: string; color: string } | null => {
  if (f >= 63 && f < 125) return { text: "Proveedor: +20%", color: "#ff5a4e" };
  if (f >= 127 && f < 200) return { text: "Cobrás $4.200 (viejo)", color: "#ffffff" };
  if (f >= 200 && f < 276) return { text: f < 249 ? "−$840 por venta" : "−$840 −$840 −$840", color: "#ff5a4e" };
  if (f >= 295 && f < 440) return { text: "Cargás el aumento", color: "#ffffff" };
  if (f >= 521 && f < 640) return { text: "Mostrador + online ✔", color: "#3fd39a" };
  if (f >= 646) return { text: "Probá la demo gratis", color: "#ffffff" };
  return null;
};
