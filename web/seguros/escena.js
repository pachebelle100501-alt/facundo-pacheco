// Escenas 3D del sitio: mundo de la portada, barras del simulador y auto de coberturas.
(() => {
  const T = window.THREE;
  if (!T) return;
  const quieto = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const mix = (a, b, k) => a + (b - a) * k, lim = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const back = x => { x = lim(x); const c = 1.5; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
  const suave = x => 1 - Math.pow(1 - lim(x), 3);

  // Junta muchas piezas en una sola malla con color por vértice: pocas llamadas de dibujo en el celular.
  class Kit {
    constructor() { this.p = []; this.n = []; this.c = []; }
    add(geo, color, [x, y, z] = [0, 0, 0], { r = [0, 0, 0], s = 1, flat = false } = {}) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone(), e = Array.isArray(s) ? s : [s, s, s];
      g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(...r)), new T.Vector3(...e)));
      if (flat) g.computeVertexNormals();
      const c = new T.Color(color), n = g.attributes.position.count;
      this.p.push(g.attributes.position.array); this.n.push(g.attributes.normal.array);
      const k = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(k, i * 3); this.c.push(k);
      return this;
    }
    mesh(mat) {
      const une = l => { const o = new Float32Array(l.reduce((a, b) => a + b.length, 0)); let i = 0; for (const a of l) { o.set(a, i); i += a.length; } return new T.BufferAttribute(o, 3); };
      const g = new T.BufferGeometry(); g.setAttribute('position', une(this.p)); g.setAttribute('normal', une(this.n)); g.setAttribute('color', une(this.c));
      const m = new T.Mesh(g, mat || new T.MeshLambertMaterial({ vertexColors: true })); m.castShadow = m.receiveShadow = true; return m;
    }
  }
  const caja = (a, b, c) => new T.BoxGeometry(a, b, c), bola = (r, d = 14) => new T.SphereGeometry(r, d, d), cil = (a, b, h, d = 20) => new T.CylinderGeometry(a, b, h, d), copa = r => new T.IcosahedronGeometry(r, 1), caps = (r, h) => new T.CapsuleGeometry(r, h, 5, 12);
  const perfil = (pts, ancho, bisel = .05) => {
    const s = new T.Shape(); pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y)); s.closePath();
    const g = new T.ExtrudeGeometry(s, { depth: ancho - bisel * 2, bevelEnabled: bisel > 0, bevelSize: bisel, bevelThickness: bisel, bevelSegments: 3, curveSegments: 4 });
    g.translate(0, 0, -(ancho - bisel * 2) / 2); return g;
  };

  // Lienzo: tamaño, luz, pausa fuera de pantalla y ajuste de calidad si el equipo no llega.
  function lienzo(cv, { fov, sombra = 1024, area = 6 }, armar) {
    const r = new T.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
    let pr = Math.min(devicePixelRatio || 1, 1.75);
    const esc = new T.Scene(), cam = new T.PerspectiveCamera(fov, 1, .1, 80);
    esc.add(new T.HemisphereLight('#eafff6', '#4f7f72', 1.9));
    const sol = new T.DirectionalLight('#fff3dc', 3.1); sol.position.set(-5, 9, 6); sol.castShadow = true;
    sol.shadow.mapSize.set(sombra, sombra); Object.assign(sol.shadow.camera, { left: -area, right: area, top: area, bottom: -area, near: 1, far: 26 }); sol.shadow.bias = -.0008; sol.shadow.normalBias = .03; esc.add(sol);
    const api = armar({ esc, cam, r }) || {};
    let visto = false, id = 0, ant = 0, t = 0, lentos = 0, n = 0;
    const pinta = () => r.render(esc, cam);
    const talla = () => { const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return; r.setPixelRatio(pr); r.setSize(w, h, false); cam.aspect = w / h; api.talla?.(cam, w, h); cam.updateProjectionMatrix(); if (!id) { api.cuadro?.(t, 0); pinta(); } };
    const paso = q => {
      id = requestAnimationFrame(paso); const ms = Math.min(100, q - (ant || q)); ant = q; t += Math.min(ms, 50) / 1000;
      if (ms > 0) { n++; if (ms > 26) lentos++; if (n === 60) { if (lentos > 25 && pr > .9) { pr = Math.max(.9, pr * .75); talla(); } n = lentos = 0; } }
      api.cuadro?.(t, ms / 1000); pinta();
    };
    const corre = () => { const va = visto && !document.hidden && !quieto; if (va && !id) { ant = 0; id = requestAnimationFrame(paso); } if (!va && id) { cancelAnimationFrame(id); id = 0; } };
    if (quieto) t = 60;
    new IntersectionObserver(e => { visto = e[0].isIntersecting; corre(); }, { rootMargin: '80px' }).observe(cv);
    document.addEventListener('visibilitychange', corre);
    new ResizeObserver(talla).observe(cv); talla();
    api.refresca = () => { if (!id) { api.cuadro?.(t, 9); pinta(); } }; api.info = () => ({ dibujos: r.info.render.calls, triangulos: r.info.render.triangles });
    api.hasta = x => { t = x; api.cuadro?.(t, 0); pinta(); };
    return api;
  }

  // Auto en piezas separadas para poder pintarlas según la cobertura.
  function auto(color) {
    const g = new T.Group(), mat = c => new T.MeshStandardMaterial({ color: c, roughness: .42, metalness: .05 }), P = {};
    const pon = (k, geo, c, x = 0, y = 0, z = 0, rx = 0) => { const m = new T.Mesh(geo, P[k]?.[0].material || mat(c)); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = m.receiveShadow = true; g.add(m); (P[k] = P[k] || []).push(m); return m; };
    pon('chapa', perfil([[-.98, .2], [-1.0, .42], [-.88, .53], [-.5, .56], [.48, .55], [.92, .47], [1.0, .38], [1.0, .2]], .92, .06), color);
    pon('vidrio', perfil([[-.74, .54], [-.52, .85], [.16, .86], [.5, .54]], .78, .04), '#12352f');
    pon('techo', perfil([[-.54, .86], [-.5, .91], [.14, .92], [.2, .86]], .76, .04), color); P.techo[0].material = P.chapa[0].material;
    for (const z of [-.415, .415]) { const p = new T.Mesh(perfil([[-.2, .56], [-.18, .86], [-.12, .86], [-.12, .56]], .02, 0), P.chapa[0].material); p.position.z = z; g.add(p); }
    for (const x of [-.6, .6]) for (const z of [-.43, .43]) { pon('rueda', cil(.21, .21, .16, 24), '#16211f', x, .21, z, Math.PI / 2); pon('llanta', cil(.12, .12, .18, 16), '#dfe9e5', x, .21, z, Math.PI / 2); }
    pon('golpe', caja(.1, .13, .84), '#e8efec', 1.05, .28, 0); pon('golpe', caja(.1, .13, .84), '#e8efec', -1.05, .28, 0);
    for (const z of [-.475, .475]) pon('golpe', caja(.52, .24, .02), '#e8efec', .02, .4, z);
    for (const z of [-.3, .3]) { pon('luz', caja(.04, .08, .18), '#fff2b8', 1.045, .42, z); P.luz[0].material.emissive?.set('#8a6a10'); pon('stop', caja(.04, .08, .18), '#d8402c', -1.045, .43, z); }
    return { g, P };
  }

  function persona(k, x, z, ropa, piel, pelo, h = 1, sentada = false, giro = 0) {
    const y = sentada ? .16 : 0, c = Math.cos(giro), s = Math.sin(giro);
    if (sentada) { for (const d of [-.05, .05]) { k.add(caps(.04, .16), '#2c4a57', [x + s * .1 + c * d, y + .1, z + c * .1 - s * d], { r: [Math.PI / 2, giro, 0], s: h }); k.add(caps(.036, .12), '#2c4a57', [x + s * .2 + c * d, y, z + c * .2 - s * d], { s: h }); } }
    else for (const d of [-.05, .05]) k.add(caps(.042, .2), '#2c4a57', [x + c * d * h, .14 * h, z - s * d * h], { s: h });
    const b = sentada ? y + .24 : .4 * h; k.add(caps(.105, .17), ropa, [x, b, z], { s: h });
    const cab = b + .265 * h; k.add(bola(.092), piel, [x, cab, z], { s: h }); k.add(new T.SphereGeometry(.1, 14, 10, 0, 7, 0, 1.75), pelo, [x - s * .012, cab + .012 * h, z - c * .012], { s: h, r: [-.35 * c, 0, .35 * s] });
  }

  const V = { pasto: '#5fb583', pasto2: '#4aa072', copa: '#2f8f63', copa2: '#53b07d', tronco: '#7b553d', base: '#0d4a3e' };

  function portada(cv) {
    let yaw = .5, obj = null, vel = .16, arrastre = null, mirar = 0, dist = 20;
    const api = lienzo(cv, { fov: 26 }, ({ esc }) => {
      const mundo = new T.Group(); esc.add(mundo);
      const piso = new Kit();
      piso.add(cil(4.05, 4.05, .16, 72), V.pasto, [0, -.08, 0]).add(cil(4.05, 3.55, .5, 72), '#a87650', [0, -.41, 0]).add(cil(3.75, 3.95, .26, 72), V.base, [0, -.79, 0]).add(cil(4.2, 4.2, .07, 72), '#f2c14b', [0, -.17, 0]);
      piso.add(new T.RingGeometry(2.72, 3.42, 80), '#3b4b4b', [0, .012, 0], { r: [-Math.PI / 2, 0, 0] }).add(new T.RingGeometry(2.66, 2.72, 80), '#e9f3ee', [0, .014, 0], { r: [-Math.PI / 2, 0, 0] }).add(new T.RingGeometry(3.42, 3.48, 80), '#e9f3ee', [0, .014, 0], { r: [-Math.PI / 2, 0, 0] });
      for (let i = 0; i < 28; i++) { const a = i / 28 * 6.2832; piso.add(caja(.32, .01, .045), '#fff', [Math.sin(a) * 3.07, .02, Math.cos(a) * 3.07], { r: [0, a, 0] }); }
      piso.add(cil(.62, .72, .03, 32), '#d9c8a6', [0, .01, 0]); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; piso.add(caja(.3, .02, 1.5), '#d9c8a6', [Math.sin(a) * 1.0, .008, Math.cos(a) * 1.0], { r: [0, a, 0] }); }
      mundo.add(piso.mesh());

      // casa (frente a +z)
      const casa = new Kit();
      casa.add(caja(1.3, .85, 1.0), '#fdfaf3', [0, .43, 0]).add(perfil([[-.85, 0], [0, .62], [.85, 0]], 1.25, .03), '#d9573a', [0, .86, 0]).add(caja(.18, .5, .18), '#b8432a', [.42, 1.3, -.2]).add(caja(.26, .5, .04), '#1c6b58', [0, .26, .51]).add(bola(.02, 6), '#f2c14b', [.08, .26, .54]);
      for (const x of [-.4, .4]) casa.add(caja(.32, .32, .03), '#fff', [x, .5, .5]).add(caja(.34, .06, .1), '#c98d5b', [x, .31, .54]);
      casa.add(caja(1.5, .05, 1.2), '#e4dcc9', [0, .02, 0]);
      for (let i = -4; i <= 4; i++) if (Math.abs(i) > 1) casa.add(caja(.05, .24, .04), '#fff', [i * .2, .12, .85]);
      for (const s of [-1, 1]) casa.add(caja(.5, .04, .03), '#fff', [s * .6, .17, .85]);
      const gc = new T.Group(); gc.add(casa.mesh()); const luz = new T.MeshBasicMaterial({ color: '#ffe08a' });
      for (const x of [-.4, .4]) { const v = new T.Mesh(caja(.24, .24, .02), luz); v.position.set(x, .5, .52); gc.add(v); }

      // retiro: banco, pareja y árbol con monedas
      const ret = new Kit();
      ret.add(caja(.95, .04, .26), '#b97a4c', [0, .24, 0]).add(caja(.95, .09, .03), '#b97a4c', [0, .42, -.14]).add(caja(.95, .06, .03), '#b97a4c', [0, .54, -.14]); for (const x of [-.4, .4]) ret.add(caja(.05, .56, .05), '#35514b', [x, .28, -.14]).add(caja(.05, .24, .05), '#35514b', [x, .12, .1]);
      persona(ret, -.19, -.01, '#f4f7f5', '#e6b391', '#eef1f0', 1, true); persona(ret, .17, -.01, '#f2a03d', '#cf976f', '#d5dbd9', .97, true);
      ret.add(cil(.09, .15, 1.2, 10), V.tronco, [-.72, .6, -.42]);
      for (const [x, y, z, r, c] of [[-.72, 1.55, -.42, .6, V.copa], [-1.08, 1.3, -.3, .38, V.copa2], [-.34, 1.36, -.5, .42, V.copa2], [-.66, 1.95, -.5, .38, V.copa2]]) ret.add(copa(r), c, [x, y, z], { flat: true });
      const gr = new T.Group(); gr.add(ret.mesh());
      const oro = new T.MeshStandardMaterial({ color: '#ffc83d', roughness: .3, metalness: .25, emissive: '#7a4a00', emissiveIntensity: .5 }), monedas = [];
      for (const [x, y, z] of [[-.98, 1.1, .08], [-.62, 1.28, .18], [-.28, 1.12, -.08], [-.86, 1.66, .13], [-.42, 1.68, .02]]) { const p = new T.Group(), m = new T.Mesh(cil(.095, .095, .03, 20), oro); m.rotation.x = Math.PI / 2; p.position.set(x, y, z); p.add(m); gr.add(p); monedas.push(p); }

      // familia
      const fam = new Kit(); persona(fam, -.3, 0, '#e8623f', '#cf976f', '#33231c'); persona(fam, .3, 0, '#3f8fc0', '#e6b391', '#6b4327', .96); persona(fam, 0, .16, '#f2c14b', '#e6b391', '#4a2f1f', .66);
      fam.add(caps(.03, .2), '#cf976f', [-.17, .4, .06], { r: [0, 0, .9] }).add(caps(.03, .2), '#e6b391', [.17, .39, .06], { r: [0, 0, -.9] }).add(bola(.09, 10), '#fff', [.55, .09, .35]);
      const gf = new T.Group(); gf.add(fam.mesh());

      // verde y faroles
      const ver = new Kit(), arbol = (x, z, s) => { ver.add(cil(.05, .08, .5, 8), V.tronco, [x, .25 * s, z], { s }); ver.add(copa(.36), V.copa, [x, .75 * s, z], { s, flat: true }); ver.add(copa(.25), V.copa2, [x + .1 * s, 1.08 * s, z], { s, flat: true }); };
      for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + .25; arbol(Math.sin(a) * 3.76, Math.cos(a) * 3.76, .62 + (i % 3) * .12); }
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .785; arbol(Math.sin(a) * 2.2, Math.cos(a) * 2.2, .52 + (i % 2) * .14); ver.add(copa(.18), V.copa2, [Math.sin(a + .22) * 2.3, .1, Math.cos(a + .22) * 2.3], { flat: true }); }
      const gv = new T.Group(); gv.add(ver.mesh());

      const pos = (g, a, d) => { g.position.set(Math.sin(a) * d, 0, Math.cos(a) * d); g.rotation.y = a; mundo.add(g); };
      pos(gr, 0, 1.55); pos(gc, Math.PI, 1.5); pos(gf, Math.PI / 2, 1.75); mundo.add(gv);
      const coche = auto('#e8492f'); coche.g.scale.setScalar(.62); mundo.add(coche.g);
      const nub = new Kit(); for (const [x, y, z, r] of [[0, 0, 0, .3], [.32, -.04, .02, .23], [-.32, -.05, 0, .22], [.1, .12, -.06, .23]]) nub.add(bola(r, 12), '#fff', [x, y, z]);
      const nubes = [[-1.7, 2.65, .3, .8], [1.5, 2.85, -.7, .95]].map(([x, y, z, s]) => { const m = nub.mesh(); m.castShadow = false; m.position.set(x, y, z); m.scale.setScalar(s); mundo.add(m); return m; });

      // cúpula de vidrio: borde luminoso (fresnel) y reflejo, sin transmisión, que es cara en celulares
      const vid = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { a: { value: 1 }, b: { value: 0 } },
        vertexShader: 'varying vec3 n,v;varying float y;void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-p.xyz);y=position.y;gl_Position=projectionMatrix*p;}',
        fragmentShader: 'varying vec3 n,v;varying float y;uniform float a,b;void main(){float d=max(dot(n,v),0.);float f=pow(1.-d,2.6);vec3 h=normalize(normalize(vec3(-.55,.62,.6))+v);float s=pow(max(dot(n,h),0.),90.);float s2=pow(max(dot(n,normalize(vec3(.75,.35,.55))),0.),26.)*.16;float o=smoothstep(.18,0.,abs(y-b*4.4))*step(.01,b)*(1.-b);gl_FragColor=vec4(mix(vec3(.72,.96,.88),vec3(1.),f+s),(f*.72+.035+s*.85+s2+o*.7)*a);}' });
      const cup = new T.Mesh(new T.SphereGeometry(4.12, 64, 32, 0, 7, 0, Math.PI / 2), vid); cup.renderOrder = 5; mundo.add(cup);

      const sale = [[gc, .35], [gr, .55], [gf, .75], [gv, .2], [coche.g, .95]];
      return {
        talla(cam) { dist = Math.max(4.75 / (Math.tan(.2269) * cam.aspect), 3.7 / Math.tan(.2269)); cam.position.set(0, dist * .3, dist * .954); cam.lookAt(0, 1.05, 0); },
        cuadro(t, dt) {
          const b = t * .22; coche.g.position.set(Math.sin(b) * 3.24, .02, Math.cos(b) * 3.24); coche.g.rotation.y = b; if (dt) for (const w of coche.P.llanta) w.rotation.y -= dt * 3;
          if (obj !== null) { const m = obj === 'auto' ? -b : obj; let d = (m - yaw) % 6.2832; if (d > 3.1416) d -= 6.2832; if (d < -3.1416) d += 6.2832; yaw += d * Math.min(1, dt * 3.2); }
          else if (!arrastre) yaw += vel * dt;
          mirar = mix(mirar, lim(scrollY / 700), Math.min(1, dt * 5)); mundo.rotation.y = yaw; mundo.rotation.x = mirar * .1; mundo.position.y = mix(-2.5, 0, suave(t / .9)) + (quieto ? 0 : Math.sin(t * .9) * .05);
          for (const [g, i] of sale) g.scale.setScalar(Math.max(.001, back((t - i) / .75)) * (g === coche.g ? .62 : 1));
          const c = suave((t - 1.5) / 1.3); cup.position.y = (1 - c) * 4.5; vid.uniforms.a.value = c; vid.uniforms.b.value = lim((t - 2.7) / 1.1);
          monedas.forEach((m, i) => { m.rotation.y = t * 1.3 + i; }); nubes.forEach((n, i) => { n.position.x += Math.sin(t * .3 + i * 2) * .0012; });
        },
        foco(k) { obj = k === null ? null : { retiro: 0, vida: -Math.PI / 2, hogar: Math.PI, auto: 'auto' }[k]; api.refresca(); }
      };
    });
    cv.addEventListener('pointerdown', e => { arrastre = { x: e.clientX, y: yaw }; });
    addEventListener('pointermove', e => { if (arrastre) { if (Math.abs(e.clientX - arrastre.x) > 4) obj = null; if (obj === null) { yaw = arrastre.y + (e.clientX - arrastre.x) * .008; if (quieto) api.refresca(); } } });
    for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => { arrastre = null; });
    return api;
  }

  // Simulador: una columna por año. Abajo lo aportado, arriba el rendimiento estimado.
  function barras(cv) {
    const N = 40, est = [...Array(N)].map(() => ({ x: 0, w: .01, a: 0, r: 0 })); let meta = est.map(o => ({ ...o })), px = 0, mx = 0;
    const api = lienzo(cv, { fov: 24, area: 6.5 }, ({ esc }) => {
      const g = new T.Group(); esc.add(g);
      const hace = c => { const m = new T.InstancedMesh(caja(1, 1, 1), new T.MeshLambertMaterial({ color: c }), N); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; g.add(m); return m; };
      const A = hace('#0f6b57'), R = hace('#ff7a4d'), suelo = new T.Mesh(new T.PlaneGeometry(40, 20), new T.ShadowMaterial({ opacity: .16 })); suelo.rotation.x = -Math.PI / 2; suelo.receiveShadow = true; g.add(suelo);
      const mon = new T.Group(), m1 = new T.Mesh(cil(.36, .36, .1, 36), new T.MeshStandardMaterial({ color: '#ffc83d', roughness: .3, metalness: .2, emissive: '#7a4a00', emissiveIntensity: .45 })); m1.rotation.x = Math.PI / 2; m1.castShadow = true;
      const m2 = new T.Mesh(new T.TorusGeometry(.27, .025, 8, 36), new T.MeshStandardMaterial({ color: '#fff0b8', emissive: '#7a5a00', emissiveIntensity: .4 })), m3 = m2.clone(); m2.position.z = .05; m3.position.z = -.05; mon.add(m1, m2, m3); g.add(mon);
      const M = new T.Matrix4(); let my = 0, mxx = 0;
      return {
        talla(cam) { const d = Math.max(4.35 / (Math.tan(.2094) * cam.aspect), 3.0 / Math.tan(.2094)); cam.position.set(d * .2, d * .3, d * .93); cam.lookAt(0, 1.95, 0); },
        cuadro(t, dt) {
          const k = quieto ? 1 : 1 - Math.exp(-dt * 9); let u = null;
          est.forEach((o, i) => { const q = meta[i], kk = quieto ? 1 : k * mix(1, .55, i / N); for (const p in o) o[p] = mix(o[p], q[p], kk);
            const w = Math.max(.001, o.w), a = Math.max(.001, o.a), r = Math.max(.001, o.r), z = Math.min(1.1, .5 + w);
            A.setMatrixAt(i, M.makeScale(w, a, z).setPosition(o.x, a / 2, 0)); R.setMatrixAt(i, M.makeScale(w, r, z).setPosition(o.x, a + r / 2, 0)); if (q.w > .02) u = o; });
          A.instanceMatrix.needsUpdate = R.instanceMatrix.needsUpdate = true;
          if (u) { mxx = mix(mxx, u.x, k); my = mix(my, u.a + u.r + .55, k); mon.position.set(mxx, my + (quieto ? 0 : Math.sin(t * 2) * .05), 0); } mon.rotation.y = quieto ? .4 : t * 1.4;
          px = mix(px, mx, k); g.rotation.y = -.1 + px * .22;
        },
        datos(ap, re, tope) { const y = ap.length, max = ap[y - 1] + re[y - 1], H = 2.35 + 1.15 * Math.sqrt(lim(max / tope)), paso = 7.2 / y; meta = est.map((_, i) => i < y ? { x: -3.6 + paso * (i + .5), w: paso * .78, a: ap[i] / max * H, r: re[i] / max * H } : { x: 3.7, w: 0, a: 0, r: 0 }); api?.refresca?.(); }
      };
    });
    cv.addEventListener('pointermove', e => { const b = cv.getBoundingClientRect(); mx = (e.clientX - b.left) / b.width * 2 - 1; }); cv.addEventListener('pointerleave', () => { mx = 0; });
    return api;
  }

  // Coberturas: se pinta lo que cubre cada plan.
  function coberturas(cv) {
    let nivel = 3, gx = .55, dr = null; const si = new T.Color('#12a57c'), no = new T.Color('#c4d0cb');
    const api = lienzo(cv, { fov: 24, area: 5 }, ({ esc }) => {
      const g = new T.Group(); esc.add(g); const mio = auto('#c4d0cb'), otro = auto('#c4d0cb'); mio.g.scale.setScalar(1.55); mio.g.position.set(-.55, 0, .55); otro.g.scale.setScalar(1.05); otro.g.position.set(1.75, 0, -1.55); otro.g.rotation.y = 1.9; g.add(mio.g, otro.g);
      const k = new Kit(); k.add(cil(3.1, 3.1, .1, 72), '#ffffff', [0, -.05, 0]).add(cil(3.16, 3.0, .16, 72), '#0f6b57', [0, -.17, 0]); g.add(k.mesh());
      const grupos = [[otro.P.chapa[0].material, 1], [mio.P.chapa[0].material, 2], [mio.P.rueda[0].material, 3, '#7d8d87'], [mio.P.llanta[0].material, 3], [mio.P.stop[0].material, 3], [mio.P.luz[0].material, 3], [mio.P.golpe[0].material, 4, '#e3eae7']];
      const claro = new T.Color('#4fd6ab');
      return {
        talla(cam) { const d = Math.max(3.35 / (Math.tan(.2094) * cam.aspect), 2.15 / Math.tan(.2094)); cam.position.set(0, d * .42, d * .9); cam.lookAt(0, .45, 0); },
        cuadro(t, dt) { const q = quieto ? 1 : 1 - Math.exp(-dt * 7); for (const [m, n, c] of grupos) { m.color.lerp(nivel >= n ? (n >= 3 ? claro : si) : c ? new T.Color(c) : no, dt ? q : 1); } if (!dr && !quieto) gx += dt * .18; g.rotation.y = gx - Math.PI * .2; },
        plan(n) { nivel = n; api?.refresca?.(); }
      };
    });
    cv.addEventListener('pointerdown', e => { dr = { x: e.clientX, g: gx }; }); addEventListener('pointermove', e => { if (dr) { gx = dr.g + (e.clientX - dr.x) * .01; if (quieto) api.refresca(); } }); for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => { dr = null; });
    return api;
  }

  window.Escena = { portada, barras, coberturas };
})();
