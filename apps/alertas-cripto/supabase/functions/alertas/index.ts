// Función "alertas": guarda suscripciones y, llamada por el cron, revisa precios y manda Web Push.
// Claves VAPID y secreto del cron se generan solos y quedan en la tabla privada cripto_config.
// RSI: 14 períodos en velas diarias de Binance, top 100 de CoinGecko (sin stablecoins). Avisa al entrar <20 o >70.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

let CFG: Record<string, string> | null = null;
async function cfg() {
  if (CFG) return CFG;
  const { data } = await db.from("cripto_config").select("k,v");
  const c: Record<string, string> = Object.fromEntries((data || []).map((x: any) => [x.k, x.v]));
  if (!c.vapid_public) {
    const k = webpush.generateVAPIDKeys();
    await db.from("cripto_config").upsert([{ k: "vapid_public", v: k.publicKey }, { k: "vapid_private", v: k.privateKey }], { ignoreDuplicates: true });
    const { data: d2 } = await db.from("cripto_config").select("k,v");
    Object.assign(c, Object.fromEntries((d2 || []).map((x: any) => [x.k, x.v])));
  }
  webpush.setVapidDetails("mailto:alertas@example.com", c.vapid_public, c.vapid_private);
  return (CFG = c);
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
};
const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

type Coin = { t: string; g?: string; b?: string };
type Alert = { id: string; c: string; p: number; n?: string; on?: boolean; v?: number };
type Row = { endpoint: string; keys: any; coins: Coin[]; alerts: Alert[]; dirs: Record<string, string>; fired: Record<string, number>; rsi: boolean };

async function send(r: { endpoint: string; keys: any }, msg: unknown) {
  try {
    await webpush.sendNotification({ endpoint: r.endpoint, keys: r.keys }, JSON.stringify(msg), { TTL: 3600, urgency: "high" });
    return "ok";
  } catch (e: any) {
    if (e?.statusCode === 404 || e?.statusCode === 410) {
      await db.from("cripto_subs").delete().eq("endpoint", r.endpoint);
      return "gone";
    }
    return "err";
  }
}

const STABLE = new Set(["USDT","USDC","DAI","FDUSD","TUSD","USDE","USDS","PYUSD","USDD","BUSD","USD1","USDX","FRAX","USDTB","BSC-USD","USDF","RLUSD","USDG","EURC","XAUT","PAXG","WBTC","WETH","STETH","WSTETH","WEETH","CBBTC","WBETH","RETH","LBTC","SOLVBTC","BNSOL","JITOSOL","METH","EZETH","RSETH","SUSDE","SUSDS","BUIDL","USYC"]);

function rsi14(closes: number[]) {
  if (closes.length < 16) return null;
  let g = 0, l = 0;
  for (let i = 1; i <= 14; i++) { const d = closes[i] - closes[i - 1]; if (d > 0) g += d; else l -= d; }
  g /= 14; l /= 14;
  for (let i = 15; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    g = (g * 13 + Math.max(d, 0)) / 14; l = (l * 13 + Math.max(-d, 0)) / 14;
  }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}

async function rsiRound() { // cada 5 min
  const { data: last } = await db.from("cripto_rsi").select("updated_at").order("updated_at", { ascending: false }).limit(1);
  if (last?.[0] && Date.now() - new Date(last[0].updated_at).getTime() < 4.5 * 60000) return 0;
  const top = await getJ("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1");
  const list = (top as any[]).map((x) => ({ s: String(x.symbol).toUpperCase(), name: x.name, rank: x.market_cap_rank }))
    .filter((x) => !STABLE.has(x.s));
  const out: any[] = [];
  for (let i = 0; i < list.length; i += 10) {
    await Promise.allSettled(list.slice(i, i + 10).map(async (c) => {
      const k = await getJ(`https://data-api.binance.vision/api/v3/klines?symbol=${c.s}USDT&interval=1d&limit=150`);
      const v = rsi14((k as any[]).map((x) => +x[4]));
      if (v != null) out.push({ ...c, rsi: v, price: +(k as any[]).at(-1)[4] });
    }));
  }
  const { data: prev } = await db.from("cripto_rsi").select("sym,zone");
  const pz = Object.fromEntries((prev || []).map((x: any) => [x.sym, x.zone]));
  const now = new Date().toISOString(), fires: any[] = [];
  const rows = out.map((c) => {
    const zone = c.rsi < 20 ? "baja" : c.rsi > 70 ? "alta" : "media";
    if (zone !== "media" && pz[c.s] !== undefined && pz[c.s] !== zone) fires.push({ ...c, zone });
    return { sym: c.s, name: c.name, rank: c.rank, rsi: Math.round(c.rsi * 10) / 10, price: c.price, zone, updated_at: now };
  });
  if (rows.length) await db.from("cripto_rsi").upsert(rows);
  if (!fires.length) return 0;
  const { data: subs } = await db.from("cripto_subs").select("endpoint,keys").eq("rsi", true);
  let sent = 0;
  for (const f of fires) for (const s of subs || []) {
    const body = f.zone === "baja"
      ? `${f.s} (#${f.rank}) RSI 14 diario bajó a ${f.rsi.toFixed(1)} (menos de 20, sobreventa). Precio ${fmt(f.price)}.`
      : `${f.s} (#${f.rank}) RSI 14 diario subió a ${f.rsi.toFixed(1)} (más de 70, sobrecompra). Precio ${fmt(f.price)}.`;
    if ((await send(s, { title: "RSI " + f.s, body })) === "ok") sent++;
  }
  return sent;
}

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
        const res = await send(r, { title: "Alerta " + a.c, body, id: a.id, v });
        if (res === "ok") sent++;
        else if (res === "gone") { changed = false; break; }
        else delete r.fired[a.id]; // reintenta la próxima vuelta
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
    const c = await cfg();
    if (b.action === "vapid") return json({ key: c.vapid_public });
    if (b.action === "rsi") {
      const { data } = await db.from("cripto_rsi").select("sym,name,rank,rsi,price,zone,updated_at").neq("zone", "media").order("rsi");
      return json({ list: data || [] });
    }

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
        coins, alerts, dirs, fired, rsi: !!b.rsi, updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      return json({ fired });
    }

    if (b.action === "unsub") {
      await db.from("cripto_subs").delete().eq("endpoint", String(b.endpoint || ""));
      return json({ ok: true });
    }

    if (b.action === "check") { // cron cada minuto: revisa cada 15 s durante ~45 s
      if (!c.cron_secret || req.headers.get("x-cron") !== c.cron_secret) return json({ error: "no" }, 401);
      let sent = 0;
      try { sent += await rsiRound(); } catch (e) { console.error("rsi", e); }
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
