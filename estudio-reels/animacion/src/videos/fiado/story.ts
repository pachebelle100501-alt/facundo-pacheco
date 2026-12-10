// «El fiado de diciembre» · 2-crudo/el-fiado/palabras.json
export const FPS = 30;
export const TOTAL = 620;
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const glide = (u: number) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };

export type Look = "kiosco" | "calle";
export type ShotDef = { id: number; a: number; b: number; look: Look };
export const SHOTS: ShotDef[] = [
  { id: 1, a: 0, b: 150, look: "kiosco" },
  { id: 2, a: 150, b: 295, look: "kiosco" },
  { id: 3, a: 295, b: 480, look: "kiosco" },
  { id: 4, a: 480, b: 510, look: "kiosco" },
  { id: 5, a: 510, b: 620, look: "calle" },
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
  1: DUO(0),
  2: NOTE(150),
  3: PHONE(295),
  4: DUO(480),
  5: STREET(510),
};
const KIND: Record<number, Kind> = { 1: "duo", 2: "note", 3: "phone", 4: "duo", 5: "street" };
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

const HITS = [211, 255];
export const drawerOpen = (f: number) => f >= 480 && f < 510;
export const persiana = (f: number) => (f < 510 ? 0.15 : 0.15 + 0.7 * smooth((f - 520) / 50));
export const phoneOn = (f: number) => clamp01((f - 300) / 8);
export const phoneScreen = (_f: number) => 1;
export const ramonExpr = (f: number): Expr => (f < 150 ? "nervous" : f < 229 ? "relief" : f < 298 ? "shock" : f < 480 ? "relief" : "laugh");
export const clienteOn = (f: number) => f < 150 || (f >= 480 && f < 510);
export const clienteExpr = (_f: number): Expr => "grin";
export const clientePos = (_f: number): V3 => [-0.45, 0, 0.8];
export const priceCard = (_f: number) => "$4.200";
export const drawPhone = (g: CanvasRenderingContext2D, _scr: number) => {
  header(g);
  g.fillStyle = "#1f2a33"; g.textAlign = "left"; g.font = "bold 32px sans-serif"; g.fillText("Fiados", 40, 210);
  [["Raúl", "12/12", "$6.000"], ["Doña Elsa", "15/12", "$2.300"], ["Marta", "20/12", "$4.100"]].forEach(([n, d, m], i) => {
    const y = 270 + i * 80;
    g.fillStyle = "#1f2a33"; g.font = "bold 28px sans-serif"; g.textAlign = "left"; g.fillText(n, 40, y);
    g.fillStyle = "#6b7780"; g.font = "22px sans-serif"; g.fillText(d, 40, y + 28);
    g.fillStyle = "#c4302b"; g.font = "bold 28px sans-serif"; g.textAlign = "right"; g.fillText(m, 320, y);
  });
  g.fillStyle = "#25d366"; g.beginPath(); g.roundRect(40, 540, 280, 80, 20); g.fill();
  g.fillStyle = "#ffffff"; g.font = "bold 26px sans-serif"; g.textAlign = "center"; g.fillText("Avisar por WhatsApp", 180, 590);
};
export const overlayAt = (f: number): { text: string; color: string } | null => {
  if (f >= 26 && f < 85) return { text: "DICIEMBRE", color: "#ffd84a" };
  if (f >= 85 && f < 150) return { text: f < 113 ? "«¿Me lo anotás?»" : "«…hasta el aguinaldo»", color: "#ffffff" };
  if (f >= 205 && f < 253) return { text: "ENERO", color: "#ff5a4e" };
  if (f >= 253 && f < 295) return { text: "¿$6.000 o $600?", color: "#ff5a4e" };
  if (f >= 354 && f < 480) return { text: "Nombre · fecha · monto", color: "#3fd39a" };
  if (f >= 481 && f < 510) return { text: "Cobrado ✔", color: "#3fd39a" };
  if (f >= 513) return { text: "Probá la demo gratis", color: "#ffffff" };
  return null;
};
