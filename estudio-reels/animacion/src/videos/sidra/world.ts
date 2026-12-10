// Kiosco de barrio de noche: geometría simple con texturas pintadas (Canvas2D), sombreado de dos tonos (shade.ts)
// y Ramón como tarjeta plana dibujada con toon.ts. update(f, cam) deja todo posado para el cuadro f.
import * as THREE from "three";
import { ctex, rng } from "../kiosco/paint";
import { twoTone, TONE } from "../kiosco/shade";
import { NOINK } from "../kiosco/ink";
import { Pen, bodyFront, Outfit } from "../kiosco/toon";
import { V3, camAt, shotAt, drawerOpen, persiana, phoneOn, phoneScreen, clienteOn, clienteExpr, ramonExpr, smooth } from "./story";

const RAMON: Outfit = { jacket: "#c4553f", pants: "#3b3f52", boots: "#4a3528", hat: "hair", hair: "#3a2a20", moustache: "#3a2a20", skin: "#f1c9a2", build: "stout" };
const CLIENTE: Outfit = { jacket: "#2f7fd6", pants: "#2b2f3a", boots: "#222222", hat: "hair", hair: "#1c1410", skin: "#e0b088" };
const SU = 0.00216; // metros por unidad de dibujo (1000 u = 2,16 m)

const lam = (p: THREE.MeshLambertMaterialParameters, lift = 1) => twoTone(new THREE.MeshLambertMaterial(p), lift);
const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  o.position.set(x, y + h / 2, z); o.castShadow = true; o.receiveShadow = true;
  return o;
};
const card = (tex: THREE.Texture, w: number, h: number, basic = true) => {
  const m = basic ? new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05, toneMapped: true }) : lam({ map: tex, transparent: true, alphaTest: 0.5 });
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  return o;
};

