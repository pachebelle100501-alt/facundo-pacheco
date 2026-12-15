#!/usr/bin/env node
// Gestión de comercios de Alitienda. Necesita ALITIENDA_ADMIN_KEY (la clave ADMIN_KEY del worker alitienda-app).
// Opcional: ALITIENDA_API (por defecto https://alitienda-app.pachebelle100501.workers.dev)
//
//   node alta-comercio.mjs alta <direccion> "<Nombre>" [--rubro almacen] [--whatsapp 341...] [--email x@y] [--plan negocio] [--dias 14]
//   node alta-comercio.mjs lista
//   node alta-comercio.mjs info <direccion>
//   node alta-comercio.mjs activar <direccion> [--plan negocio] [--suscripcion <id MP>]
//   node alta-comercio.mjs pausar <direccion>          (impago: datos guardados, acceso cerrado)
//   node alta-comercio.mjs extender <direccion> <AAAA-MM-DD>
//   node alta-comercio.mjs marca <direccion> [--color #E4572E] [--logo logo.png | --sin-logo] [--sin-color]
//   node alta-comercio.mjs arca <direccion>                                   (estado del certificado)
//   node alta-comercio.mjs arca <direccion> --cuit 20123456789 [--razon "..."]  (genera pedido.csr para subir a ARCA)
//   node alta-comercio.mjs arca <direccion> --cert archivo.crt                 (instala el certificado que da ARCA)
//   node alta-comercio.mjs arca <direccion> --ambiente produccion|homologacion
//   node alta-comercio.mjs plantilla <direccion> <rubro>   (carga productos típicos; solo si no tiene ninguno)
//   rubros: verduleria almacen kiosco carniceria panaderia rotiseria mascotas ferreteria libreria dietetica
//   (con "alta ... --rubro almacen" la plantilla se carga sola)
//   node alta-comercio.mjs clave <direccion>           (genera una contraseña nueva)
//   node alta-comercio.mjs funciones <direccion> [--apagar clientes,ia] [--prender-todo]
//   node alta-comercio.mjs borrar <direccion> --confirmar <direccion>   (BORRA TODOS SUS DATOS)
const API = process.env.ALITIENDA_API || "https://alitienda-app.pachebelle100501.workers.dev";
const KEY = process.env.ALITIENDA_ADMIN_KEY;
const [cmd, slug, ...resto] = process.argv.slice(2);
const opt = (n) => { const i = resto.indexOf("--" + n); return i >= 0 ? resto[i + 1] : undefined; };
const llamar = async (ruta, body) => {
  const r = await fetch(`${API}/__admin/${ruta}`, { method: body ? "POST" : "GET", headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (!r.ok) { console.error("Error:", j.error); process.exit(1); }
  return j;
};
if (!KEY) { console.error("Falta ALITIENDA_ADMIN_KEY"); process.exit(1); }
const acciones = {
  alta: async () => {
    const r = await llamar("alta", { slug, nombre: resto[0], rubro: opt("rubro"), whatsapp: opt("whatsapp"), email: opt("email"), plan: opt("plan") || "pro", dias_prueba: opt("dias") ?? 14 });
    console.log(`Listo: ${r.direccion}\nContraseña inicial: ${r.clave}\nEstado: ${r.estado}${r.prueba_hasta ? " hasta " + r.prueba_hasta : ""}`);
    console.log(`\nMensaje para el comercio:\n¡Hola! Ya tenés Alitienda funcionando 🎉\nEntrá desde el celu o la compu: ${r.direccion}\nContraseña: ${r.clave}\nGuardala en el inicio del celu para abrirla como una app. Cualquier duda, escribinos por acá.`);
  },
  lista: async () => console.table((await llamar("comercios")).map((c) => ({ dir: c.slug, nombre: c.nombre, plan: c.plan, estado: c.estado, hasta: c.prueba_hasta || "", alta: c.creado?.slice(0, 10) }))),
  info: async () => console.log(await llamar(`info?slug=${slug}`)),
  activar: async () => console.log(await llamar("estado", { slug, estado: "activo", plan: opt("plan"), suscripcion_id: opt("suscripcion") })),
  pausar: async () => console.log(await llamar("estado", { slug, estado: "suspendido" })),
  extender: async () => console.log(await llamar("estado", { slug, estado: "prueba", prueba_hasta: resto[0] })),
  marca: async () => {
    const tipos = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
    const body = { slug };
    if (opt("color")) body.color = opt("color");
    if (resto.includes("--sin-color")) body.color = "";
    if (opt("logo")) {
      const f = opt("logo"), t = tipos[f.split(".").pop().toLowerCase()];
      if (!t) { console.error("El logo tiene que ser .png, .jpg o .webp"); process.exit(1); }
      const { readFileSync } = await import("node:fs");
      body.logo = `data:${t};base64,` + readFileSync(f).toString("base64");
    }
    if (resto.includes("--sin-logo")) body.logo = "";
    console.log(Object.keys(body).length > 1 ? await llamar("marca", body) : await llamar(`marca?slug=${slug}`));
  },
  arca: async () => {
    const fs = await import("node:fs");
    if (opt("cuit")) {
      const r = await llamar("arca", { slug, cuit: opt("cuit"), razon: opt("razon"), ambiente: opt("ambiente") });
      const f = `${slug}-arca.csr`; fs.writeFileSync(f, r.csr);
      return console.log(`Pedido guardado en ${f} (alias ${r.alias}, ${r.ambiente}).\nSubilo en ARCA → Administración de Certificados Digitales, bajá el .crt y corré:\n  node alta-comercio.mjs arca ${slug} --cert archivo.crt`);
    }
    if (opt("cert")) return console.log(await llamar("arca", { slug, certificado: fs.readFileSync(opt("cert"), "utf8") }));
    if (opt("ambiente")) return console.log(await llamar("arca", { slug, ambiente: opt("ambiente") }));
    console.log(await llamar(`arca?slug=${slug}`));
  },
  plantilla: async () => console.log(await llamar("plantilla", { slug, rubro: resto[0] })),
  clave: async () => console.log("Contraseña nueva:", (await llamar("clave", { slug })).clave),
  funciones: async () => {
    const ap = opt("apagar");
    const r = ap !== undefined || resto.includes("--prender-todo")
      ? await llamar("funciones", { slug, apagadas: ap ? ap.split(",").map((x) => x.trim()).filter(Boolean) : [] })
      : await llamar(`funciones?slug=${slug}`);
    console.log(`Plan ${r.plan_nombre}`);
    for (const f of r.lista) console.log(`${f.activa ? "✔" : f.en_plan ? "✘" : "🔒"} ${f.k.padEnd(13)} ${f.n}${f.en_plan ? "" : " (requiere " + f.requiere + ")"}`);
  },
  borrar: async () => console.log(await llamar("borrar", { slug, confirmar: opt("confirmar") })),
};
if (!acciones[cmd] || (cmd !== "lista" && !slug)) { console.error("Comandos: " + Object.keys(acciones).join(", ") + "  (ver encabezado del archivo)"); process.exit(1); }
await acciones[cmd]();
