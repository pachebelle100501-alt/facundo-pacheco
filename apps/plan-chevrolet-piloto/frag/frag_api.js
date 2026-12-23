    if (P === "/crm/api/vapid") return J({ pub: (await pshCfg(D)).pub });
    if (P === "/crm/api/push" && M === "POST") {
      const b = await req.json().catch(() => ({}));
      const s = b.sub || {}, k = s.keys || {};
      if (typeof s.endpoint !== "string" || !s.endpoint.startsWith("https://") || !k.p256dh || !k.auth) return J({ error: "Suscripci\xF3n inv\xE1lida" }, 400);
      const nom = clip(b.vendedor, 40);
      if (!(await vendedores(D)).some((v) => v.nombre === nom)) return J({ error: "Vendedor desconocido" }, 400);
      await pshDb(D);
      await D.prepare("INSERT INTO push_subs(endpoint,vendedor,keys,fecha) VALUES(?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET vendedor=excluded.vendedor,keys=excluded.keys,fecha=excluded.fecha").bind(s.endpoint, nom, JSON.stringify(k), (/* @__PURE__ */ new Date()).toISOString()).run();
      const ok = await pshAvisar(D, nom, { title: "Avisos activados", body: "Te va a llegar un aviso con cada contacto nuevo.", url: "/crm", tag: "alta" });
      return J({ ok: true, prueba: ok });
    }