// ---------------- texturas pintadas ----------------
const tiles = () => ctex("baldosa", 512, 512, (g, r) => {
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
    g.fillStyle = (i + j) % 2 ? "#d9d2c3" : "#a8493c"; g.fillRect(i * 64, j * 64, 64, 64);
    g.fillStyle = `rgba(0,0,0,${0.04 * r()})`; g.fillRect(i * 64, j * 64, 64, 64);
  }
  g.strokeStyle = "#3a2a26"; g.lineWidth = 3;
  for (let k = 0; k <= 8; k++) { g.beginPath(); g.moveTo(k * 64, 0); g.lineTo(k * 64, 512); g.moveTo(0, k * 64); g.lineTo(512, k * 64); g.stroke(); }
});
const wallTex = () => ctex("pared", 512, 512, (g, r) => {
  g.fillStyle = "#e6d9a8"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(120,90,40,${0.05 * r()})`; g.fillRect(r() * 512, r() * 512, 6 + 20 * r(), 4 + 10 * r()); }
  g.fillStyle = "#4f8f6f"; g.fillRect(0, 380, 512, 132); // zócalo pintado
  g.fillStyle = "#3c7258"; g.fillRect(0, 376, 512, 8);
});
const woodTex = () => ctex("madera", 512, 256, (g, r) => {
  g.fillStyle = "#8a5634"; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(60,30,15,${0.25 + 0.3 * r()})`; g.lineWidth = 1 + 2 * r(); g.beginPath(); const y = r() * 256; g.moveTo(0, y); g.bezierCurveTo(170, y + 8 * r(), 340, y - 8 * r(), 512, y + 4 * r()); g.stroke(); }
  g.fillStyle = "#2b1a10"; for (let x = 0; x < 512; x += 128) g.fillRect(x, 0, 4, 256);
});
/** frente del estante: hileras de productos de colores (paquetes, botellas, golosinas) */
const shelfTex = () => ctex("estante", 1024, 1024, (g, r) => {
  g.fillStyle = "#6a4128"; g.fillRect(0, 0, 1024, 1024);
  const cols = ["#e94b3c", "#f2c230", "#2f7fd6", "#f08a2c", "#6cbf4a", "#ffffff", "#c43c8f", "#1f2a44", "#e8e0c8"];
  for (let row = 0; row < 5; row++) {
    const y0 = 30 + row * 200, h = 150;
    let x = 14;
    while (x < 1000) {
      const w = 34 + 60 * r(), hh = h * (0.55 + 0.45 * r()), c = cols[Math.floor(r() * cols.length)];
      const bottle = r() < 0.3;
      g.fillStyle = c; g.strokeStyle = "#241726"; g.lineWidth = 4;
      if (bottle) { g.beginPath(); g.roundRect(x, y0 + h - hh, w * 0.7, hh, 10); g.fill(); g.stroke(); g.fillStyle = "#ffffff"; g.fillRect(x + 4, y0 + h - hh * 0.55, w * 0.7 - 8, hh * 0.2); }
      else { g.beginPath(); g.rect(x, y0 + h - hh, w, hh); g.fill(); g.stroke(); g.fillStyle = "rgba(255,255,255,.75)"; g.fillRect(x + 6, y0 + h - hh + 10, w - 12, 10); }
      x += w + 6;
    }
    g.fillStyle = "#3b2416"; g.fillRect(0, y0 + h, 1024, 22); // tabla
  }
});
const fridgeTex = () => ctex("heladera", 512, 1024, (g, r) => {
  g.fillStyle = "#cfeaf6"; g.fillRect(0, 0, 512, 1024);
  const cols = ["#d8262d", "#1f6fd1", "#f6a623", "#3cae4b", "#7a2b8a"];
  for (let row = 0; row < 5; row++) for (let i = 0; i < 6; i++) {
    if (row === 1) continue; // fila de sidras: vacía
    const c = cols[Math.floor(r() * 5)], x = 30 + i * 78, y = 120 + row * 175;
    g.fillStyle = c; g.strokeStyle = "#241726"; g.lineWidth = 4;
    g.beginPath(); g.roundRect(x, y, 52, 130, 14); g.fill(); g.stroke();
    g.fillStyle = "#ffffff"; g.fillRect(x + 6, y + 50, 40, 22);
  }
  g.fillStyle = "#fff36b"; g.strokeStyle = "#241726"; g.lineWidth = 5; g.fillRect(150, 395, 212, 70); g.strokeRect(150, 395, 212, 70);
  g.fillStyle = "#c4302b"; g.font = "bold 46px sans-serif"; g.textAlign = "center"; g.fillText("SIDRA", 256, 446); g.textAlign = "left";
  g.fillStyle = "#d8262d"; g.fillRect(0, 0, 512, 90);
  g.fillStyle = "#ffffff"; g.font = "bold 62px sans-serif"; g.textAlign = "center"; g.fillText("BEBIDAS FRÍAS", 256, 66);
  g.strokeStyle = "#9fb6c2"; g.lineWidth = 18; g.strokeRect(9, 9, 494, 1006);
});
const notebookTex = () => ctex("cuaderno", 512, 360, (g) => {
  g.fillStyle = "#f7f2e2"; g.fillRect(0, 0, 512, 360);
  g.strokeStyle = "#9bb8d8"; g.lineWidth = 2; for (let y = 40; y < 360; y += 28) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }
  g.strokeStyle = "#e07070"; g.beginPath(); g.moveTo(60, 0); g.lineTo(60, 360); g.stroke();
  g.fillStyle = "#1a2a7a"; g.font = "bold italic 34px serif";
  ["Raúl  $6.000", "Doña Elsa  $2.300", "el de la moto  ¿?", "Raúl  $4.500", "pan + leche  —"].forEach((s, i) => g.fillText(s, 72, 70 + i * 58));
  g.fillStyle = "#241726"; g.fillRect(250, 0, 12, 360);
});
const billTex = () => ctex("billete", 256, 120, (g) => {
  g.fillStyle = "#c8a46a"; g.fillRect(0, 0, 256, 120);
  g.strokeStyle = "#6b4f2a"; g.lineWidth = 6; g.strokeRect(6, 6, 244, 108);
  g.fillStyle = "#8a6a3a"; g.beginPath(); g.arc(70, 60, 32, 0, 7); g.fill();
  g.fillStyle = "#5a4020"; g.font = "bold 40px sans-serif"; g.fillText("10000", 120, 76);
});
const phoneTex = (on: number, scr: number) => ctex(`cel_${on.toFixed(2)}_${scr}`, 360, 720, (g) => {
  g.fillStyle = "#1b1b22"; g.beginPath(); g.roundRect(0, 0, 360, 720, 48); g.fill();
  g.fillStyle = on > 0 ? "#ffffff" : "#0d0d12"; g.beginPath(); g.roundRect(18, 30, 324, 660, 30); g.fill();
  if (on <= 0) return;
  g.globalAlpha = on;
  const head = scr === 0 ? "#2f7fd6" : "#0B7A52";
  g.fillStyle = head; g.beginPath(); g.roundRect(18, 30, 324, 120, [30, 30, 0, 0]); g.fill();
  g.fillStyle = "#ffffff"; g.font = "bold 36px sans-serif"; g.textAlign = "left";
  g.fillStyle = "#1f2a33";
  if (scr === 0) {
    g.fillStyle = "#ffffff"; g.fillText("Pedido online", 40, 102);
    g.fillStyle = "#1f2a33"; g.font = "bold 40px sans-serif"; g.fillText("Sidra x 6", 40, 240);
    g.font = "30px sans-serif"; g.fillText("Total  $33.000", 40, 300); g.fillText("Pago: aprobado", 40, 350);
    g.fillStyle = "#2f7fd6"; g.beginPath(); g.roundRect(40, 430, 280, 90, 20); g.fill();
    g.fillStyle = "#ffffff"; g.font = "bold 34px sans-serif"; g.textAlign = "center"; g.fillText("Nuevo pedido", 180, 488);
    return;
  }
  g.fillStyle = "#ffffff"; g.beginPath(); g.roundRect(40, 58, 64, 64, 14); g.fill();
  g.fillStyle = "#0B7A52"; g.font = "bold 50px sans-serif"; g.textAlign = "center"; g.fillText("A", 72, 108);
  g.fillStyle = "#ffffff"; g.font = "bold 34px sans-serif"; g.textAlign = "left"; g.fillText("Alitienda", 120, 102);
  g.fillStyle = "#1f2a33"; g.font = "bold 30px sans-serif"; g.fillText("Stock", 40, 210);
  const rows: [string, string, boolean][] = [["Fernet", "12", false], ["Pan dulce", "8", false], ["Sidra", scr === 2 ? "0" : "1", scr === 2]];
  rows.forEach(([n, q, bad], i) => {
    const y = 270 + i * 70; g.font = "30px sans-serif"; g.fillStyle = bad ? "#c4302b" : "#1f2a33"; g.textAlign = "left"; g.fillText(n, 40, y); g.textAlign = "right"; g.fillText(q, 320, y);
  });
  g.textAlign = "center";
  if (scr === 2) { g.fillStyle = "#c4302b"; g.beginPath(); g.roundRect(40, 500, 280, 90, 20); g.fill(); g.fillStyle = "#ffffff"; g.font = "bold 36px sans-serif"; g.fillText("AGOTADA", 180, 558); }
  else { g.fillStyle = "#0B7A52"; g.font = "bold 26px sans-serif"; g.fillText("Mostrador + Online", 180, 540); }
});
const shutterTex = () => ctex("persiana", 1024, 1024, (g) => {
  g.fillStyle = "#9aa2ab"; g.fillRect(0, 0, 1024, 1024);
  for (let y = 0; y < 1024; y += 32) { g.fillStyle = "#7d858e"; g.fillRect(0, y + 24, 1024, 8); g.fillStyle = "#b5bcc4"; g.fillRect(0, y, 1024, 4); }
  // logo pintado en la persiana
  g.fillStyle = "#0B7A52"; g.beginPath(); g.roundRect(312, 300, 400, 400, 80); g.fill();
  g.fillStyle = "#ffffff"; g.font = "bold 330px sans-serif"; g.textAlign = "center"; g.fillText("A", 512, 620);
  g.fillStyle = "#0B7A52"; g.font = "bold 120px sans-serif"; g.fillText("alitienda", 512, 860);
});
const signTex = () => ctex("cartel", 1024, 256, (g) => {
  g.fillStyle = "#f2c230"; g.fillRect(0, 0, 1024, 256);
  g.strokeStyle = "#241726"; g.lineWidth = 16; g.strokeRect(8, 8, 1008, 240);
  g.fillStyle = "#c4302b"; g.font = "bold 118px sans-serif"; g.textAlign = "center"; g.fillText("KIOSCO RAMÓN", 512, 170);
});
const streetTex = () => ctex("vereda", 512, 512, (g, r) => {
  g.fillStyle = "#59606b"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.strokeStyle = "#3d434c"; g.lineWidth = 4; g.strokeRect(i * 128, j * 128, 128, 128); }
  for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(0,0,0,${0.08 * r()})`; g.fillRect(r() * 512, r() * 512, 4, 4); }
});

// ---------------- mundo ----------------
export class World {
  root = new THREE.Group();
  private light: THREE.DirectionalLight;
  private drawer: THREE.Mesh;
  private phone: THREE.Mesh; private phoneMat: THREE.MeshBasicMaterial; private glow: THREE.Mesh;
  private shutter: THREE.Mesh;
  private ramon: THREE.Mesh; private ramonMat: THREE.MeshBasicMaterial; private ramonCv: HTMLCanvasElement; private ramonTex: THREE.CanvasTexture;
  private ramonKey = "";
  private bills: THREE.Group;
  private fan!: THREE.Group;
  private bulbs: THREE.Mesh[] = [];
  private sparks!: THREE.Points; private sparkSeed: { o: THREE.Vector3; v: THREE.Vector3; t0: number; c: THREE.Color }[] = [];
  private cli!: THREE.Mesh; private cliCv!: HTMLCanvasElement; private cliTex!: THREE.CanvasTexture; private cliKey = "";

  constructor() {
    const R = this.root;
    const tubeDir = new THREE.Vector3(0.35, 1.0, 0.55).normalize();
    this.light = new THREE.DirectionalLight("#f4fbff", 2.4);
    this.light.position.copy(tubeDir).multiplyScalar(12); this.light.target.position.set(0, 0, 0);
    this.light.castShadow = true; this.light.shadow.mapSize.set(2048, 2048);
    const sc = this.light.shadow.camera; sc.left = -6; sc.right = 6; sc.top = 6; sc.bottom = -6; sc.near = 1; sc.far = 30;
    this.light.shadow.bias = -0.0004; this.light.shadow.normalBias = 0.02;
    R.add(this.light, this.light.target, new THREE.HemisphereLight("#dbe8ff", "#5a4a60", 0.6));
    // luz fría de tubo: lado iluminado blanco azulado, sombras violeta-azul (nunca negras)
    TONE.uLitCol.value.set(1.12, 1.15, 1.18); TONE.uShadeCol.value.set(0.42, 0.4, 0.6); TONE.uShadeLift.value.set(0.04, 0.05, 0.1);
    TONE.uLambert.value = 0.35; TONE.uSideK.value = 0.86; TONE.uTerm.value = 0.2; TONE.uSat.value = 1.08;

    const floor = tiles(); floor.repeat.set(4, 6);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 6), lam({ map: floor })); fl.rotation.x = -Math.PI / 2; fl.position.set(0, 0, 0.6); fl.receiveShadow = true; R.add(fl);
    const wt = wallTex(); wt.repeat.set(2, 1);
    const wall = (w: number, x: number, z: number, ry: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 3), lam({ map: wt })); m.position.set(x, 1.5, z); m.rotation.y = ry; m.receiveShadow = true; R.add(m); };
    wall(6.4, 0, -2.4, 0); wall(6, -3.2, 0.6, Math.PI / 2); wall(6, 3.2, 0.6, -Math.PI / 2);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 6), lam({ color: "#efe9d8" })); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 3, 0.6); R.add(ceil);
    // tubo fluorescente (emisivo: el bloom lo hace brillar)
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.6, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.4, 3.6) }));
    tube.rotation.z = Math.PI / 2; tube.position.set(0, 2.9, 0.3); tube.layers.set(NOINK); R.add(tube);
    // estantes del fondo
    const st = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.3, 0.45), [lam({ color: "#6a4128" }), lam({ color: "#6a4128" }), lam({ color: "#6a4128" }), lam({ color: "#6a4128" }), lam({ map: shelfTex() }), lam({ color: "#6a4128" })]);
    st.position.set(0.3, 1.25, -2.15); st.castShadow = st.receiveShadow = true; R.add(st);
    // heladera de bebidas (puerta que brilla)
    R.add(box(0.95, 2.05, 0.8, lam({ color: "#e9eef2" }), -2.55, 0, -1.6));
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 1.85), new THREE.MeshBasicMaterial({ map: fridgeTex(), color: new THREE.Color(1.25, 1.3, 1.35) }));
    door.position.set(-2.55, 1.06, -1.19); R.add(door);
    // mostrador de madera con tapa
    const wd = woodTex(); wd.repeat.set(2, 1);
    R.add(box(3.6, 0.95, 0.65, lam({ map: wd }), 0.1, 0, 0));
    R.add(box(3.75, 0.05, 0.8, lam({ color: "#bfb39a" }), 0.1, 0.95, 0));
    // caja registradora + cajón
    R.add(box(0.5, 0.28, 0.42, lam({ color: "#2c3440" }), 0.75, 1.0, -0.05));
    R.add(box(0.36, 0.18, 0.06, lam({ color: "#9fd6a8" }), 0.75, 1.28, -0.15));
    this.drawer = box(0.46, 0.09, 0.4, lam({ color: "#b9c2cc" }), 0.75, 0.9, -0.05); R.add(this.drawer);
    // cuaderno de fiado
    const nb = card(notebookTex(), 0.42, 0.3, false); nb.rotation.x = -Math.PI / 2; nb.rotation.z = 0.15; nb.position.set(-0.32, 1.004, 0.16); nb.receiveShadow = true; R.add(nb);
    // billetes sobre el mostrador
    this.bills = new THREE.Group();
    const bt = billTex(), rr = rng(7);
    for (let i = 0; i < 9; i++) { const b = card(bt, 0.16, 0.075, false); b.rotation.x = -Math.PI / 2; b.rotation.z = rr() * 1.2 - 0.6; b.position.set(0.25 + rr() * 0.3, 1.003 + i * 0.002, 0.12 + rr() * 0.12); this.bills.add(b); }
    R.add(this.bills);
    // celular
    this.phoneMat = new THREE.MeshBasicMaterial({ map: phoneTex(0, 0) });
    this.phone = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.18), this.phoneMat);
    this.phone.rotation.x = -Math.PI / 2 + 0.7; this.phone.position.set(-0.05, 1.06, 0.12); this.phone.layers.set(NOINK); R.add(this.phone);
    this.glow = new THREE.Mesh(new THREE.CircleGeometry(0.16, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 1.6, 0.9), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.glow.rotation.x = -Math.PI / 2; this.glow.position.set(-0.05, 0.98, 0.12); this.glow.layers.set(NOINK); R.add(this.glow);
    // frente: marco, cartel, persiana; afuera vereda y calle de noche
    const frame = lam({ color: "#3a5f8a" });
    R.add(box(0.25, 3, 0.25, frame, -2.2, 0, 3.0), box(0.25, 3, 0.25, frame, 2.2, 0, 3.0), box(4.7, 0.45, 0.3, frame, 0, 2.55, 3.0));
    const wallF = lam({ map: wt });
    R.add(box(1.0, 3, 0.2, wallF, -2.85, 0, 3.0), box(1.0, 3, 0.2, wallF, 2.85, 0, 3.0));
    const sign = card(signTex(), 3.6, 0.9, false); sign.position.set(0, 3.45, 3.17); R.add(sign);
    R.add(box(4.7, 0.9, 0.2, lam({ color: "#d9c79a" }), 0, 3.0, 3.0));
    this.shutter = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.6), lam({ map: shutterTex() }));
    this.shutter.position.set(0, 2.5, 3.16); this.shutter.castShadow = true; R.add(this.shutter);
    const sw = streetTex(); sw.repeat.set(9, 6);
    const walk = new THREE.Mesh(new THREE.PlaneGeometry(20, 14), lam({ map: sw })); walk.rotation.x = -Math.PI / 2; walk.position.set(0, 0, 10.1); walk.receiveShadow = true; R.add(walk);
    // cielo nocturno (detrás de todo)
    const sky = new THREE.Mesh(new THREE.SphereGeometry(80, 24, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.012, 0.02, 0.06), side: THREE.BackSide, fog: false }));
    sky.layers.set(NOINK); R.add(sky);
    // farol de la calle
    R.add(box(0.12, 4.2, 0.12, lam({ color: "#2a2f38" }), 3.6, 0, 6.2));
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.2, 1.6) })); lamp.position.set(3.6, 4.25, 6.2); lamp.layers.set(NOINK); R.add(lamp);
    // detalles de barrio: carteles de precios a mano, frascos de golosinas, ventilador de techo
    const priceTex = (t: string, p: string, c: string) => ctex(`precio_${t}`, 256, 200, (g) => {
      g.fillStyle = c; g.fillRect(0, 0, 256, 200); g.strokeStyle = "#241726"; g.lineWidth = 8; g.strokeRect(4, 4, 248, 192);
      g.fillStyle = "#241726"; g.textAlign = "center"; g.font = "bold 44px sans-serif"; g.fillText(t, 128, 70);
      g.fillStyle = "#c4302b"; g.font = "bold 64px sans-serif"; g.fillText(p, 128, 160);
    });
    ([["YERBA", "$4.200", "#fff36b", -1.6, 2.55], ["ALFAJOR", "$900", "#ffffff", -0.85, 2.6], ["GASEOSA", "$2.900", "#9ef0c0", 1.9, 2.55]] as const)
      .forEach(([t, p, c, x, y], i) => { const s = card(priceTex(t, p, c), 0.5, 0.39, false); s.position.set(x, y, -1.9); s.rotation.z = (i - 1) * 0.06; R.add(s); });
    const jarM = new THREE.MeshPhongMaterial({ color: "#dff3ff", transparent: true, opacity: 0.55, shininess: 80 });
    (["#e94b3c", "#f2c230", "#6cbf4a"]).forEach((c, i) => {
      const x = -1.35 + i * 0.28;
      const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.26, 20), jarM); jar.position.set(x, 1.1, 0.05); R.add(jar);
      const fill = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.16, 16), lam({ color: c })); fill.position.set(x, 1.06, 0.05); R.add(fill);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.04, 20), lam({ color: "#d14a3a" })); lid.position.set(x, 1.25, 0.05); R.add(lid);
    });
    this.fan = new THREE.Group(); this.fan.position.set(-1.2, 2.7, 1.2);
    this.fan.add(box(0.05, 0.3, 0.05, lam({ color: "#e8e2d2" }), 0, 0, 0));
    for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.015, 0.14), lam({ color: "#8a5634" })); b.position.set(0.35 * Math.cos(i * Math.PI / 2), 0, 0.35 * Math.sin(i * Math.PI / 2)); b.rotation.y = -i * Math.PI / 2; this.fan.add(b); }
    R.add(this.fan);
    // guirnaldas de fin de año: lamparitas emisivas en curva sobre la pared del fondo y el frente
    const bc = [new THREE.Color(3, 0.5, 0.4), new THREE.Color(3, 2.4, 0.5), new THREE.Color(0.5, 2.6, 0.9), new THREE.Color(0.6, 1.2, 3)];
    const garland = (x0: number, x1: number, y: number, z: number, sag: number) => {
      for (let i = 0; i <= 22; i++) {
        const u = i / 22, x = x0 + (x1 - x0) * u, yy = y - sag * 4 * u * (1 - u);
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshBasicMaterial({ color: bc[i % 4].clone() }));
        m.position.set(x, yy, z); m.layers.set(NOINK); m.userData.c = bc[i % 4]; m.userData.k = i; R.add(m); this.bulbs.push(m);
      }
    };
    garland(-2.9, 2.9, 2.85, -2.3, 0.35); garland(-2.9, 2.9, 2.85, 2.7, 0.3); garland(-3.1, -3.1 + 0.001, 2.85, 0.6, 0);
    garland(-2.2, 2.2, 3.0, 3.25, 0.25);
    // fuegos artificiales (puntos aditivos que estallan en el cielo; se ven sólo afuera)
    const N = 600, rs = rng(31);
    const pal = [new THREE.Color(3, 1, 0.6), new THREE.Color(1, 3, 1.4), new THREE.Color(3, 2.6, 0.8), new THREE.Color(1.2, 1.6, 3.4)];
    const bursts = [[620, -3, 9], [640, 3.5, 10], [662, -0.5, 11], [680, 2, 8.5]];
    for (let i = 0; i < N; i++) {
      const b = bursts[i % 4]; const th = rs() * 6.28, ph = Math.acos(2 * rs() - 1), sp = 2.2 + rs() * 0.6;
      this.sparkSeed.push({ o: new THREE.Vector3(b[1], b[2], -6), v: new THREE.Vector3(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)).multiplyScalar(sp), t0: b[0], c: pal[(i >> 2) % 4] });
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    sg.setAttribute("color", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    this.sparks = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.16, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.sparks.frustumCulled = false; this.sparks.layers.set(NOINK); R.add(this.sparks);
    // cliente (tarjeta plana del lado de la vereda)
    this.cliCv = document.createElement("canvas"); this.cliCv.width = 1200; this.cliCv.height = 2000;
    this.cliTex = new THREE.CanvasTexture(this.cliCv); this.cliTex.colorSpace = THREE.SRGBColorSpace;
    const cg = new THREE.PlaneGeometry(600 * SU, 1000 * SU); cg.translate(0, (975 - 500) * SU, 0);
    this.cli = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ map: this.cliTex, alphaTest: 0.5, side: THREE.DoubleSide, color: new THREE.Color(0.97, 0.99, 1.04) }));
    this.cli.scale.setScalar(0.95); this.cli.layers.set(NOINK); R.add(this.cli);
    // Ramón (tarjeta plana detrás del mostrador)
    this.ramonCv = document.createElement("canvas"); this.ramonCv.width = 1200; this.ramonCv.height = 2000;
    this.ramonTex = new THREE.CanvasTexture(this.ramonCv); this.ramonTex.colorSpace = THREE.SRGBColorSpace; this.ramonTex.anisotropy = 8;
    this.ramonMat = new THREE.MeshBasicMaterial({ map: this.ramonTex, alphaTest: 0.5, side: THREE.DoubleSide, color: new THREE.Color(0.97, 0.99, 1.04) });
    const g = new THREE.PlaneGeometry(600 * SU, 1000 * SU); g.translate(0, (975 - 500) * SU, 0);
    // un poco más grande que un adulto de la plantilla: Ramón asoma bien detrás del mostrador
    this.ramon = new THREE.Mesh(g, this.ramonMat); this.ramon.scale.setScalar(1.0); this.ramon.position.set(0.3, 0, -0.6); this.ramon.layers.set(NOINK); R.add(this.ramon);
  }

  private drawCli(f: number) {
    const expr = clienteExpr(f), blink = [0.5, 1, 1, 0.5][(f + 30) % 47] ?? 0;
    const key = `${expr}|${blink}`;
    if (key === this.cliKey) return;
    this.cliKey = key;
    const g2 = this.cliCv.getContext("2d")!;
    g2.setTransform(1, 0, 0, 1, 0, 0); g2.clearRect(0, 0, 1200, 2000); g2.setTransform(2, 0, 0, 2, 0, 0);
    bodyFront(new Pen(g2), CLIENTE, { mode: "stand", expr, blink, look: 0.3, light: -Math.PI * 0.6, seed: 9 });
    this.cliTex.needsUpdate = true;
  }

  private drawRamon(f: number) {
    const expr = ramonExpr(f);
    const blink = [0.5, 1, 1, 0.5][(f + 11) % 52] ?? 0; // parpadeo cada ~1,7 s
    const look = f >= 160 && f < 212 ? -0.6 : f >= 212 && f < 262 ? 0.4 : 0;
    const key = `${expr}|${blink}|${look}`;
    if (key === this.ramonKey) return;
    this.ramonKey = key;
    const g2 = this.ramonCv.getContext("2d")!;
    g2.setTransform(1, 0, 0, 1, 0, 0); g2.clearRect(0, 0, 1200, 2000); g2.setTransform(2, 0, 0, 2, 0, 0);
    bodyFront(new Pen(g2), RAMON, { mode: "stand", expr, blink, look, light: -Math.PI * 0.6, seed: 3 });
    this.ramonTex.needsUpdate = true;
  }

  /** posa el mundo para el cuadro f y devuelve el punto al que mira la cámara */
  update(f: number, cam: THREE.PerspectiveCamera) {
    const c = camAt(f);
    cam.position.set(...c.pos); cam.fov = c.fov; cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll); cam.updateProjectionMatrix();
    cam.layers.enable(NOINK);
    this.drawer.position.z = -0.05 + (drawerOpen(f) ? 0.32 : 0);
    this.bills.visible = shotAt(f).id === 2;
    const on = phoneOn(f);
    this.phoneMat.map = phoneTex(Math.round(on * 4) / 4, phoneScreen(f)); this.phoneMat.needsUpdate = true;
    (this.glow.material as THREE.MeshBasicMaterial).opacity = on * (0.55 + 0.15 * Math.sin(f * 0.3));
    this.fan.rotation.y = f * 0.35;
    const p = persiana(f);
    this.shutter.position.y = 3.85 - p * 2.55; // 0 = arriba (oculta tras el frente), 1 = cerrada
    this.shutter.scale.y = 1;
    this.ramon.rotation.y = Math.atan2(cam.position.x - this.ramon.position.x, cam.position.z - this.ramon.position.z);
    this.drawRamon(f);
    for (const b of this.bulbs) { const on2 = (Math.floor(f / 9) + b.userData.k) % 3 !== 0; (b.material as THREE.MeshBasicMaterial).color.copy(b.userData.c).multiplyScalar(on2 ? 1 : 0.25); }
    this.cli.visible = clienteOn(f);
    if (this.cli.visible) {
      const back = f >= 512, enter = back ? smooth((f - 512) / 25) : 1;
      this.cli.position.set(back ? -0.25 : -0.5, 0, back ? 1.6 - 0.75 * enter : 1.3);
      this.cli.rotation.y = Math.atan2(cam.position.x - this.cli.position.x, cam.position.z - this.cli.position.z);
      this.drawCli(f);
    }
    const pos = this.sparks.geometry.getAttribute("position") as THREE.BufferAttribute, col = this.sparks.geometry.getAttribute("color") as THREE.BufferAttribute;
    this.sparkSeed.forEach((s, i) => {
      const t = (f - s.t0) / 30;
      if (t < 0 || t > 1.6) { pos.setXYZ(i, 0, -50, 0); col.setXYZ(i, 0, 0, 0); return; }
      pos.setXYZ(i, s.o.x + s.v.x * t, s.o.y + s.v.y * t - 1.2 * t * t, s.o.z + s.v.z * t);
      const k = Math.max(0, 1 - t / 1.6); col.setXYZ(i, s.c.r * k, s.c.g * k, s.c.b * k);
    });
    pos.needsUpdate = col.needsUpdate = true;
    return new THREE.Vector3(...c.look);
  }
}
export const lookKind = (f: number) => shotAt(f).look;
export { smooth, V3 };
