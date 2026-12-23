  if (P === "/crm/sw.js" && M === "GET") return new Response(PSH_SW, { headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-store", "Service-Worker-Allowed": "/crm/" } });
  if (P === "/api/lead-ext" && M === "POST") {
    const D = await db(env);
    const tk = await D.prepare("SELECT v FROM ajustes WHERE k='lead_token'").first();
    if (!tk || !tk.v || (req.headers.get("X-Lead-Token") || "") !== tk.v) return J({ error: "No autorizado" }, 401);
    const t = await req.text();
    if (t.length > 5e3) return J({ error: "Muy grande" }, 400);
    let b = {};
    try { b = JSON.parse(t) || {}; } catch (e) {}
    const tel = String(b.telefono || "").replace(/\D/g, "");
    if (tel.length < 8) return J({ error: "Falta el tel\xE9fono" }, 400);
    b.telefono = tel;
    b.nombre = clip(b.nombre, 60).trim() || "Sin nombre";
    if (b.cuota) b.plan = "Cuota " + String(b.cuota).replace(/\D/g, "");
    b.texto = clip(b.email, 100);
    b.anuncio = b.anuncio || "meta-formulario";
    const v = await turno(D);
    b.__v = v;
    await nuevoLead(D, b, "formulario Meta");
    return J({ ok: true, vendedor: v.nombre });
  }
