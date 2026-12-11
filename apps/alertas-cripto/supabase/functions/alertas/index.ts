// Función "alertas": guarda suscripciones y, llamada por el cron, revisa precios y manda Web Push.
// Secretos: VAPID_PUBLIC, VAPID_PRIVATE, VAPID_SUBJECT (mailto:...), CRON_SECRET.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT")!, Deno.env.get("VAPID_PUBLIC")!, Deno.env.get("VAPID_PRIVATE")!);

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
};
const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

type Coin = { t: string; g?: string; b?: string };
type Alert = { id: string; c: string; p: number; n?: string; on?: boolean; v?: number };
type Row = { endpoint: string; keys: any; coins: Coin[]; alerts: Alert[]; dirs: Record<string, string>; fired: Record<string, number> };

const fmt = (v: number) =>
  "$" + v.toLocaleString("es-AR", { maximumFractionDigits: v >= 1000 ? 0 : v >= 1 ? 2 : 6 });

async function getJ(u: string) {
  const r = await fetch(u, { headers: { accept: "application/json" } });
  if (!r.ok) throw new Error(u + " " + r.status);
  return r.json();
}

async function prices(coins: Coin[]) {
  const P: Record<string, number> = {};
  const bs = [...new Set(coins.filter((c) => c.b).map((c) => c.b!))];
  if (bs.length) {
    for (const h of ["https://data-api.binance.vision", "https://api.binance.com"]) {
      try {
        const d = await getJ(h + "/api/v3/ticker/price?symbols=" + encodeURIComponent(JSON.stringify(bs)));
        for (const x of d) for (const c of coins) if (c.b === x.symbol) P[c.t] = +x.price;
        break;
      } catch { /* un par inexistente rechaza todo: se piden de a uno abajo */ }
    }
    if (!Object.keys(P).length) {
      await Promise.allSettled(bs.map(async (b) => {
        const x = await getJ("https://data-api.binance.vision/api/v3/ticker/price?symbol=" + b);
        for (const c of coins) if (c.b === b) P[c.t] = +x.price;
      }));
    }
  }
  const rest = coins.filter((c) => c.g && P[c.t] == null);
  if (rest.length) {
    try {
      const ids = [...new Set(rest.map((c) => c.g!))].join(",");
      const d = await getJ("https://api.coingecko.com/api/v3/simple/price?vs_currencies=usd&ids=" + encodeURIComponent(ids));
      for (const c of rest) if (d[c.g!]?.usd != null) P[c.t] = d[c.g!].usd;
    } catch { /* sin datos esta vuelta */ }
  }
  return P;
}

async function round() {
  const { data: rows, error } = await db.from("cripto_subs").select("*");
  if (error) throw error;
  if (!rows?.length) return 0;
  const all: Coin[] = [];
  for (const r of rows as Row[]) for (const c of r.coins) if (!all.some((x) => x.t === c.t)) all.push(c);
  const P = await prices(all);
  let sent = 0;
  for (const r of rows as Row[]) {
    let changed = false;
    for (const a of r.alerts) {
      const p = P[a.c], v = a.v ?? 0, k = a.id + ":" + v;
      if (p == null) continue;
      if (!r.dirs[k]) { r.dirs[k] = a.p < p ? "abajo" : "arriba"; changed = true; continue; }
      if (a.on === false || r.fired[a.id] === v) continue;
      const d = r.dirs[k];
      if ((d === "abajo" && p <= a.p) || (d === "arriba" && p >= a.p)) {
        r.fired[a.id] = v; changed = true;
        const body = `${a.c} llegó a ${fmt(a.p)} (${a.n || "alerta"}). Ahora ${fmt(p)}.`;
        try {
          await webpush.sendNotification({ endpoint: r.endpoint, keys: r.keys },
            JSON.stringify({ title: "Alerta " + a.c, body, id: a.id, v }), { TTL: 3600, urgency: "high" });
          sent++;
        } catch (e: any) {
          if (e?.statusCode === 404 || e?.statusCode === 410) { // suscripción vencida
            await db.from("cripto_subs").delete().eq("endpoint", r.endpoint); changed = false; break;
          }
          delete r.fired[a.id]; // reintenta la próxima vuelta
        }
      }
    }
    if (changed) await db.from("cripto_subs").update({ dirs: r.dirs, fired: r.fired }).eq("endpoint", r.endpoint);
  }
  return sent;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const b = await req.json().catch(() => ({}));
  try {
    if (b.action === "vapid") return json({ key: Deno.env.get("VAPID_PUBLIC") });

    if (b.action === "sync") { // la app manda su estado; devuelve qué alertas ya avisó el servidor
      const s = b.sub;
      if (!s?.endpoint || !s?.keys?.p256dh || !s?.keys?.auth) return json({ error: "sub" }, 400);
      const coins = (b.coins || []).slice(0, 100).map((c: Coin) => ({ t: String(c.t), g: c.g || "", b: c.b || "" }));
      const alerts = (b.alerts || []).slice(0, 500).map((a: any) =>
        ({ id: String(a.id), c: String(a.c), p: +a.p, n: String(a.n || "").slice(0, 120), on: a.on !== false, v: +a.v || 0 }));
      const { data: old } = await db.from("cripto_subs").select("dirs,fired").eq("endpoint", s.endpoint).maybeSingle();
      const fired: Record<string, number> = {}, dirs: Record<string, string> = {};
      for (const a of alerts) {
        const k = a.id + ":" + a.v;
        if (old?.fired?.[a.id] === a.v) fired[a.id] = a.v;
        const f = (b.alerts as any[]).find((x) => x.id === a.id);
        if (f?.f) fired[a.id] = a.v; // la app ya avisó con la pantalla abierta
        if (old?.dirs?.[k]) dirs[k] = old.dirs[k]; else if (f?.dir) dirs[k] = f.dir;
      }
      const { error } = await db.from("cripto_subs").upsert({
        endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth },
        coins, alerts, dirs, fired, updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      return json({ fired });
    }

    if (b.action === "unsub") {
      await db.from("cripto_subs").delete().eq("endpoint", String(b.endpoint || ""));
      return json({ ok: true });
    }

    if (b.action === "check") { // cron cada minuto: revisa cada 15 s durante ~45 s
      if (req.headers.get("x-cron") !== Deno.env.get("CRON_SECRET")) return json({ error: "no" }, 401);
      let sent = 0;
      for (let i = 0; i < 4; i++) {
        sent += await round();
        if (i < 3) await new Promise((r) => setTimeout(r, 15000));
      }
      return json({ sent });
    }
    return json({ error: "action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "server" }, 500);
  }
});
