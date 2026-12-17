var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// guardian.mjs
var FEED = "https://alertas-cripto.vercel.app/api/bitget-tickers";
var MIN = 6e4;
var MAX = 12;
var empty = /* @__PURE__ */ __name(() => ({ positions: [], samples: {}, fired: {}, seen: {}, updatedAt: 0 }), "empty");
var positive = /* @__PURE__ */ __name((n) => typeof n === "number" && Number.isFinite(n) && n > 0, "positive");
var pct = /* @__PURE__ */ __name((a, b) => (a / b - 1) * 100, "pct");
var label = /* @__PURE__ */ __name((x) => x.toLocaleString("es-AR", { maximumSignificantDigits: 8 }), "label");
function validPosition(p) {
  return p && typeof p === "object" && typeof p.id === "string" && /^[a-z0-9-]{12,48}$/.test(p.id) && typeof p.symbol === "string" && /^[A-Z0-9]{1,20}USDT$/.test(p.symbol) && ["long", "short", "watch"].includes(p.side) && (p.side === "watch" ? p.entry === null : positive(p.entry)) && [p.size, p.stop, p.liquidation].every((n) => n === null || positive(n)) && (p.side !== "watch" || [p.size, p.stop, p.liquidation].every((n) => n === null)) && positive(p.move) && p.move <= 50 && positive(p.oi) && p.oi <= 100 && (p.side !== "long" || p.liquidation === null || p.liquidation < p.entry) && (p.side !== "short" || p.liquidation === null || p.liquidation > p.entry);
}
__name(validPosition, "validPosition");
function subscription(s) {
  try {
    const u = new URL(s.endpoint);
    if (u.protocol !== "https:" || u.username || u.password || u.port || u.hash || s.endpoint.length > 2048 || !(u.hostname === "fcm.googleapis.com" || u.hostname === "updates.push.services.mozilla.com" || u.hostname === "web.push.apple.com" || u.hostname.endsWith(".push.apple.com") || u.hostname.endsWith(".notify.windows.com"))) return null;
    if (!/^[A-Za-z0-9_-]{80,100}$/.test(s.keys?.p256dh) || !/^[A-Za-z0-9_-]{20,30}$/.test(s.keys?.auth)) return null;
    return { endpoint: u.href, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } };
  } catch {
    return null;
  }
}
__name(subscription, "subscription");
async function authorized(req, env) {
  const token = req.headers.get("authorization") ?? "";
  if (typeof env.GUARDIAN_TOKEN !== "string" || env.GUARDIAN_TOKEN.length < 32 || token.length !== env.GUARDIAN_TOKEN.length + 7 || !token.startsWith("Bearer ")) return false;
  const encode = /* @__PURE__ */ __name((x) => new TextEncoder().encode(x), "encode");
  const [a, b] = await Promise.all([token.slice(7), env.GUARDIAN_TOKEN].map((x) => crypto.subtle.digest("SHA-256", encode(x))));
  const aa = new Uint8Array(a), bb = new Uint8Array(b);
  return aa.reduce((diff, n, i) => diff | n ^ bb[i], 0) === 0;
}
__name(authorized, "authorized");
async function read(db) {
  const row = await db.prepare("SELECT rev,data FROM cripto_guardian WHERE id=1").first();
  if (!row) throw new Error("Falta migraci\xF3n Guardian");
  return { rev: row.rev, state: { ...empty(), ...JSON.parse(row.data) } };
}
__name(read, "read");
async function write(db, rev, state) {
  const r = await db.prepare("UPDATE cripto_guardian SET rev=rev+1, data=?1 WHERE id=1 AND rev=?2").bind(JSON.stringify(state), rev).run();
  return r.meta.changes === 1;
}
__name(write, "write");
async function guardianApi(req, env, json2) {
  if (!await authorized(req, env)) return json2({ error: "No autorizado" }, 401);
  if (req.method === "POST") {
    const raw = await req.text();
    if (raw.length > 16384) return json2({ error: "Datos demasiado largos" }, 413);
    let input;
    try {
      input = JSON.parse(raw);
    } catch {
      return json2({ error: "Datos inv\xE1lidos" }, 400);
    }
    const sub = subscription(input?.sub);
    const positions = input?.positions;
    if (!sub || !Array.isArray(positions) || positions.length > MAX || !positions.every(validPosition) || new Set(positions.map((p) => p.id)).size !== positions.length) return json2({ error: "Revis\xE1 los datos y activ\xE1 los avisos" }, 400);
    const { rev: rev2, state: state2 } = await read(env.DB);
    if (input.configRev !== (state2.configRev ?? 0)) return json2({ error: "Recarg\xE1 las operaciones antes de guardar" }, 409);
    const saved = positions.map(({ id, symbol, side, entry, size, stop, liquidation, move, oi }) => ({ id, symbol, side, entry, size, stop, liquidation, move, oi }));
    const retain = new Set(saved.filter((p) => state2.positions.some((o) => JSON.stringify(o) === JSON.stringify(p))).map((p) => p.id));
    state2.positions = saved;
    state2.sub = sub;
    state2.configRev = (state2.configRev ?? 0) + 1;
    state2.fired = Object.fromEntries(Object.entries(state2.fired).filter(([k]) => retain.has(k.split(":")[0])));
    if (!await write(env.DB, rev2, state2)) return json2({ error: "Intent\xE1 guardar de nuevo" }, 409);
    return json2({ positions: saved, rev: rev2 + 1, configRev: state2.configRev, seen: state2.seen, updatedAt: state2.updatedAt });
  }
  if (req.method !== "GET") return json2({ error: "M\xE9todo inv\xE1lido" }, 405);
  const { rev, state } = await read(env.DB);
  return json2({ positions: state.positions, rev, configRev: state.configRev ?? 0, seen: state.seen, updatedAt: state.updatedAt });
}
__name(guardianApi, "guardianApi");
function scan(state, rows, now) {
  const symbols = new Set(state.positions.map((p) => p.symbol));
  const next = { ...state, samples: {}, seen: {}, fired: { ...state.fired }, updatedAt: now };
  const hits = [];
  const tickers = new Map(rows.filter((x) => symbols.has(x.symbol)).map((x) => [x.symbol, x]));
  for (const sym of symbols) {
    const t = tickers.get(sym);
    const mark = Number(t?.markPrice), stamp = Number(t?.ts), oi = Number(t?.holdingAmount);
    const timeline = (state.samples[sym] || []).filter((x) => x.at >= now - 9 * MIN);
    if (!positive(mark) || !positive(stamp) || stamp < now - 2 * MIN || stamp > now + MIN) {
      next.samples[sym] = timeline;
      continue;
    }
    next.seen[sym] = { mark, at: stamp };
    const baseline = timeline.findLast((x) => x.at <= stamp - 5 * MIN && x.at >= stamp - 7 * MIN);
    const last = timeline.at(-1);
    next.samples[sym] = !last || stamp - last.at >= 2e4 ? [...timeline, { at: stamp, mark, oi: positive(oi) ? oi : null }].slice(-30) : timeline;
    if (last && stamp <= last.at) continue;
    for (const p of state.positions.filter((p2) => p2.symbol === sym)) {
      const direction = p.side === "short" ? -1 : 1;
      const distance = /* @__PURE__ */ __name((level) => direction * (mark - level) / mark * 100, "distance");
      const pulse = baseline ? pct(mark, baseline.mark) : null;
      const interest = baseline?.oi && positive(oi) ? pct(oi, baseline.oi) : null;
      const levels = [];
      if (p.liquidation !== null && distance(p.liquidation) <= 2) levels.push(["liq", distance(p.liquidation) <= 0 ? "alcanz\xF3 el nivel de liquidaci\xF3n cargado" : "cerca del nivel de liquidaci\xF3n cargado"]);
      if (p.stop !== null && distance(p.stop) <= 0.5) levels.push(["stop", distance(p.stop) <= 0 ? "alcanz\xF3 el nivel de stop cargado" : "cerca del nivel de stop cargado"]);
      if (pulse !== null && Math.abs(pulse) >= p.move) levels.push(["move", `precio ${pulse.toFixed(2)}% en ~5 min${p.side === "watch" ? "" : pulse * direction < 0 ? " en contra" : " a favor"}`]);
      if (interest !== null && interest >= p.oi) levels.push(["oi", `inter\xE9s abierto +${interest.toFixed(2)}% en ~5 min; no indica direcci\xF3n`]);
      const fresh = levels.filter(([code]) => now - (next.fired[p.id + ":" + code] ?? 0) >= 15 * MIN);
      if (fresh.length) hits.push({ priority: fresh.some(([k]) => k === "liq") ? 0 : fresh.some(([k]) => k === "stop") ? 1 : fresh.some(([k]) => k === "move") ? 2 : 3, keys: fresh.map(([k]) => p.id + ":" + k), symbol: sym, message: { title: "Guardi\xE1n \xB7 " + sym, body: fresh.map((x) => x[1]).join(" \xB7 ") + ". Marca: " + label(mark) + " USDT.", tag: "guardian-" + p.id } });
    }
  }
  return { next, hits };
}
__name(scan, "scan");
async function guardianTick(env, getJ2, push) {
  if (!env.GUARDIAN_TOKEN) return 0;
  const { rev, state } = await read(env.DB);
  if (!state.positions.length || !state.sub) return 0;
  const data = await getJ2(FEED);
  if (data.code !== "00000" || !Array.isArray(data.data)) throw new Error("Datos de Bitget no disponibles");
  const now = Date.now(), { next, hits } = scan(state, data.data, now);
  const selected = hits.sort((a, b) => a.priority - b.priority).slice(0, 3);
  for (const hit of selected) for (const key of hit.keys) next.fired[key] = now;
  if (!await write(env.DB, rev, next)) return 0;
  let ok = 0;
  const retry = [];
  for (const hit of selected) {
    const sent = await push(state.sub, hit.message);
    if (sent === "ok") ok++;
    else retry.push(...hit.keys);
  }
  if (retry.length) {
    const latest = await read(env.DB);
    if (latest.rev === rev + 1) {
      for (const key of retry) delete latest.state.fired[key];
      await write(env.DB, latest.rev, latest.state);
    }
  }
  return ok;
}
__name(guardianTick, "guardianTick");

// bitget-import.mjs
var path = "/api/v2/mix/position/all-position?productType=USDT-FUTURES";
async function bitgetImport(req, env, json2, authorized2) {
  if (!await authorized2(req, env)) return json2({ error: "No autorizado" }, 401);
  if (req.method !== "POST") return json2({ error: "M\xE9todo inv\xE1lido" }, 405);
  const text = await req.text();
  if (text.length > 4096) return json2({ error: "Datos demasiado largos" }, 400);
  let input;
  try {
    input = JSON.parse(text);
  } catch {
    return json2({ error: "Datos inv\xE1lidos" }, 400);
  }
  if (![input.apiKey, input.secret, input.passphrase].every((v) => typeof v === "string" && v.length > 0 && v.length <= 256)) {
    return json2({ error: "Complet\xE1 los tres datos de Bitget" }, 400);
  }
  const timestamp = String(Date.now());
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(input.secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(timestamp + "GET" + path)));
  let response;
  try {
    response = await fetch("https://api.bitget.com" + path, {
      headers: {
        "ACCESS-KEY": input.apiKey,
        "ACCESS-SIGN": btoa(String.fromCharCode(...signature)),
        "ACCESS-TIMESTAMP": timestamp,
        "ACCESS-PASSPHRASE": input.passphrase,
        "locale": "es-ES"
      },
      redirect: "manual",
      signal: AbortSignal.timeout(1e4)
    });
  } catch {
    return json2({ error: "No se pudo conectar con Bitget. Volv\xE9 a intentarlo." }, 503);
  }
  if (!response.ok) return json2({ error: "Bitget rechaz\xF3 la consulta. Revis\xE1 la clave, los permisos y la cuenta." }, 502);
  const result = await response.json();
  if (result.code !== "00000" || !Array.isArray(result.data)) {
    return json2({ error: "Bitget no acept\xF3 la consulta. Revis\xE1 los permisos de lectura de futuros y el tipo de cuenta." }, 502);
  }
  const positions = [];
  for (const p of result.data) {
    const entry = Number(p.openPriceAvg), size = Number(p.total), liquidation = Number(p.liquidationPrice);
    const stop = Number(p.stopLoss);
    if (!(size > 0)) continue;
    if (!/^[A-Z0-9]{1,20}USDT$/.test(p.symbol) || !["long", "short"].includes(p.holdSide) || !(entry > 0 && Number.isFinite(entry))) {
      return json2({ error: "Bitget devolvi\xF3 una posici\xF3n que no se pudo interpretar. No se importaron operaciones." }, 422);
    }
    positions.push({
      symbol: p.symbol,
      side: p.holdSide,
      entry,
      size,
      stop: Number.isFinite(stop) && stop > 0 ? stop : null,
      liquidation: Number.isFinite(liquidation) && liquidation > 0 ? liquidation : null
    });
  }
  if (positions.length > 12) return json2({ error: "Hay m\xE1s de 12 posiciones. El Guardi\xE1n admite hasta 12." }, 422);
  return json2({ positions });
}
__name(bitgetImport, "bitgetImport");

// opportunity-tick.mjs
async function opportunityTick(env, config, getJson2, send2, setConfig) {
  const { results: subscribers } = await env.DB.prepare("SELECT endpoint, keys FROM cripto_subs WHERE rsi = 1").all();
  if (!subscribers.length) return 0;
  const cutoff = new Date(Date.now() - 15 * 6e4).toISOString();
  await env.DB.prepare(
    "UPDATE cripto_opportunity_sent SET active=0 WHERE active=1 AND NOT EXISTS (SELECT 1 FROM cripto_rsi r WHERE r.sym || 'USDT'=cripto_opportunity_sent.symbol AND r.updated_at>=?1 AND ((r.zone='baja' AND cripto_opportunity_sent.side='long') OR (r.zone='alta' AND cripto_opportunity_sent.side='short')))"
  ).bind(cutoff).run();
  const { results: ideas } = await env.DB.prepare(
    "SELECT sym, zone FROM cripto_rsi WHERE zone IN ('baja','alta') AND updated_at >= ?1 ORDER BY sym"
  ).bind(cutoff).all();
  if (!ideas.length) return 0;
  const index = (Number(config.opportunity_cursor) || 0) % ideas.length;
  const idea = ideas[index];
  await setConfig(env, "opportunity_cursor", String((index + 1) % ideas.length));
  if (!/^[A-Z0-9]{1,20}$/.test(idea.sym)) return 0;
  const symbol = idea.sym + "USDT";
  const side = idea.zone === "baja" ? "long" : "short";
  const data = await getJson2("https://alertas-cripto.vercel.app/api/bitget-candles?symbol=" + encodeURIComponent(symbol));
  const analysis = data.analysis?.[side];
  if (data.code !== "00000" || !analysis || typeof analysis.high !== "boolean" || !Number.isFinite(analysis.closedAt) || analysis.closedAt > Date.now() || Date.now() - analysis.closedAt > 8 * 60 * 60 * 1e3) {
    throw new Error("An\xE1lisis de oportunidades no disponible");
  }
  if (!analysis.high) {
    await env.DB.prepare("UPDATE cripto_opportunity_sent SET active=0 WHERE symbol=?1 AND side=?2").bind(symbol, side).run();
    return 0;
  }
  let sent = 0;
  for (const subscriber of subscribers) {
    const claim = await env.DB.prepare(
      "INSERT INTO cripto_opportunity_sent (symbol,side,endpoint,active) VALUES (?1,?2,?3,1) ON CONFLICT(symbol,side,endpoint) DO UPDATE SET active=1 WHERE active=0"
    ).bind(symbol, side, subscriber.endpoint).run();
    if (!claim.meta?.changes) continue;
    const result = await send2(env, config, subscriber, {
      title: "Alta confluencia \xB7 " + symbol,
      body: "Vigilar " + side.toUpperCase() + ": RSI extremo y divergencia de 4 h, con EMA 20, MACD y volumen a favor. Revis\xE1 tendencia y riesgo."
    });
    if (result === "ok") sent++;
    else await env.DB.prepare("UPDATE cripto_opportunity_sent SET active=0 WHERE symbol=?1 AND side=?2 AND endpoint=?3").bind(symbol, side, subscriber.endpoint).run();
  }
  return sent;
}
__name(opportunityTick, "opportunityTick");

// trading-latino.mjs
var TradingLatino = (() => {
  const H2 = 36e5;
  const periods = { SPOT: ["1D", "4H"], "USDT-FUTURES": ["4H", "1H"] };
  const duration = { "1D": 24 * H2, "4H": 4 * H2, "1H": H2 };
  function series(rows, interval, now) {
    const step = duration[interval];
    if (!Array.isArray(rows) || !step || !Number.isFinite(now)) throw Error("Datos inv\xE1lidos.");
    const candles = rows.map((row) => {
      if (!Array.isArray(row) || row.length < 6 || row.slice(0, 6).some((v2) => v2 == null || String(v2).trim() === "")) throw Error("Faltan datos de mercado.");
      const [at, o, h, l, c, v] = row.slice(0, 6).map(Number);
      if (![at, o, h, l, c, v].every(Number.isFinite) || at <= 0 || l <= 0 || v < 0 || h < Math.max(c, o) || l > Math.min(c, o))
        throw Error("Vela inv\xE1lida.");
      return { at, o, h, l, c, v, end: at + step };
    }).filter((x) => x.at <= now).sort((a, b) => a.at - b.at);
    const open = candles.at(-1)?.end > now ? candles.pop() : null;
    if (candles.length < 61 || now - candles.at(-1).end >= step || candles.at(-1).v === 0 || candles.some((x, i) => i && x.at !== candles[i - 1].end) || open && open.at !== candles.at(-1).end)
      throw Error("Historial insuficiente, discontinuo o atrasado.");
    let tr = 0, plus = 0, minus = 0, adx = 0;
    candles.forEach((x, i) => {
      const p = candles[i - 1];
      for (const n of [10, 55]) {
        const key = "ema" + n;
        x[key] = i ? p[key] + 2 * (x.c - p[key]) / (n + 1) : x.c;
      }
      if (p) {
        const up = x.h - p.h, down = p.l - x.l, k = i <= 14 ? 1 : 13 / 14;
        tr = tr * k + Math.max(x.h, p.c) - Math.min(x.l, p.c);
        plus = plus * k + (up > down && up > 0 ? up : 0);
        minus = minus * k + (down > up && down > 0 ? down : 0);
        if (i >= 14) {
          const dx = tr && plus + minus ? 100 * Math.abs(plus - minus) / (plus + minus) : 0;
          adx = i <= 27 ? adx + dx / 14 : (13 * adx + dx) / 14;
          if (i >= 27) x.adx = adx;
        }
      }
      if (i >= 19) {
        const w = candles.slice(i - 19, i + 1);
        const mid = (Math.max(...w.map((t) => t.h)) + Math.min(...w.map((t) => t.l))) / 2;
        x.diff = x.c - (mid + w.reduce((s, t) => s + t.c, 0) / 20) / 2;
        if (i >= 38) x.mom = w.reduce((s, t, j) => s + t.diff * (1 / 20 + (j - 9.5) * 9.5 / 665), 0);
        if (i >= 39) x.bias = Math.sign(x.mom - p.mom);
      }
    });
    return { candles, open };
  }
  __name(series, "series");
  function poc(candles) {
    const w = candles.slice(-60), low = Math.min(...w.map((x) => x.l));
    const width = (Math.max(...w.map((x) => x.h)) - low) / 24;
    if (!width) return low;
    const bins = Array(24).fill(0);
    for (const x of w) {
      if (x.h === x.l) {
        bins[Math.min(23, Math.floor((x.l - low) / width))] += x.v;
        continue;
      }
      for (let j = 0; j < 24; j++) {
        const left = low + j * width;
        bins[j] += x.v * Math.max(0, Math.min(x.h, left + width) - Math.max(x.l, left)) / (x.h - x.l);
      }
    }
    return low + (bins.indexOf(Math.max(...bins)) + 0.5) * width;
  }
  __name(poc, "poc");
  function force(x, p, d) {
    return d * x.mom < 0 ? x.adx < p.adx : x.adx > p.adx && d * (x.c - p.c) > 0;
  }
  __name(force, "force");
  function plan(major, minor, market, tick) {
    const a = major.at(-1), b = minor.at(-1), d = a.bias;
    const round2 = /* @__PURE__ */ __name((v) => Number((Math.round(v / tick) * tick).toPrecision(14)), "round");
    const point = round2(poc(major));
    const result = { at: b.end, d, point, price: b.c };
    const wait = /* @__PURE__ */ __name((reason) => ({ ...result, reason }), "wait");
    if (!d || d !== b.bias) return wait("Los dos marcos todav\xEDa no coinciden en direcci\xF3n.");
    if (market === "SPOT" && d < 0) return wait("Impulso bajista. En spot solo se simulan compras.");
    if (!force(a, major.at(-2), d) || !force(b, minor.at(-2), d)) return wait("La pendiente del ADX no confirma el movimiento en ambos marcos.");
    const entry = round2(b.ema10);
    if ((b.c - entry) * d < 0) return wait("Falta un cierre del lado favorable de la EMA 10.");
    const last = minor.slice(-6);
    const stop = round2(d > 0 ? Math.min(...last.map((x) => x.l)) : Math.max(...last.map((x) => x.h)));
    const risk = (entry - stop) * d;
    const target = [point, round2(a.ema55)].filter((t) => (t - entry) * d > 0).sort((x, y) => d * (x - y))[0];
    if (!target || (target - b.c) * d <= 0) return wait("Sin objetivo por delante. Evitar una entrada tard\xEDa.");
    if (risk <= 0 || Math.abs(b.c - entry) > risk || (target - entry) * d < risk)
      return wait("La entrada est\xE1 lejos o el recorrido no compensa la distancia al stop.");
    return { ...result, entry, target, stop, expires: b.end + (b.end - b.at), source: target === point ? "volumen estimado" : "EMA 55" };
  }
  __name(plan, "plan");
  function update(order, x) {
    const { d, entry, stop, target } = order;
    const hit = /* @__PURE__ */ __name((p) => d > 0 ? x.l <= p : x.h >= p, "hit");
    const reached = d > 0 ? x.h >= target : x.l <= target;
    const done = /* @__PURE__ */ __name((status, exit) => ({ ...order, status, exit, end: x.end }), "done");
    if (!order.filled) {
      if ((x.o - stop) * d <= 0 || (x.o - target) * d >= 0) return done("Apertura fuera de rango");
      if (!hit(entry)) return done("Venci\xF3 sin entrada");
      if (reached && (x.o - entry) * d > 0) return done("Secuencia incierta");
      order = { ...order, filled: x.end, status: "En seguimiento" };
    }
    if (hit(stop) && reached) return done("Secuencia incierta");
    if (hit(stop)) return done("Salida por stop", (x.o - stop) * d < 0 ? x.o : stop);
    if (reached) return done("Salida por objetivo", target);
    if (x.bias === -d && (x.c - x.ema10) * d < 0) return done("Salida por giro", x.c);
    return order;
  }
  __name(update, "update");
  function analyze(data, market, now = Date.now()) {
    if (!Object.hasOwn(periods, market) || !Number.isFinite(data.tick) || data.tick <= 0) throw Error("Mercado o precisi\xF3n inv\xE1lidos.");
    const [big, small] = periods[market];
    const { candles: A } = series(data.major, big, now);
    const { candles: B, open } = series(data.minor, small, now);
    const history = [];
    let active = null;
    for (let i = 60; i < B.length; i++) {
      const x = B[i];
      if (active) {
        active = update(active, x);
        if (active.end) {
          history.unshift(active);
          active = null;
        }
      }
      if (active || i === B.length - 1) continue;
      const prior = A.filter((y) => y.end <= x.end);
      if (prior.length < 61) continue;
      const p = plan(prior, B.slice(0, i + 1), market, data.tick);
      if (p.entry) active = p;
    }
    let current = active || plan(A, B, market, data.tick);
    if (open && current.entry) {
      const { d, entry, target, stop } = current;
      if (d > 0 ? open.l <= stop || open.h >= target : open.h >= stop || open.l <= target)
        current = { ...current, status: "Nivel de salida tocado \xB7 esperar cierre", blocked: true };
      else if (!active && (d > 0 ? open.l <= entry : open.h >= entry))
        current = { ...current, status: "Entrada ya tocada \xB7 esperar cierre", blocked: true };
    }
    if (!open && !active && current.entry) current = { ...current, status: "Falta verificar la vela en curso", blocked: true };
    return { current, history, frames: [A, B].map((w, i) => ({ ...w.at(-1), interval: periods[market][i], prevADX: w.at(-2).adx })), next: B.at(-1).end + duration[small] };
  }
  __name(analyze, "analyze");
  return { analyze, periods, plan, series, update };
})();
var trading_latino_default = TradingLatino;

// latino-log.mjs
var MIN2 = 6e4;
var PRE_GRACE = 10 * MIN2;
var OPEN_LIMIT = 60;
var EXTRA_LOADS = 10;
function classify(order) {
  const { d, entry, stop, exit, status } = order;
  const r = exit != null ? Math.round((exit - entry) * d / Math.abs(entry - stop) * 100) / 100 : null;
  if (status === "Salida por objetivo") return { outcome: "bien", r };
  if (status === "Salida por stop") return { outcome: "mal", r };
  if (status === "Salida por giro") return { outcome: r > 0 ? "bien" : "mal", r };
  if (status === "Venci\xF3 sin entrada" || !order.filled && status === "Apertura fuera de rango") {
    return { outcome: "sin entrada", r: null };
  }
  return { outcome: "dudosa", r };
}
__name(classify, "classify");
function evaluate(row, data, now) {
  const { candles } = trading_latino_default.series(data.minor, "1H", now);
  let order = { d: row.side, entry: row.entry, stop: row.stop, target: row.target };
  let seen = 0;
  for (const x of candles) {
    if (x.at < row.at) continue;
    seen++;
    order = trading_latino_default.update(order, x);
    if (order.end) {
      const { outcome, r } = classify(order);
      return {
        status: "cerrada",
        outcome,
        detail: order.status,
        exit: order.exit ?? null,
        r,
        filled_at: order.filled ?? null,
        closed_at: order.end
      };
    }
  }
  if (!seen) return null;
  return order.filled ? { status: "en curso", outcome: null, detail: "En seguimiento", exit: null, r: null, filled_at: order.filled, closed_at: null } : null;
}
__name(evaluate, "evaluate");
async function logFires(db, fires, now) {
  if (!fires.length) return;
  const st = db.prepare(`INSERT OR IGNORE INTO cripto_latino_log
    (kind, symbol, side, at, entry, stop, target, expires, live, source, ratio, sent_at, status)
    VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,'pendiente')`);
  await db.batch(fires.map(({ symbol, current: c, live, kind }) => st.bind(
    kind === "pre" ? "pre" : "entrada",
    symbol,
    c.d,
    c.at,
    c.entry,
    c.stop,
    c.target,
    c.expires ?? null,
    Number.isFinite(live) ? live : null,
    c.source ?? null,
    Math.round(Math.abs((c.target - c.entry) / (c.entry - c.stop)) * 100) / 100,
    now
  )));
}
__name(logFires, "logFires");
async function resolvePre(db, now) {
  await db.prepare(`UPDATE cripto_latino_log AS p SET status = CASE WHEN EXISTS (
      SELECT 1 FROM cripto_latino_log e WHERE e.kind = 'entrada' AND e.symbol = p.symbol
        AND e.side = p.side AND e.at = p.at) THEN 'confirmada' ELSE 'no confirmada' END
    WHERE p.kind = 'pre' AND p.status = 'pendiente' AND p.at < ?1`).bind(now - PRE_GRACE).run();
}
__name(resolvePre, "resolvePre");
async function updateOpen(db, dataMap, load, now) {
  const { results } = await db.prepare(`SELECT id, symbol, side, at, entry, stop, target FROM cripto_latino_log
    WHERE kind = 'entrada' AND status IN ('pendiente','en curso') AND at < ?1 ORDER BY at LIMIT ?2`).bind(now, OPEN_LIMIT).all();
  let extra = 0;
  const updates = [];
  for (const row of results) {
    try {
      let data = dataMap.get(row.symbol);
      if (!data) {
        if (extra >= EXTRA_LOADS) continue;
        extra++;
        data = await load(row.symbol);
        dataMap.set(row.symbol, data);
      }
      const res = evaluate(row, data, now);
      if (!res) continue;
      updates.push(db.prepare(`UPDATE cripto_latino_log SET status=?2, outcome=?3, detail=?4, exit=?5, r=?6,
        filled_at=?7, closed_at=?8 WHERE id=?1`).bind(
        row.id,
        res.status,
        res.outcome,
        res.detail,
        res.exit,
        res.r,
        res.filled_at,
        res.closed_at
      ));
    } catch (e) {
      console.error("latino log", row.symbol, String(e?.message || e).slice(0, 80));
    }
  }
  if (updates.length) await db.batch(updates);
}
__name(updateOpen, "updateOpen");
async function logApi(env, json2) {
  const { results } = await env.DB.prepare(`SELECT kind, symbol, side, at, entry, stop, target, expires, live,
    source, ratio, sent_at, status, outcome, detail, exit, r, filled_at, closed_at
    FROM cripto_latino_log ORDER BY sent_at DESC, id DESC LIMIT 500`).all();
  return json2({ list: results });
}
__name(logApi, "logApi");

// latino-tick.mjs
var MARKET = "USDT-FUTURES";
var H = 36e5;
var DEFAULT_WATCH = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "ADAUSDT", "DOGEUSDT", "BNBUSDT", "LINKUSDT"];
var TOP_N = 100;
var PRE_MINUTES = [55, 58];
var CLOSE_MINUTES = [0, 1];
var BATCH = 8;
var BATCH_PAUSE = 900;
var MAX_PUSH = 8;
var MAX_WATCH = 20;
var MAX_AGE = 70 * 6e4;
var TOP_TTL = H;
var SKIP_TTL = 6 * H;
var VERCEL = "https://alertas-cripto.vercel.app/api/";
var BITGET = "https://api.bitget.com/api/v3/market/";
var parse = /* @__PURE__ */ __name((s, d) => {
  try {
    return s ? JSON.parse(s) : d;
  } catch {
    return d;
  }
}, "parse");
var num = /* @__PURE__ */ __name((v) => v.toLocaleString("es-AR", { maximumSignificantDigits: 14 }), "num");
var hour = /* @__PURE__ */ __name((ms) => new Date(ms).toLocaleString("es-AR", {
  timeZone: "America/Argentina/Buenos_Aires",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false
}), "hour");
var validSymbol = /* @__PURE__ */ __name((s) => /^[A-Z0-9]{1,20}USDT$/.test(s), "validSymbol");
var sleep = /* @__PURE__ */ __name((ms) => new Promise((r) => setTimeout(r, ms)), "sleep");
function phase(now) {
  const m = new Date(now).getUTCMinutes();
  if (PRE_MINUTES.includes(m)) return "pre";
  if (CLOSE_MINUTES.includes(m)) return "close";
  return null;
}
__name(phase, "phase");
function watchList(raw) {
  const list = parse(raw, DEFAULT_WATCH);
  if (!Array.isArray(list)) return DEFAULT_WATCH;
  const clean = list.map((s) => String(s).toUpperCase().replace(/[ /-]/g, "")).map((s) => s.endsWith("USDT") ? s : s + "USDT").filter(validSymbol);
  return [...new Set(clean)].slice(0, MAX_WATCH);
}
__name(watchList, "watchList");
// Ranking del día por flujo: media geométrica del volumen de 24 h y el interés abierto (en USDT).
// Así quedan arriba los pares donde entra más dinero y hay más posiciones abiertas.
function rankByVolume(rows) {
  if (!Array.isArray(rows)) throw new Error("Ranking de volumen no disponible");
  const score = (x) => {
    const vol = Number(x.usdtVolume), oi = Number(x.holdingAmount) * Number(x.markPrice || x.lastPr);
    return oi > 0 ? Math.sqrt(vol * oi) : vol * 0.1;
  };
  return rows.filter((x) => validSymbol(String(x?.symbol)) && Number(x.usdtVolume) > 0).sort((a, b) => score(b) - score(a)).map((x) => x.symbol);
}
__name(rankByVolume, "rankByVolume");
function universe(fixed, ranked, skip, now) {
  const top = ranked.filter((s) => !fixed.includes(s) && !(skip[s] > now)).slice(0, TOP_N);
  return [...fixed, ...top];
}
__name(universe, "universe");
function signalDirection(current) {
  if (!current || current.reason || !current.entry) return 0;
  return current.d;
}
__name(signalDirection, "signalDirection");
var isCleanEntry = /* @__PURE__ */ __name((c) => Boolean(c && c.entry && !c.reason && !c.status && !c.filled), "isCleanEntry");
var isProvisionalEntry = /* @__PURE__ */ __name((c) => Boolean(c && c.entry && !c.reason && !c.filled && (!c.status || c.status === "Falta verificar la vela en curso")), "isProvisionalEntry");
var lastPrice = /* @__PURE__ */ __name((data) => {
  const row = data.minor.reduce((a, b) => +b[0] > +a[0] ? b : a);
  return Number(row[4]);
}, "lastPrice");
function message(symbol, c, live, kind, rank) {
  const side = c.d > 0 ? "Long" : "Short";
  const move = Math.abs(c.target / c.entry - 1) * 100;
  const tag = `${rank ? `Top ${rank} por volumen e inter\xE9s abierto \xB7 ` : ""}recorrido ${move.toLocaleString("es-AR", { maximumFractionDigits: 1 })} %. `;
  const ratio = Math.abs((c.target - c.entry) / (c.entry - c.stop)).toFixed(2);
  const url = "./?" + new URLSearchParams({ par: symbol, mercado: MARKET }) + "#trading-latino";
  const levels = `L\xEDmite ${num(c.entry)} \xB7 Stop ${num(c.stop)} \xB7 Objetivo ${num(c.target)} (${ratio} a 1)`;
  if (kind === "pre") return {
    title: `Posible entrada \xB7 ${side} ${symbol}`,
    body: `${tag}Si la vela de 1H cierra as\xED a las ${hour(c.at)}: ${levels}. Precio ahora ${num(live)}. Se confirma al cierre. Simulaci\xF3n: revis\xE1 antes de operar.`,
    url
  };
  return {
    title: `Entrada l\xEDmite \xB7 ${side} ${symbol}`,
    body: `${tag}${levels}. Precio ahora ${num(live)}. Vale hasta ${hour(c.expires)} (Argentina). Simulaci\xF3n: revis\xE1 antes de operar.`,
    url
  };
}
__name(message, "message");
async function getJson(url) {
  const r = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "alertas-cripto" },
    redirect: "manual",
    signal: AbortSignal.timeout(12e3)
  });
  if (!r.ok) throw new Error(url + " " + r.status);
  return r.json();
}
__name(getJson, "getJson");
async function bitget(path2, params) {
  const d = await getJson(BITGET + path2 + "?" + new URLSearchParams(params));
  if (d.code !== "00000" || !Array.isArray(d.data) || !d.data.length) throw new Error("bitget " + path2 + " sin datos");
  return d.data;
}
__name(bitget, "bitget");
function makeSource(config) {
  let direct = !(Number(config.latino_direct_down) > Date.now());
  let ticks = null;
  async function instruments() {
    if (!ticks) {
      const info = await bitget("instruments", { category: MARKET });
      ticks = new Map(info.filter((x) => x.status === "online" && x.instrumentType === "crypto").map((x) => [x.symbol, Number(x.priceMultiplier)]));
    }
    return ticks;
  }
  __name(instruments, "instruments");
  return {
    get direct() {
      return direct;
    },
    // Pares cripto habilitados (sin acciones ni metales), o null si Bitget no responde directo.
    async cryptoSet() {
      if (!direct) return null;
      try {
        return new Set((await instruments()).keys());
      } catch (e) {
        if (/ (403|451|429)$/.test(e.message)) direct = false;
        return null;
      }
    },
    async load(symbol) {
      if (direct) {
        try {
          await instruments();
          const tick = ticks.get(symbol);
          if (!(tick > 0)) throw Object.assign(new Error("par no cripto 502"), { skip: true });
          const candles = /* @__PURE__ */ __name((interval) => bitget("candles", { symbol, category: MARKET, interval, limit: "500" }), "candles");
          const [major, minor] = await Promise.all([candles("4H"), candles("1H")]);
          return { major, minor, tick };
        } catch (e) {
          if (e.skip) throw e;
          if (/ (403|451|429)$/.test(e.message) || !ticks) direct = false;
          else throw e;
        }
      }
      return getJson(VERCEL + "latino?" + new URLSearchParams({ symbol, market: MARKET }));
    }
  };
}
__name(makeSource, "makeSource");
async function ranking(env, config, getJ2, setConfig, now) {
  const cached = parse(config.latino_top2, null);
  if (cached?.list?.length && now - cached.at < TOP_TTL) return cached.list;
  try {
    const data = await getJ2(VERCEL + "bitget-tickers");
    if (data.code !== "00000") throw new Error("Ranking de volumen no disponible");
    const list = rankByVolume(data.data).slice(0, TOP_N * 2);
    await setConfig(env, "latino_top2", JSON.stringify({ at: now, list }));
    return list;
  } catch (e) {
    if (cached?.list?.length) return cached.list;
    console.error("latino ranking", String(e.message || e));
    return [];
  }
}
__name(ranking, "ranking");
async function scanPairs({ symbols, kind, now, load, state, skip, fixed }) {
  const close = Math.floor(now / H) * H + (kind === "pre" ? H : 0);
  const fires = [], errors = [], dataMap = /* @__PURE__ */ new Map();
  for (let i = 0; i < symbols.length; i += BATCH) {
    const part = symbols.slice(i, i + BATCH);
    const results = await Promise.allSettled(part.map(load));
    results.forEach((r, j) => {
      const symbol = part[j];
      try {
        if (r.status === "rejected") throw r.reason;
        const data = r.value;
        dataMap.set(symbol, data);
        const { current } = trading_latino_default.analyze(data, MARKET, kind === "pre" ? close : now);
        const live = lastPrice(data);
        const prev = state[symbol];
        if (kind === "pre") {
          const p = prev ?? { d: 0, n: 0 };
          if (isProvisionalEntry(current) && p.n !== current.d && p.pre !== close * current.d) {
            fires.push({ symbol, current, live, kind, mark: /* @__PURE__ */ __name(() => {
              state[symbol] = { ...p, pre: close * current.d };
            }, "mark") });
          }
          return;
        }
        const dir = signalDirection(current);
        const n = !prev || dir === 0 ? dir : prev.n;
        state[symbol] = { d: dir, n, pre: prev?.pre };
        if (prev && dir !== 0 && n !== dir && isCleanEntry(current) && now - current.at <= MAX_AGE) {
          fires.push({ symbol, current, live, kind, mark: /* @__PURE__ */ __name(() => {
            state[symbol].n = dir;
          }, "mark") });
        }
      } catch (e) {
        const text = String(e?.message || e);
        if (/ 502$/.test(text) && !fixed.includes(symbol)) skip[symbol] = now + SKIP_TTL;
        errors.push(symbol + ": " + text.slice(-60));
      }
    });
    if (i + BATCH < symbols.length) await sleep(BATCH_PAUSE);
  }
  return { fires, errors, dataMap };
}
__name(scanPairs, "scanPairs");
async function latinoTick(env, config, getJ2, send2, setConfig) {
  const now = Date.now();
  const kind = phase(now);
  if (!kind) return 0;
  const fixed = watchList(config.latino_watch);
  const skip = Object.fromEntries(Object.entries(parse(config.latino_skip, {})).filter(([, t]) => t > now));
  const source = makeSource(config);
  const crypto2 = await source.cryptoSet();
  const ranked = (await ranking(env, config, getJ2, setConfig, now)).filter((s) => !crypto2 || crypto2.has(s));
  const all = universe(fixed, ranked, skip, now);
  if (!all.length) return 0;
  const state = parse(config.latino_state, {});
  const { fires, errors, dataMap } = await scanPairs({ symbols: all, kind, now, load: /* @__PURE__ */ __name((s) => source.load(s), "load"), state, skip, fixed });
  if (!source.direct) await setConfig(env, "latino_direct_down", String(now + 6 * H));
  // Prioridad: el mayor recorrido hasta el objetivo; a igual recorrido, el de más volumen e interés abierto.
  const rankOf = (s) => { const i = ranked.indexOf(s); return i < 0 ? Infinity : i; };
  const move = (f) => Math.abs(f.current.target / f.current.entry - 1);
  fires.sort((a, b) => move(b) - move(a) || rankOf(a.symbol) - rankOf(b.symbol));
  const chosen = fires.slice(0, MAX_PUSH);
  chosen.forEach((f) => f.mark());
  try {
    await logFires(env.DB, chosen, now);
    await resolvePre(env.DB, now);
    if (kind === "close") await updateOpen(env.DB, dataMap, (s) => source.load(s), now);
  } catch (e) {
    errors.push("historial: " + String(e?.message || e).slice(0, 80));
  }
  const keep = new Set(all);
  for (const k of Object.keys(state)) if (!keep.has(k)) delete state[k];
  await setConfig(env, "latino_state", JSON.stringify(state));
  await setConfig(env, "latino_skip", JSON.stringify(skip));
  await setConfig(env, "latino_last", JSON.stringify({
    at: now,
    kind,
    pairs: all.length,
    ok: all.length - errors.length,
    fires: fires.length,
    via: source.direct ? "bitget" : "vercel",
    errs: errors.slice(0, 5)
  }));
  if (errors.length === all.length) throw new Error(errors[0]);
  let sent = 0;
  if (kind === "close") {
    try {
      sent += await bitloboTick(env, config, dataMap, send2, setConfig, now);
    } catch {}
    try {
      sent += await flowTick(env, config, dataMap, (s) => source.load(s), getJ2, send2, setConfig, now);
    } catch (e) {
      console.error("flujo", String(e?.message || e));
    }
  }
  if (!chosen.length) return sent;
  const { results } = await env.DB.prepare("SELECT endpoint, keys, channels FROM cripto_subs").all();
  const subs = results.filter((s) => chOn(s, "latino"));
  for (const f of chosen) for (const s of subs) {
    if (await send2(env, config, s, message(f.symbol, f.current, f.live, f.kind, Number.isFinite(rankOf(f.symbol)) ? rankOf(f.symbol) + 1 : 0)) === "ok") sent++;
  }
  return sent;
}
__name(latinoTick, "latinoTick");

// bitlobo.js
// Versión 0.1. Ejemplo educativo, sin conexión a cuentas de trading.
const BitLobo=(()=>{
  const tl=typeof module!=='undefined'?require('./trading-latino.js'):TradingLatino;
  const H=3600000;
  function pattern(a,b,d,tick) {
    const body=Math.abs(b.c-b.o), range=b.h-b.l;
    const wick=x=>d===1?Math.min(x.o,x.c)-x.l:x.h-Math.max(x.o,x.c);
    const edge=x=>d===1?x.l:x.h;
    if(range<=0||body<tick*.5||d*(b.c-b.o)<=0)return null;
    if(wick(b)>=2*body&&wick(b)>=range*.55)return d===1?'Martillo':'Estrella fugaz';
    if(d*(a.c-a.o)>=0)return null;
    if(Math.max(b.o,b.c)<=Math.max(a.o,a.c)&&Math.min(b.o,b.c)>=Math.min(a.o,a.c)&&body<Math.abs(a.c-a.o)*.7)return 'Harami';
    if(wick(a)>=(a.h-a.l)*.2&&wick(b)>=range*.2&&Math.abs(edge(a)-edge(b))<=Math.max(tick,range*.12))return 'Pinzas';
    return null;
  }
  function plan(w,market,tick) {
    const b=w.at(-1),a=w.at(-2),prior=w.slice(-32,-2);
    const hi=prior.reduce((m,x)=>x.h>=m.h?x:m);
    const lo=prior.reduce((m,x)=>x.l<=m.l?x:m);
    const round=x=>Number((Math.round(x/tick)*tick).toPrecision(14));
    const d=Math.sign(hi.at-lo.at),top=d>0?hi.h:lo.l,span=hi.h-lo.l;
    const wait=reason=>({...base,reason});
    const level=r=>round(top-d*span*r);
    const base={at:b.end,d,near:level(.618),far:level(.786)};
    if(!d||span<=0)return wait('No hay un impulso definido en las 30 velas anteriores.');
    if(d<0&&market==='SPOT')return wait('La zona es bajista. En spot no se abren cortos.');
    const stop=level(.88),end=Math.max(hi.at,lo.at);
    const after=w.filter(t=>t.at>end);
    if(after.some(t=>d>0?t.h>top||t.l<=stop:t.l<top||t.h>=stop))
      return wait('El precio superó un extremo o invalidó la zona.');
    const low=Math.min(base.near,base.far),high=Math.max(base.near,base.far);
    if(![a,b].some(t=>t.l<=high&&t.h>=low))return wait('El precio aún no confirmó una reacción en la zona.');
    const name=pattern(a,b,d,tick);
    if(!name)return wait('Falta un patrón de reversión al cierre de 4 h.');
    const extreme=d>0?Math.min(...after.map(t=>t.l)):Math.max(...after.map(t=>t.h));
    const entry=round((b.h+b.l)/2),protect=round(extreme+(top-extreme)*.382),target=round(extreme+(top-extreme)*.618);
    if((entry-stop)*d<=0||(protect-entry)*d<=0||(target-protect)*d<=0||(protect-b.c)*d<=0)
      return wait('La entrada quedó fuera del recorrido disponible.');
    return {...base,entry,stop,protect,target,name,expires:b.end+4*H};
  }
  function advance(p,x) {
    const {entry,d,target,protect}=p;
    const stop=p.safe?entry:p.stop;
    const reaches=t=>d>0?x.h>=t:x.l<=t;
    const falls=t=>d>0?x.l<=t:x.h>=t;
    const done=(status,exit)=>({...p,end:x.end,status,exit});
    if(!p.filled){
      if((x.o-stop)*d<=0||(x.o-protect)*d>=0)return done('Apertura fuera de rango');
      if(!falls(entry))return done('Venció sin entrada');
      if(reaches(protect)&&(x.o-entry)*d>0)return done('Secuencia incierta');
      p={...p,filled:x.end};
    }
    if((x.o-stop)*d<=0)return done('Salida por stop',x.o);
    if((x.o-target)*d>=0)return done('Salida por objetivo',target);
    if(falls(stop)&&reaches(p.safe?target:protect))return done('Secuencia incierta');
    if(falls(stop))return done(p.safe?'Equilibrio':'Salida por stop',stop);
    if(reaches(target))return done('Salida por objetivo',target);
    // El cambio del stop se aplica desde la siguiente vela cerrada.
    return {...p,safe:p.safe||reaches(protect)};
  }
  function analyze(data,market,now=Date.now()){
    const {tick}=data;
    if(!Object.hasOwn(tl.periods,market)||!Number.isFinite(tick)||tick<=0)throw Error('Mercado inválido');
    const {candles,open}=tl.series(market==='SPOT'?data.minor:data.major,'4H',now);
    let current=null;
    const history=[];
    for(let i=31;i<candles.length;i++){
      if(current?.entry){
        current=advance(current,candles[i]);
        if(!current.end)continue;
        history.unshift(current);
      }
      current=plan(candles.slice(i-31,i+1),market,tick);
    }
    const p=current;
    if(p.entry){
      const stop=p.safe?p.entry:p.stop;
      const touched=!open||(p.d===1?open.l<=(p.filled?stop:p.entry)||open.h>=(p.safe?p.target:p.protect):open.h>=(p.filled?stop:p.entry)||open.l<=(p.safe?p.target:p.protect));
      if(touched)current={...p,blocked:true};
    }
    return {current,history,closed:candles.at(-1).end,price:candles.at(-1).c};
  }
  function score(view,from,to){
    const rows=view.history.filter(x=>x.at>=from&&x.end<=to);
    const trades=rows.filter(x=>x.filled&&Number.isFinite(x.exit));
    const result=trades.map(x=>x.d*(x.exit-x.entry));
    const wins=result.filter(n=>n>0).length;
    const uncertain=rows.filter(x=>x.status==='Secuencia incierta').length;
    const live=view.current;
    return {wins,total:trades.length,losses:result.filter(n=>n<0).length,flat:result.filter(n=>!n).length,
      uncertain,unfilled:rows.length-trades.length-uncertain,open:live?.entry&&live.at>=from&&live.at<=to?1:0,
      rate:trades.length?100*wins/trades.length:null};
  }
  function compare(data,market,now=Date.now()){
    const lobo=analyze(data,market,now);
    const to=lobo.closed;
    const merino=tl.analyze(data,market,to);
    const ms=market==='SPOT'?4*H:H;
    const first=rows=>Math.min(...rows.map(r=>Number(r[0])));
    const from=Math.max(to-14*24*H,first(data.minor)+61*ms,first(data.major)+61*(market==='SPOT'?24*H:4*H));
    if(from>=to)throw Error('Sin período común');
    return {merino,lobo,from,to,scores:[score(merino,from,to),score(lobo,from,to)]};
  }
  return {pattern,plan,advance,analyze,compare,score};
})();


// sim100.js
// Simulación de cuenta: 100 USDT, 2 % de riesgo por operación, apalancamiento total máximo 10x, comisión 0,06 % por lado.
// Cada operación: {sym, d (1 long / -1 short), at (entrada), end (salida), entry, stop, exit}.
const Sim100=(()=>{
  const DEF={capital:100,risk:0.02,maxLev:10,fee:0.0006};
  function run(trades,opt={}){
    const o={...DEF,...opt};
    const list=trades.filter(t=>Number.isFinite(t.exit)&&Number.isFinite(t.stop)&&t.entry>0&&Math.abs(t.entry-t.stop)>0)
      .sort((a,b)=>a.at-b.at||a.end-b.end);
    let eq=o.capital,peak=eq,dd=0,wins=0,taken=0,skipped=0;
    const open=[],curve=[{at:list[0]?.at??Date.now(),eq}],done=[];
    const close=until=>{
      open.sort((a,b)=>a.end-b.end);
      while(open.length&&open[0].end<=until){
        const p=open.shift();eq+=p.pnl;peak=Math.max(peak,eq);dd=Math.max(dd,peak?1-eq/peak:0);
        if(p.pnl>0)wins++;curve.push({at:p.end,eq});done.push(p);
      }
    };
    for(const t of list){
      close(t.at);
      if(eq<=1){skipped++;continue}
      const dist=Math.abs(t.entry-t.stop)/t.entry;
      const used=open.reduce((s,p)=>s+p.notional,0);
      const notional=Math.min(eq*o.risk/dist,eq*o.maxLev-used);
      if(notional<=eq*0.05){skipped++;continue}
      const move=t.d*(t.exit-t.entry)/t.entry;
      const pnl=notional*move-notional*o.fee*2;
      open.push({...t,notional,pnl});taken++;
    }
    close(Infinity);
    return {start:o.capital,final:eq,pnlPct:100*(eq/o.capital-1),maxDD:100*dd,trades:taken,skipped,wins,
      rate:taken?100*wins/taken:null,curve,done};
  }
  // Acierto sin simular cuenta: cierres a favor sobre cierres totales.
  function rate(trades){
    const c=trades.filter(t=>Number.isFinite(t.exit));
    const w=c.filter(t=>t.d*(t.exit-t.entry)>0).length;
    return {wins:w,total:c.length,rate:c.length?100*w/c.length:null};
  }
  return {run,rate,DEF};
})();
if(typeof module!=='undefined')module.exports=Sim100;
// estrategias.js
// Estrategias propias (velas diarias, long en mercado alcista y short en bajista). Educativo: no envía órdenes.
// Ajuste automático: para cada estrategia y cada tipo de mercado prueba objetivos y plazos con el 70 % más viejo
// del historial, se queda con lo mejor y lo apaga si perdía. El 30 % más nuevo queda como prueba fuera de muestra.
const Estrategias=(()=>{
  const D=86400000;
  const Sim=typeof Sim100!=='undefined'?Sim100:require('./sim100.js');
  const LIST=[
    {id:'latino',name:'Impulso Latino',from:'Trading Latino',rule:'EMA 10 sobre EMA 55 (debajo en bajista), ADX mayor a 20 y subiendo, y la vela vuelve a la EMA 10 y cierra a favor. Stop: extremo de 6 velas.'},
    {id:'lobo',name:'Fibonacci Lobo',from:'BitLobo',rule:'Impulso de al menos 8 % en las \u00faltimas 30 velas y retroceso a la zona 61,8\u201378,6 % con vela de confirmaci\u00f3n a favor. Stop: 88 % del impulso.'},
    {id:'ruptura',name:'Ruptura de 20 d\u00edas',rule:'Cierre por encima del m\u00e1ximo de 20 d\u00edas (debajo del m\u00ednimo en bajista). Stop: 2 ATR.'},
    {id:'ema50',name:'Retroceso a la EMA 50',rule:'La vela toca la EMA 50 y cierra a favor de la tendencia. Stop: extremo de 3 velas.'},
    {id:'rsi',name:'Rebote de RSI',rule:'Retroceso con RSI 14 bajo 40 y cierre sobre el m\u00e1ximo anterior (sobre 60 y cierre bajo el m\u00ednimo en bajista). Stop: extremo de 5 velas.'}
  ];
  // adx: filtro de fuerza de tendencia de Trading Latino (ADX > 20) como opción del ajuste.
  const GRID=[];for(const rr of [1.5,2,3])for(const max of [10,20,40])for(const adx of [false,true])GRID.push({rr,max,adx});

  function prep(rows){
    const c=rows.map(r=>({at:+r[0],o:+r[1],h:+r[2],l:+r[3],c:+r[4]})).filter(x=>x.c>0).sort((a,b)=>a.at-b.at);
    let g=0,l=0,atr=0,pdm=0,mdm=0,adx=0;
    c.forEach((x,i)=>{
      const p=c[i-1];
      for(const n of [10,50,55,200])x['e'+n]=p?p['e'+n]+2*(x.c-p['e'+n])/(n+1):x.c;
      if(!p)return;
      const ch=x.c-p.c,tr=Math.max(x.h,p.c)-Math.min(x.l,p.c);
      const up=x.h-p.h,dn=p.l-x.l,pd=up>dn&&up>0?up:0,md=dn>up&&dn>0?dn:0;
      if(i<=14){g+=Math.max(ch,0)/14;l+=Math.max(-ch,0)/14;atr+=tr/14;pdm+=pd/14;mdm+=md/14}
      else{g=(g*13+Math.max(ch,0))/14;l=(l*13+Math.max(-ch,0))/14;atr=(atr*13+tr)/14;pdm=(pdm*13+pd)/14;mdm=(mdm*13+md)/14}
      if(i>=14){
        x.rsi=l===0?100:100-100/(1+g/l);x.atr=atr;
        const dx=pdm+mdm?100*Math.abs(pdm-mdm)/(pdm+mdm):0;
        adx=i===14?dx:(adx*13+dx)/14;if(i>=28)x.adx=adx;
      }
    });
    return c;
  }
  // 1 alcista, -1 bajista, 0 lateral.
  const regime=x=>x.c>x.e200&&x.e50>x.e200?1:x.c<x.e200&&x.e50<x.e200?-1:0;

  function signal(id,c,i,d){
    const x=c[i],p=c[i-1];
    if(i<200||!p||x.rsi==null)return null;
    const low=n=>Math.min(...c.slice(i-n+1,i+1).map(y=>y.l)),high=n=>Math.max(...c.slice(i-n+1,i+1).map(y=>y.h));
    const ext=n=>d>0?low(n)*0.997:high(n)*1.003;
    let stop=null;
    if(id==='rsi'&&(d>0?p.rsi<40&&x.c>p.h:p.rsi>60&&x.c<p.l))stop=ext(5);
    else if(id==='ruptura'&&(d>0?x.c>Math.max(...c.slice(i-20,i).map(y=>y.h)):x.c<Math.min(...c.slice(i-20,i).map(y=>y.l))))stop=x.c-d*2*x.atr;
    else if(id==='ema50'&&(d>0?x.l<=x.e50&&x.c>x.e50&&x.c>x.o:x.h>=x.e50&&x.c<x.e50&&x.c<x.o))stop=ext(3);
    else if(id==='latino'&&x.adx>20&&p.adx!=null&&x.adx>p.adx&&(d>0?x.e10>x.e55&&x.l<=x.e10&&x.c>x.e10:x.e10<x.e55&&x.h>=x.e10&&x.c<x.e10))stop=ext(6);
    else if(id==='lobo'){
      const sl=c.slice(i-30,i);let hi=-Infinity,lo=Infinity,hiI=0,loI=0;
      sl.forEach((y,k)=>{if(y.h>hi){hi=y.h;hiI=k}if(y.l<lo){lo=y.l;loI=k}});
      const r=hi-lo;
      if(r/lo>=0.08){
        if(d>0&&loI<hiI&&hiI<sl.length-1&&x.l<=hi-0.618*r&&x.l>hi-0.88*r&&x.c>x.o&&x.c>hi-0.786*r)stop=hi-0.88*r;
        if(d<0&&hiI<loI&&loI<sl.length-1&&x.h>=lo+0.618*r&&x.h<lo+0.88*r&&x.c<x.o&&x.c<lo+0.786*r)stop=lo+0.88*r;
      }
    }
    return stop!=null&&d*(x.c-stop)>0?{stop}:null;
  }
  // P: {'1':{rr,max,on},'-1':{rr,max,on}}: par\u00e1metros por tipo de mercado.
  function backtest(id,c,sym,P){
    const out=[];let cur=null;
    const open=(x,s,r,p)=>({sym,strategy:id,d:r,regime:r,at:x.at+D,entry:x.c,stop:s.stop,target:x.c+r*p.rr*Math.abs(x.c-s.stop),max:p.max,rr:p.rr});
    const strong=(x,p)=>!p.adx||x.adx>20;
    for(let i=0;i<c.length;i++){
      const x=c[i];
      if(cur){
        const age=Math.round((x.at-cur.at)/D),d=cur.d;
        if(d>0?x.l<=cur.stop:x.h>=cur.stop){out.push({...cur,end:x.at+D,exit:d>0?Math.min(cur.stop,x.o):Math.max(cur.stop,x.o),status:'Stop'});cur=null}
        else if(d>0?x.h>=cur.target:x.l<=cur.target){out.push({...cur,end:x.at+D,exit:d>0?Math.max(cur.target,x.o):Math.min(cur.target,x.o),status:'Objetivo'});cur=null}
        else if(age>=cur.max){out.push({...cur,end:x.at+D,exit:x.c,status:'Cierre por tiempo'});cur=null}
        continue;
      }
      if(i===c.length-1)break; // la \u00faltima vela puede no estar cerrada
      const r=regime(x),p=P[r];
      if(!r||!p?.on)continue;
      const s=signal(id,c,i,r);
      if(s&&strong(x,p))cur=open(x,s,r,p);
    }
    const last=c.length-2,x=c[last],r=x?regime(x):0,p=P[r];
    const s=r&&p?.on&&strong(x,p)?signal(id,c,last,r):null;
    return {trades:out,open:cur,today:s?open(x,s,r,p):null};
  }
  // Ajuste autom\u00e1tico. data: {SYM: velas diarias de Binance}.
  function tune(data){
    const cs={};for(const s in data)cs[s]=prep(data[s]);
    const syms=Object.keys(cs).filter(s=>cs[s].length>260);
    if(!syms.length)return null;
    const from=Math.min(...syms.map(s=>cs[s][200].at)),to=Math.max(...syms.map(s=>cs[s].at(-1).at));
    const cut=from+0.7*(to-from);
    const run=(id,P)=>{const r={trades:[],today:[],open:[]};for(const s of syms){const b=backtest(id,cs[s],s,P);r.trades.push(...b.trades);if(b.today)r.today.push(b.today);if(b.open)r.open.push(b.open)}return r};
    const res={};
    for(const st of LIST){
      const P={};
      for(const r of [1,-1]){
        let best=null;
        for(const g of GRID){
          const t=run(st.id,{[r]:{...g,on:true}}).trades.filter(x=>x.at<cut);
          if(t.length<6)continue;
          const f=Sim.run(t).final;
          if(!best||f>best.f)best={...g,f,n:t.length};
        }
        P[r]=best?{rr:best.rr,max:best.max,adx:best.adx,on:best.f>100,train:best.f,n:best.n}:{rr:2,max:20,adx:false,on:false,train:null,n:0};
      }
      const all=run(st.id,P);
      res[st.id]={params:P,cut,...all,val:all.trades.filter(x=>x.at>=cut)};
    }
    return res;
  }
  return {LIST,prep,regime,signal,backtest,tune};
})();
if(typeof module!=='undefined')module.exports=Estrategias;
// monedas.js
// Lectura de la próxima hora en 5 niveles combinando 1 h, 4 h, diario y semanal.
// Solo velas cerradas. Educativo: no envía órdenes.
const Monedas=(()=>{
  const TF=[{k:'1h',bg:'1H',bn:'1h',w:0.4,name:'1 h'},{k:'4h',bg:'4H',bn:'4h',w:0.3,name:'4 h'},{k:'1d',bg:'1D',bn:'1d',w:0.2,name:'Diario'},{k:'1w',bg:'1W',bn:'1w',w:0.1,name:'Semanal'}];
  const LEVELS=[
    {id:-2,name:'Fuerte baja',color:'var(--dn)'},{id:-1,name:'Baja',color:'#ff9b9b'},{id:0,name:'Rango',color:'var(--hot)'},
    {id:1,name:'Subida',color:'#9be8bd'},{id:2,name:'Fuerte subida',color:'var(--up)'}];
  const level=s=>s<=-1?-2:s<=-0.35?-1:s<0.35?0:s<1?1:2;
  const clip=(v,a=1)=>Math.max(-a,Math.min(a,v));

  // rows: [abre, apertura, máximo, mínimo, cierre, ...]; dur: duración de la vela en ms.
  function indicators(rows,dur){
    const c=rows.map(r=>({at:+r[0],o:+r[1],h:+r[2],l:+r[3],c:+r[4]})).filter(x=>x.c>0).sort((a,b)=>a.at-b.at);
    const k=n=>2/(n+1);let g=0,l=0,atr=0,pdm=0,mdm=0,adx=0,e12,e26,sig;
    c.forEach((x,i)=>{
      x.end=x.at+dur;const p=c[i-1];
      x.e9=p?p.e9+k(9)*(x.c-p.e9):x.c;x.e21=p?p.e21+k(21)*(x.c-p.e21):x.c;
      e12=p?e12+k(12)*(x.c-e12):x.c;e26=p?e26+k(26)*(x.c-e26):x.c;const m=e12-e26;sig=p?sig+k(9)*(m-sig):m;x.hist=m-sig;
      if(!p)return;
      const ch=x.c-p.c,tr=Math.max(x.h,p.c)-Math.min(x.l,p.c),up=x.h-p.h,dn=p.l-x.l,pd=up>dn&&up>0?up:0,md=dn>up&&dn>0?dn:0;
      const n=Math.min(i,14);
      g=(g*(n-1)+Math.max(ch,0))/n;l=(l*(n-1)+Math.max(-ch,0))/n;atr=(atr*(n-1)+tr)/n;pdm=(pdm*(n-1)+pd)/n;mdm=(mdm*(n-1)+md)/n;
      const dx=pdm+mdm?100*Math.abs(pdm-mdm)/(pdm+mdm):0;adx=(adx*(n-1)+dx)/n;
      x.rsi=l===0?100:100-100/(1+g/l);x.atr=atr;x.adx=adx;
    });
    return c;
  }
  // Puntaje de una vela cerrada: tendencia (precio y EMA 9 contra EMA 21) e impulso (RSI y MACD). Rango -2 a 2.
  function score(c,i){
    const x=c[i],p=c[i-1];
    if(!x||!p||x.rsi==null||i<10)return null;
    const trend=(Math.sign(x.c-x.e21)+Math.sign(x.e9-x.e21))/2;
    const mom=clip((x.rsi-50)/25)*0.6+Math.sign(x.hist-p.hist)*0.4;
    let s=trend*1.2+mom*0.8;
    if(x.adx<18)s*=0.6; // sin fuerza de tendencia: se acerca a rango
    return {s,trend,rsi:x.rsi,adx:x.adx};
  }
  // Ubica la última vela cerrada de cada marco al momento t.
  const lastClosed=(c,t)=>{let lo=0,hi=c.length-1,r=-1;while(lo<=hi){const m=(lo+hi)>>1;if(c[m].end<=t){r=m;lo=m+1}else hi=m-1}return r};
  function combine(frames,t){
    let s=0,w=0;const parts={};
    for(const f of TF){const c=frames[f.k];if(!c)continue;const r=score(c,lastClosed(c,t));if(!r)continue;parts[f.k]=r;s+=r.s*f.w;w+=f.w}
    return w?{s:s/w,parts}:null;
  }
  // Prueba sobre las últimas horas: qué pasó en la hora siguiente a cada lectura.
  function backtest(frames){
    const h=frames['1h'];if(!h)return null;
    const byLevel={};for(const L of LEVELS)byLevel[L.id]={n:0,ok:0};
    for(let i=60;i<h.length-1;i++){
      const r=combine(frames,h[i].end);if(!r)continue;
      const lv=level(r.s),mv=(h[i+1].c-h[i].c)/(h[i].atr||1),b=byLevel[lv];
      b.n++;
      if(lv===0?Math.abs(mv)<0.5:lv>0?mv>0:mv<0)b.ok++;
    }
    return byLevel;
  }
  function read(frames){
    const h=frames['1h'];if(!h?.length)return null;
    const x=h.at(-1),r=combine(frames,x.end);if(!r)return null;
    const lv=level(r.s);
    const day=h.slice(-24);
    return {level:lv,score:r.s,parts:r.parts,price:x.c,until:x.end+3600000,atr:x.atr,
      hi24:Math.max(...day.map(y=>y.h)),lo24:Math.min(...day.map(y=>y.l)),e21_4h:frames['4h']?.at(-1)?.e21};
  }
  const DUR={'1h':3600000,'4h':4*3600000,'1d':86400000,'1w':7*86400000};
  return {TF,LEVELS,DUR,level,indicators,score,combine,backtest,read};
})();
if(typeof module!=='undefined')module.exports=Monedas;

// canales: preferencias por suscripción (null = como antes: Trading Latino sí, el resto no)
var chOn = (s, k) => { const c = parse(s.channels, null); if (!c) return k === "latino"; return k === "latino" ? c.latino !== false : c[k] === true; };
var BL_WATCH = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "BNBUSDT", "DOGEUSDT", "ADAUSDT", "LINKUSDT"];
async function bitloboTick(env, config, dataMap, send2, setConfig, now) {
  const sent = parse(config.bitlobo_sent, {});
  const fires = [];
  for (const symbol of BL_WATCH) {
    const data = dataMap.get(symbol);
    if (!data) continue;
    try {
      const { current: c } = BitLobo.analyze(data, MARKET, now);
      if (!c || !c.entry || c.reason || c.filled || c.blocked || c.status || sent[symbol] === c.at || now - c.at > 5 * H) continue;
      sent[symbol] = c.at;
      fires.push({ symbol, c });
    } catch {}
  }
  if (!fires.length) return 0;
  await setConfig(env, "bitlobo_sent", JSON.stringify(sent));
  const { results } = await env.DB.prepare("SELECT endpoint, keys, channels FROM cripto_subs").all();
  const subs = results.filter((s) => chOn(s, "bitlobo"));
  let n = 0;
  for (const { symbol, c } of fires) for (const s of subs) {
    const msg = { title: `BitLobo \xB7 ${c.d > 0 ? "Long" : "Short"} ${symbol}`, body: `L\xEDmite ${num(c.entry)} \xB7 Stop ${num(c.stop)} \xB7 Objetivo ${num(c.target)}. Vence en la pr\xF3xima vela de 4 h. Simulaci\xF3n: revis\xE1 antes de operar.`, url: "./#bitlobo" };
    if (await send2(env, config, s, msg) === "ok") n++;
  }
  return n;
}
async function estrategiasTick(env, config, getJ2, send2, setConfig) {
  const d = new Date(), today = d.toISOString().slice(0, 10);
  if (d.getUTCHours() !== 0 || d.getUTCMinutes() < 3 || d.getUTCMinutes() > 20 || config.est_last === today) return 0;
  await setConfig(env, "est_last", today);
  // Ajuste automático diario (igual que la pestaña Estrategias) y señales del último cierre.
  const data = {};
  for (const sym of BL_WATCH) {
    try { data[sym.replace(/USDT$/, "")] = await getJ2(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=1d&limit=1000`); } catch {}
  }
  const tuned = Estrategias.tune(data) || {};
  const fires = [];
  for (const st of Estrategias.LIST) for (const t of tuned[st.id]?.today || []) fires.push({ st, t });
  if (!fires.length) return 0;
  const { results } = await env.DB.prepare("SELECT endpoint, keys, channels FROM cripto_subs").all();
  const subs = results.filter((s) => chOn(s, "estrategias"));
  let n = 0;
  // Varias señales de la misma estrategia van en un solo aviso.
  const groups = {};
  for (const f of fires) (groups[f.st.id] ||= []).push(f);
  for (const g of Object.values(groups)) if (g.length > 1) {
    const { st } = g[0], side = (d) => d > 0 ? "Long" : "Short";
    for (const s of subs) {
      const msg = { title: `${st.name} \xB7 ${g.length} se\xF1ales`, body: g.map(({ t }) => `${side(t.d)} ${t.sym} ${num(t.entry)}`).join(" \xB7 ") + ". Stops y objetivos en la pesta\xF1a Estrategias. Simulaci\xF3n: revis\xE1 antes de operar.", url: "./#estrategias" };
      if (await send2(env, config, s, msg) === "ok") n++;
    }
  }
  for (const { st, t } of fires.filter((f) => groups[f.st.id].length === 1)) for (const s of subs) {
    const msg = { title: `${st.name} \xB7 ${t.d > 0 ? "Long" : "Short"} ${t.sym}`, body: `${t.d > 0 ? "Long" : "Short"} (mercado ${t.d > 0 ? "alcista" : "bajista"}) \xB7 Entrada ${num(t.entry)} \xB7 Stop ${num(t.stop)} \xB7 Objetivo ${num(t.target)}. Se\xF1al al cierre diario. Simulaci\xF3n: revis\xE1 antes de operar.`, url: "./#estrategias" };
    if (await send2(env, config, s, msg) === "ok") n++;
  }
  return n;
}

// Mis monedas y movimientos bruscos (cada hora, al cierre de la vela de 1 h).
var FLOW = { volTop: 5, oiTop: 0.04, volMine: 3, oiMine: 0.03, maxDay: 6, quiet: 6 * H };
var onFlow = (s) => { const c = parse(s.channels, null); return !c || c.flujo !== false; };
var mineOf = (s) => { const c = parse(s.channels, null); return Array.isArray(c?.monedas) ? c.monedas : []; };
var pct = (v) => (v >= 0 ? "+" : "") + (v * 100).toLocaleString("es-AR", { maximumFractionDigits: 1 }) + " %";
function closedRows(rows, dur, now) {
  return (rows || []).map((r) => [+r[0], +r[1], +r[2], +r[3], +r[4], +r[5], +r[6]]).filter((r) => r[0] + dur <= now).sort((a, b) => a[0] - b[0]);
}
function aggregate(rows, dur) {
  const out = new Map();
  for (const r of rows) {
    const k = Math.floor(r[0] / dur) * dur, o = out.get(k);
    if (!o) out.set(k, [k, r[1], r[2], r[3], r[4], r[5], r[6]]);
    else { o[2] = Math.max(o[2], r[2]); o[3] = Math.min(o[3], r[3]); o[4] = r[4]; o[5] += r[5]; o[6] += r[6]; }
  }
  return [...out.values()];
}
async function framesFor(data, sym, getJ2, now) {
  const D = Monedas.DUR, f = {};
  const h1 = closedRows(data.minor, D["1h"], now), h4 = closedRows(data.major, D["4h"], now);
  f["1h"] = Monedas.indicators(h1, D["1h"]);
  f["4h"] = Monedas.indicators(h4, D["4h"]);
  for (const [k, bn] of [["1d", "1d"], ["1w", "1w"]]) {
    let rows = null;
    try { rows = await getJ2(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=${bn}&limit=300`); } catch {}
    if (!Array.isArray(rows) || !rows.length) rows = aggregate(h4, k === "1d" ? D["1d"] : D["1w"]);
    f[k] = Monedas.indicators(closedRows(rows, D[k], now), D[k]);
  }
  return f;
}
function volSpike(data, now) {
  const m = closedRows(data?.minor, H, now);
  if (m.length < 26) return null;
  const last = m.at(-1), prev = m.slice(-25, -1), q = (r) => r[6] || r[5] * r[4];
  const avg = prev.reduce((a, r) => a + q(r), 0) / prev.length;
  return avg > 0 ? { ratio: q(last) / avg, move: last[4] / last[1] - 1, price: last[4], at: last[0] } : null;
}
async function flowTick(env, config, dataMap, load, getJ2, send2, setConfig, now) {
  const hour = Math.floor(now / H);
  if (+config.flow_hour === hour) return 0;
  await setConfig(env, "flow_hour", String(hour));
  const { results } = await env.DB.prepare("SELECT endpoint, keys, channels FROM cripto_subs").all();
  // Interés abierto de todos los futuros USDT de Bitget, guardado cada hora para comparar.
  let oi = {};
  try {
    const t = await getJ2(VERCEL + "bitget-tickers");
    for (const x of t.data || []) { const v = Number(x.holdingAmount) * Number(x.markPrice || x.lastPr); if (v > 0) oi[x.symbol] = v; }
  } catch {}
  const snaps = parse(config.flow_oi, []).filter((s) => now - s.at < 5 * H);
  const prev = snaps.filter((s) => now - s.at >= 40 * 6e4).at(-1);
  if (Object.keys(oi).length) { snaps.push({ at: now, m: oi }); await setConfig(env, "flow_oi", JSON.stringify(snaps.slice(-5))); }
  const mineSyms = new Set();
  for (const s of results) for (const x of mineOf(s)) if (/^[A-Z0-9]{1,15}$/.test(x.sym)) mineSyms.add(x.sym + "USDT");
  const datas = new Map(dataMap);
  for (const sym of mineSyms) if (!datas.has(sym)) { try { datas.set(sym, await load(sym)); } catch {} }
  let sent = 0;
  // 1) Movimientos bruscos: volumen de la hora muy por encima del promedio y suba fuerte del interés abierto.
  const quiet = Object.fromEntries(Object.entries(parse(config.flow_sent, {})).filter(([, t]) => t > now));
  const day = new Date(now).toISOString().slice(0, 10), count = parse(config.flow_day, {});
  const hits = [];
  for (const [sym, data] of datas) {
    if (quiet[sym]) continue;
    const v = volSpike(data, now), o0 = prev?.m?.[sym], o1 = oi[sym];
    if (!v || !o0 || !o1) continue;
    const doi = o1 / o0 - 1, mine = mineSyms.has(sym);
    if ((v.ratio >= FLOW.volTop && doi >= FLOW.oiTop) || (mine && v.ratio >= FLOW.volMine && doi >= FLOW.oiMine)) hits.push({ sym, v, doi, mine, w: v.ratio * doi + (mine ? 100 : 0) });
  }
  hits.sort((a, b) => b.w - a.w);
  let left = FLOW.maxDay - (count.day === day ? count.n : 0);
  for (const x of hits) {
    if (left <= 0) break;
    left--; quiet[x.sym] = now + FLOW.quiet;
    const dir = x.v.move >= 0 ? "subi\xF3" : "baj\xF3";
    const msg = {
      title: `\u{1F6A8} Movimiento brusco \xB7 ${x.sym}`,
      body: `Volumen de la \xFAltima hora ${x.v.ratio.toFixed(1).replace(".", ",")} veces el promedio y el inter\xE9s abierto ${pct(x.doi)} en 1 h. El precio ${dir} ${pct(Math.abs(x.v.move)).slice(1)} en la hora (${num(x.v.price)}). Puede venir un movimiento fuerte${x.mine ? ": est\xE1 en tus monedas, revis\xE1 tu stop" : ""}.`,
      url: "./?" + new URLSearchParams({ par: x.sym, mercado: MARKET }) + "#trading-latino", priority: true
    };
    for (const s of results) if (onFlow(s) && (await send2(env, config, s, msg)) === "ok") sent++;
  }
  await setConfig(env, "flow_sent", JSON.stringify(quiet));
  await setConfig(env, "flow_day", JSON.stringify({ day, n: FLOW.maxDay - left }));
  // 2) Mis monedas: lectura de la próxima hora; avisa si es fuerte o va contra la posición marcada.
  const reads = {};
  for (const sym of mineSyms) {
    const data = datas.get(sym);
    if (!data) continue;
    try { reads[sym] = Monedas.read(await framesFor(data, sym, getJ2, now)); } catch {}
  }
  for (const s of results) for (const x of mineOf(s)) {
    const r = reads[x.sym + "USDT"], pos = Math.sign(+x.pos || 0);
    if (!r) continue;
    const against = pos && r.level * pos < 0;
    if (!against && Math.abs(r.level) < 2) continue;
    const L = Monedas.LEVELS.find((l) => l.id === r.level), arrow = (k) => { const p = r.parts[k]; return !p ? "\u2014" : p.s >= 0.35 ? "\u25B2" : p.s <= -0.35 ? "\u25BC" : "\u25C6"; };
    const msg = {
      title: `${x.sym} \xB7 ${L.name} (pr\xF3xima hora)${against ? " \xB7 en contra de tu " + (pos > 0 ? "long" : "short") : ""}`,
      body: `Precio ${num(r.price)}. 1 h ${arrow("1h")} \xB7 4 h ${arrow("4h")} \xB7 Diario ${arrow("1d")} \xB7 Semanal ${arrow("1w")}. Rango probable ${num(+(r.price - r.atr).toPrecision(6))} a ${num(+(r.price + r.atr).toPrecision(6))}.${against ? " Revis\xE1 tu stop." : ""} Lectura orientativa.`,
      url: "./#monedas", priority: !!against
    };
    if ((await send2(env, config, s, msg)) === "ok") sent++;
  }
  return sent;
}

// Suelos: aviso cuando una moneda del top 50 pierde su mínimo de 12 meses (cada 5 min).
var SUELOS_URL = "https://raw.githubusercontent.com/pachebelle100501-alt/facundo-pacheco/claude/beautiful-wozniak-gpmvda/apps/alertas-cripto/suelos-data.json";
var onSuelos = (s) => { const c = parse(s.channels, null); return !c || c.suelos !== false; };
async function suelosTick(env, config, getJ2, send2, setConfig) {
  const d = new Date(), today = d.toISOString().slice(0, 10);
  if (d.getUTCMinutes() % 5 !== 2) return 0;
  let top = parse(config.suelos_top, null);
  if (!top || top.day !== today) {
    const j = await getJ2(SUELOS_URL), i = Object.fromEntries(j.cols.map((c, k) => [c, k]));
    top = { day: today, rows: j.filas.slice(0, 50).map((f) => ({ m: f[i.moneda], min: +f[i.min365], f: f[i.fecha_min365] })) };
    await setConfig(env, "suelos_top", JSON.stringify(top));
  }
  const px = {};
  // Binance bloquea a Cloudflare (403): MEXC primero, Binance de respaldo. Mismo formato [{symbol, price}].
  let tk;
  try { tk = await getJ2("https://api.mexc.com/api/v3/ticker/price"); } catch { tk = await getJ2("https://data-api.binance.vision/api/v3/ticker/price"); }
  for (const t of tk) if (t.symbol.endsWith("USDT")) px[t.symbol.slice(0, -4)] = +t.price;
  const sent = parse(config.suelos_sent, {}), next = {}, rotas = [];
  for (const r of top.rows) {
    if (sent[r.m] === r.min) next[r.m] = r.min;
    const p = px[r.m];
    if (p > r.min * 0.5 && r.min > 0 && p < r.min * 0.995 && sent[r.m] !== r.min) { rotas.push({ ...r, p }); next[r.m] = r.min; }
  }
  if (JSON.stringify(next) !== JSON.stringify(sent)) await setConfig(env, "suelos_sent", JSON.stringify(next));
  if (!rotas.length) return 0;
  const { results } = await env.DB.prepare("SELECT endpoint, keys, channels FROM cripto_subs").all();
  const caida = (r) => ((r.p / r.min - 1) * 100).toLocaleString("es-AR", { maximumFractionDigits: 1 }) + " %";
  const msg = rotas.length === 1
    ? { title: `Suelos \xB7 ${rotas[0].m} perdi\xF3 su m\xEDnimo`, body: `${rotas[0].m} cotiza ${num(rotas[0].p)}, ${caida(rotas[0]).replace("-", "")} debajo de su m\xEDnimo de 12 meses (${num(rotas[0].min)}, ${rotas[0].f}). El suelo no est\xE1 confirmado: revis\xE1 la pesta\xF1a Suelos.`, url: "./#suelos" }
    : { title: `Suelos \xB7 ${rotas.length} monedas perdieron su m\xEDnimo`, body: rotas.map((r) => `${r.m} ${caida(r)}`).join(" \xB7 ") + ". Debajo de su m\xEDnimo de 12 meses: revis\xE1 la pesta\xF1a Suelos.", url: "./#suelos" };
  let n = 0;
  for (const s of results.filter(onSuelos)) if (await send2(env, config, s, msg) === "ok") n++;
  return n;
}

// worker.js
var __defProp2 = Object.defineProperty;
var __name2 = /* @__PURE__ */ __name((target, value) => __defProp2(target, "name", { value, configurable: true }), "__name");
var CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info, x-cron",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
};
var json = /* @__PURE__ */ __name2((d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...CORS, "Content-Type": "application/json" } }), "json");
var te = new TextEncoder();
var b64u = /* @__PURE__ */ __name2((buf) => {
  const b = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}, "b64u");
var unb64u = /* @__PURE__ */ __name2((s) => {
  s = String(s).replace(/-/g, "+").replace(/_/g, "/");
  s += "=".repeat((4 - s.length % 4) % 4);
  const r = atob(s);
  const o = new Uint8Array(r.length);
  for (let i = 0; i < r.length; i++) o[i] = r.charCodeAt(i);
  return o;
}, "unb64u");
var cat = /* @__PURE__ */ __name2((...a) => {
  const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0));
  let p = 0;
  for (const x of a) {
    o.set(x, p);
    p += x.length;
  }
  return o;
}, "cat");
var P = /* @__PURE__ */ __name2((s, d) => {
  try {
    return typeof s === "string" ? JSON.parse(s) : s ?? d;
  } catch {
    return d;
  }
}, "P");
var SUB = 0;
var DIAG = {};
var note = /* @__PURE__ */ __name2((u, st) => {
  const h = new URL(u).host + " " + st;
  DIAG[h] = (DIAG[h] || 0) + 1;
}, "note");
async function getJ(u) {
  if (SUB >= 44) throw new Error("budget");
  SUB++;
  let r;
  try {
    r = await fetch(u, { headers: { accept: "application/json", "user-agent": "alertas-cripto" } });
  } catch (e) {
    note(u, "neterr");
    throw e;
  }
  note(u, r.status);
  if (!r.ok) throw new Error(u + " " + r.status);
  return r.json();
}
__name(getJ, "getJ");
__name2(getJ, "getJ");
async function cfg(env) {
  const { results } = await env.DB.prepare("SELECT k, v FROM cripto_config").all();
  return Object.fromEntries(results.map((x) => [x.k, x.v]));
}
__name(cfg, "cfg");
__name2(cfg, "cfg");
var setCfg = /* @__PURE__ */ __name2((env, k, v) => env.DB.prepare("INSERT INTO cripto_config (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(k, v).run(), "setCfg");
var VAPID_KEY = null;
async function vapidKey(c) {
  if (VAPID_KEY) return VAPID_KEY;
  const pub = unb64u(c.vapid_public);
  VAPID_KEY = await crypto.subtle.importKey(
    "jwk",
    { kty: "EC", crv: "P-256", d: c.vapid_private, x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), ext: true },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );
  return VAPID_KEY;
}
__name(vapidKey, "vapidKey");
__name2(vapidKey, "vapidKey");
async function vapidAuth(c, endpoint) {
  const aud = new URL(endpoint).origin;
  const h = b64u(te.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const p = b64u(te.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1e3) + 12 * 3600, sub: "mailto:alertas@example.com" })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, await vapidKey(c), te.encode(h + "." + p));
  return `vapid t=${h}.${p}.${b64u(sig)}, k=${c.vapid_public}`;
}
__name(vapidAuth, "vapidAuth");
__name2(vapidAuth, "vapidAuth");
async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
}
__name(hkdf, "hkdf");
__name2(hkdf, "hkdf");
async function encrypt(payload, p256dh, auth) {
  const ua = unb64u(p256dh), secret = unb64u(auth);
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const as = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, eph.privateKey, 256));
  const ikm = await hkdf(secret, shared, cat(te.encode("WebPush: info\0"), ua, as), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(te.encode(payload), new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]);
  return cat(salt, rs, new Uint8Array([as.length]), as, ct);
}
__name(encrypt, "encrypt");
__name2(encrypt, "encrypt");
async function send(env, c, r, msg) {
  if (SUB >= 49) return "err";
  try {
    const keys = P(r.keys, {});
    const body = await encrypt(JSON.stringify(msg), keys.p256dh, keys.auth);
    SUB++;
    const res = await fetch(r.endpoint, {
      method: "POST",
      headers: { Authorization: await vapidAuth(c, r.endpoint), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "3600", Urgency: "high" },
      body
    });
    if (res.status === 404 || res.status === 410) {
      await env.DB.prepare("DELETE FROM cripto_subs WHERE endpoint = ?1").bind(r.endpoint).run();
      return "gone";
    }
    if (!res.ok) {
      console.error("push", res.status, await res.text().catch(() => ""));
      return "err";
    }
    return "ok";
  } catch (e) {
    console.error("push", e);
    return "err";
  }
}
__name(send, "send");
__name2(send, "send");
var STABLE = /* @__PURE__ */ new Set(["USDT", "USDC", "DAI", "FDUSD", "TUSD", "USDE", "USDS", "PYUSD", "USDD", "BUSD", "USD1", "USDX", "FRAX", "USDTB", "BSC-USD", "USDF", "RLUSD", "USDG", "EURC", "XAUT", "PAXG", "WBTC", "WETH", "STETH", "WSTETH", "WEETH", "CBBTC", "WBETH", "RETH", "LBTC", "SOLVBTC", "BNSOL", "JITOSOL", "METH", "EZETH", "RSETH", "SUSDE", "SUSDS", "BUIDL", "USYC"]);
function rsi14(closes) {
  if (closes.length < 16) return null;
  let g = 0, l = 0;
  for (let i = 1; i <= 14; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) g += d;
    else l -= d;
  }
  g /= 14;
  l /= 14;
  for (let i = 15; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    g = (g * 13 + Math.max(d, 0)) / 14;
    l = (l * 13 + Math.max(-d, 0)) / 14;
  }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}
__name(rsi14, "rsi14");
__name2(rsi14, "rsi14");
var fmt = /* @__PURE__ */ __name2((v) => "$" + v.toLocaleString("es-AR", { maximumFractionDigits: v >= 1e3 ? 0 : v >= 1 ? 2 : 6 }), "fmt");
var CHUNK = 6;
async function rsiRound(env, c) {
  let list = P(c.rsi_list, []);
  if (!list.length || Date.now() - (+c.rsi_list_at || 0) > 36e5) {
    try {
      const top = await getJ("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1");
      list = top.map((x) => ({ s: String(x.symbol).toUpperCase(), name: x.name, rank: x.market_cap_rank })).filter((x) => !STABLE.has(x.s));
      await setCfg(env, "rsi_list", JSON.stringify(list));
      await setCfg(env, "rsi_list_at", String(Date.now()));
    } catch (e) {
      if (!list.length) throw e;
    }
  }
  let pos = +c.rsi_pos || 0;
  if (pos >= list.length) pos = 0;
  const part = list.slice(pos, pos + CHUNK);
  await setCfg(env, "rsi_pos", String(pos + CHUNK >= list.length ? 0 : pos + CHUNK));
  const out = [];
  for (const x of part) {
    try {
      const closes = await dailyCloses(x.s);
      const v = closes && rsi14(closes);
      if (v != null) out.push({ ...x, rsi: v, price: closes[closes.length - 1] });
    } catch {
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  if (!out.length) return 0;
  const { results: prev } = await env.DB.prepare(`SELECT sym, zone FROM cripto_rsi WHERE sym IN (${out.map(() => "?").join(",")})`).bind(...out.map((x) => x.s)).all();
  const pz = Object.fromEntries(prev.map((x) => [x.sym, x.zone]));
  const now = (/* @__PURE__ */ new Date()).toISOString(), fires = [];
  const st = env.DB.prepare("INSERT INTO cripto_rsi (sym, name, rank, rsi, price, zone, updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7) ON CONFLICT(sym) DO UPDATE SET name=excluded.name, rank=excluded.rank, rsi=excluded.rsi, price=excluded.price, zone=excluded.zone, updated_at=excluded.updated_at");
  const batch = out.map((x) => {
    const zone = x.rsi < 20 ? "baja" : x.rsi > 70 ? "alta" : "media";
    if (zone !== "media" && pz[x.s] !== void 0 && pz[x.s] !== zone) fires.push({ ...x, zone });
    return st.bind(x.s, x.name, x.rank, Math.round(x.rsi * 10) / 10, x.price, zone, now);
  });
  batch.push(env.DB.prepare("DELETE FROM cripto_rsi WHERE updated_at < ?1").bind(new Date(Date.now() - 864e5).toISOString()));
  await env.DB.batch(batch);
  if (!fires.length) return 0;
  const { results: subs } = await env.DB.prepare("SELECT endpoint, keys FROM cripto_subs WHERE rsi = 1").all();
  let sent = 0;
  for (const f of fires) for (const s of subs) {
    const body = f.zone === "baja" ? `${f.s} (#${f.rank}) RSI diario spot ${f.rsi.toFixed(1)}, sobreventa: vigilar posible long. Revis\xE1 tendencia y contrato.` : `${f.s} (#${f.rank}) RSI diario spot ${f.rsi.toFixed(1)}, sobrecompra: vigilar posible short. Revis\xE1 tendencia y contrato.`;
    if (await send(env, c, s, { title: "RSI " + f.s, body }) === "ok") sent++;
  }
  return sent;
}
__name(rsiRound, "rsiRound");
__name2(rsiRound, "rsiRound");
var DOWN = {};
var isDown = /* @__PURE__ */ __name2((p) => Date.now() < (DOWN[p] || 0), "isDown");
function failed(p, e) {
  const m = / (\d{3})$/.exec(e?.message || "");
  const st = m ? +m[1] : 0;
  if (st === 403 || st === 451 || st === 418) DOWN[p] = Date.now() + 6 * 36e5;
  else if (st === 429) DOWN[p] = Date.now() + 3 * 6e4;
  return st;
}
__name(failed, "failed");
__name2(failed, "failed");
var PRICE_SOURCES = [
  ["binance", async (need) => {
    const bs = need.filter((c) => c.b).map((c) => c.b);
    if (!bs.length) return {};
    const d = await getJ("https://data-api.binance.vision/api/v3/ticker/price?symbols=" + encodeURIComponent(JSON.stringify(bs)));
    const m = {};
    for (const x of d) m[x.symbol] = +x.price;
    return m;
  }],
  ["mexc", async () => {
    const d = await getJ("https://api.mexc.com/api/v3/ticker/price");
    const m = {};
    for (const x of d) m[x.symbol] = +x.price;
    return m;
  }],
  ["okx", async () => {
    const d = await getJ("https://www.okx.com/api/v5/market/tickers?instType=SPOT");
    const m = {};
    for (const x of d.data || []) if (x.instId.endsWith("-USDT")) m[x.instId.replace("-", "")] = +x.last;
    return m;
  }],
  ["coinbase", async (need) => {
    const m = {};
    for (const c of need.slice(0, 8)) {
      try {
        const d = await getJ(`https://api.exchange.coinbase.com/products/${encodeURIComponent(c.t)}-USD/ticker`);
        if (d.price) m[c.b || c.t + "USDT"] = +d.price;
      } catch (e) {
        if ([403, 451, 429].includes(failed("coinbase", e))) break;
      }
    }
    return m;
  }]
];
async function prices(coins) {
  const Pr = {};
  const key = /* @__PURE__ */ __name2((c) => c.b || c.t + "USDT", "key");
  for (const [name, fn] of PRICE_SOURCES) {
    const need = coins.filter((c) => Pr[c.t] == null);
    if (!need.length) break;
    if (isDown(name) || SUB >= 40) continue;
    try {
      const m = await fn(need);
      for (const c of need) if (m[key(c)] > 0) Pr[c.t] = m[key(c)];
    } catch (e) {
      failed(name, e);
    }
  }
  const rest = coins.filter((c) => c.g && Pr[c.t] == null);
  if (rest.length && !isDown("coingecko")) {
    try {
      const ids = [...new Set(rest.map((c) => c.g))].join(",");
      const d = await getJ("https://api.coingecko.com/api/v3/simple/price?vs_currencies=usd&ids=" + encodeURIComponent(ids));
      for (const c of rest) if (d[c.g]?.usd != null) Pr[c.t] = d[c.g].usd;
    } catch (e) {
      failed("coingecko", e);
    }
  }
  return Pr;
}
__name(prices, "prices");
__name2(prices, "prices");
var KLINE_SOURCES = [
  ["binance", async (s) => (await getJ(`https://data-api.binance.vision/api/v3/klines?symbol=${s}USDT&interval=1d&limit=150`)).map((r) => +r[4])],
  ["mexc", async (s) => (await getJ(`https://api.mexc.com/api/v3/klines?symbol=${s}USDT&interval=1d&limit=150`)).map((r) => +r[4])],
  ["okx", async (s) => ((await getJ(`https://www.okx.com/api/v5/market/candles?instId=${encodeURIComponent(s)}-USDT&bar=1Dutc&limit=150`)).data || []).map((r) => +r[4]).reverse()],
  ["coinbase", async (s) => (await getJ(`https://api.exchange.coinbase.com/products/${encodeURIComponent(s)}-USD/candles?granularity=86400`)).slice(0, 150).map((r) => +r[4]).reverse()]
];
async function dailyCloses(sym) {
  for (const [name, fn] of KLINE_SOURCES) {
    if (isDown(name) || SUB >= 40) continue;
    try {
      const cl = await fn(sym);
      if (cl.length >= 16) return cl;
    } catch (e) {
      failed(name, e);
    }
  }
  return null;
}
__name(dailyCloses, "dailyCloses");
__name2(dailyCloses, "dailyCloses");
async function round(env, c) {
  const { results } = await env.DB.prepare("SELECT * FROM cripto_subs").all();
  if (!results.length) return 0;
  const rows = results.map((r) => ({ ...r, coins: P(r.coins, []), alerts: P(r.alerts, []), dirs: P(r.dirs, {}), fired: P(r.fired, {}) }));
  const all = [];
  for (const r of rows) for (const x of r.coins) if (!all.some((y) => y.t === x.t)) all.push(x);
  const Pr = await prices(all);
  let sent = 0;
  for (const r of rows) {
    let changed = false;
    for (const a of r.alerts) {
      const p = Pr[a.c], v = a.v ?? 0, k = a.id + ":" + v;
      if (p == null) continue;
      if (!r.dirs[k]) {
        r.dirs[k] = a.p < p ? "abajo" : "arriba";
        changed = true;
        continue;
      }
      if (a.on === false || r.fired[a.id] === v) continue;
      const d = r.dirs[k];
      if (d === "abajo" && p <= a.p || d === "arriba" && p >= a.p) {
        r.fired[a.id] = v;
        changed = true;
        const body = `${a.c} lleg\xF3 a ${fmt(a.p)} (${a.n || "alerta"}). Ahora ${fmt(p)}.`;
        const res = await send(env, c, r, { title: "Alerta " + a.c, body, id: a.id, v });
        if (res === "ok") sent++;
        else if (res === "gone") {
          changed = false;
          break;
        } else delete r.fired[a.id];
      }
    }
    if (changed) await env.DB.prepare("UPDATE cripto_subs SET dirs = ?1, fired = ?2 WHERE endpoint = ?3").bind(JSON.stringify(r.dirs), JSON.stringify(r.fired), r.endpoint).run();
  }
  return sent;
}
__name(round, "round");
__name2(round, "round");
async function check(env) {
  SUB = 0;
  DIAG = {};
  const c = await cfg(env), errs = [];
  DOWN = P(c.prov_down, {});
  let sent = 0;
  try {
    sent += await guardianTick(env, getJ, async (sub, message2) => {
      if (SUB >= 49) return "err";
      try {
        const { p256dh, auth } = sub.keys;
        const body = await encrypt(JSON.stringify(message2), p256dh, auth);
        SUB++;
        const res = await fetch(sub.endpoint, {
          method: "POST",
          redirect: "manual",
          headers: {
            Authorization: await vapidAuth(c, sub.endpoint),
            "Content-Encoding": "aes128gcm",
            "Content-Type": "application/octet-stream",
            TTL: "180",
            Urgency: "high"
          },
          body
        });
        return res.ok ? "ok" : "err";
      } catch {
        return "err";
      }
    });
  } catch (e) {
    errs.push("guardian: " + String(e.message || e).slice(0, 160));
  }
  try {
    sent += await rsiRound(env, c);
  } catch (e) {
    errs.push("rsi: " + String(e.message || e).slice(0, 160));
  }
  try {
    sent += await latinoTick(env, c, getJ, send, setCfg);
  } catch (e) {
    errs.push("latino: " + String(e.message || e).slice(0, 120));
  }
  try {
    sent += await estrategiasTick(env, c, getJ, send, setCfg);
  } catch (e) {
    errs.push("estrategias: " + String(e.message || e).slice(0, 120));
  }
  try {
    sent += await suelosTick(env, c, getJ, send, setCfg);
  } catch (e) {
    errs.push("suelos: " + String(e.message || e).slice(0, 120));
  }
  try {
    sent += await opportunityTick(env, c, getJ, send, setCfg);
  } catch (e) {
    errs.push("oportunidades: " + String(e.message || e).slice(0, 120));
  }
  for (let i = 0; i < 3; i++) {
    try {
      sent += await round(env, c);
    } catch (e) {
      errs.push("round: " + String(e.message || e).slice(0, 160));
    }
    if (i < 2) await new Promise((r) => setTimeout(r, 2e4));
  }
  await setCfg(env, "prov_down", JSON.stringify(DOWN));
  await setCfg(env, "diag", JSON.stringify({ at: (/* @__PURE__ */ new Date()).toISOString(), sent, sub: SUB, down: Object.keys(DOWN).filter(isDown), hosts: DIAG, errs }));
  return sent;
}
__name(check, "check");
__name2(check, "check");
async function api(req, env) {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (new URL(req.url).pathname === "/guardian/pair") {
    const respond = /* @__PURE__ */ __name((data, status = 200) => new Response(JSON.stringify(data), {
      status,
      headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" }
    }), "respond");
    if (req.method !== "POST") return respond({ error: "M\xE9todo inv\xE1lido" }, 405);
    try {
      const text = await req.text();
      if (text.length > 512) return respond({ error: "C\xF3digo inv\xE1lido" }, 400);
      const { code } = JSON.parse(text);
      if (typeof code !== "string" || !/^[0-9a-f]{32}$/.test(code)) return respond({ error: "C\xF3digo inv\xE1lido" }, 400);
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
      const hash = Array.from(new Uint8Array(digest), (b2) => b2.toString(16).padStart(2, "0")).join("");
      const row = await env.DB.prepare("DELETE FROM cripto_guardian_pair WHERE hash = ?1 AND expires > ?2 RETURNING hash").bind(hash, Date.now()).first();
      if (!row) return respond({ error: "C\xF3digo vencido o ya utilizado" }, 401);
      return respond({ token: env.GUARDIAN_TOKEN });
    } catch {
      return respond({ error: "No se pudo activar el Guardi\xE1n" }, 503);
    }
  }
  if (new URL(req.url).pathname === "/guardian/bitget") {
    const privateJson = /* @__PURE__ */ __name((data, status = 200) => new Response(JSON.stringify(data), {
      status,
      headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" }
    }), "privateJson");
    try {
      return await bitgetImport(req, env, privateJson, authorized);
    } catch {
      return privateJson({ error: "No se pudo preparar la consulta a Bitget." }, 503);
    }
  }
  if (new URL(req.url).pathname === "/guardian") {
    const privateJson = /* @__PURE__ */ __name((data, status = 200) => new Response(JSON.stringify(data), {
      status,
      headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" }
    }), "privateJson");
    try {
      return await guardianApi(req, env, privateJson);
    } catch {
      return privateJson({ error: "Guardi\xE1n no disponible" }, 503);
    }
  }
  if (new URL(req.url).pathname === "/latino/log" && req.method === "GET") {
    try {
      return await logApi(env, json);
    } catch (e) {
      console.error(e);
      return json({ error: "Historial no disponible" }, 503);
    }
  }
  if (req.method !== "POST") return json({ ok: true, app: "alertas-cripto" });
  const b = await req.json().catch(() => ({}));
  try {
    const c = await cfg(env);
    if (b.action === "vapid") return json({ key: c.vapid_public });
    if (b.action === "rsi") {
      const { results } = await env.DB.prepare("SELECT sym, name, rank, rsi, price, zone, updated_at FROM cripto_rsi WHERE zone <> 'media' ORDER BY rsi").all();
      return json({ list: results });
    }
    if (b.action === "sync") {
      const s = b.sub;
      if (!s?.endpoint || !s?.keys?.p256dh || !s?.keys?.auth) return json({ error: "sub" }, 400);
      const coins = (b.coins || []).slice(0, 100).map((x) => ({ t: String(x.t), g: x.g || "", b: x.b || "" }));
      const alerts = (b.alerts || []).slice(0, 500).map((a) => ({ id: String(a.id), c: String(a.c), p: +a.p, n: String(a.n || "").slice(0, 120), on: a.on !== false, v: +a.v || 0 }));
      const old = await env.DB.prepare("SELECT dirs, fired FROM cripto_subs WHERE endpoint = ?1").bind(s.endpoint).first();
      const od = P(old?.dirs, {}), of = P(old?.fired, {});
      const fired = {}, dirs = {};
      for (const a of alerts) {
        const k = a.id + ":" + a.v;
        if (of[a.id] === a.v) fired[a.id] = a.v;
        const f = (b.alerts || []).find((x) => x.id === a.id);
        if (f?.f) fired[a.id] = a.v;
        if (od[k]) dirs[k] = od[k];
        else if (f?.dir) dirs[k] = f.dir;
      }
      await env.DB.prepare(`INSERT INTO cripto_subs (endpoint, keys, coins, alerts, dirs, fired, rsi, updated_at, channels) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)
        ON CONFLICT(endpoint) DO UPDATE SET keys=excluded.keys, coins=excluded.coins, alerts=excluded.alerts, dirs=excluded.dirs, fired=excluded.fired, rsi=excluded.rsi, updated_at=excluded.updated_at, channels=excluded.channels`).bind(
        s.endpoint,
        JSON.stringify({ p256dh: s.keys.p256dh, auth: s.keys.auth }),
        JSON.stringify(coins),
        JSON.stringify(alerts),
        JSON.stringify(dirs),
        JSON.stringify(fired),
        b.rsi ? 1 : 0,
        (/* @__PURE__ */ new Date()).toISOString(),
        b.channels && typeof b.channels === "object" ? JSON.stringify({ latino: b.channels.latino !== false, bitlobo: !!b.channels.bitlobo, estrategias: !!b.channels.estrategias, flujo: b.channels.flujo !== false, suelos: b.channels.suelos !== false, monedas: (Array.isArray(b.channels.monedas) ? b.channels.monedas : []).slice(0, 20).map((x) => ({ sym: String(x?.sym || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 15), pos: Math.sign(+x?.pos || 0) })).filter((x) => x.sym) }) : null
      ).run();
      return json({ fired });
    }
    if (b.action === "unsub") {
      await env.DB.prepare("DELETE FROM cripto_subs WHERE endpoint = ?1").bind(String(b.endpoint || "")).run();
      return json({ ok: true });
    }
    if (b.action === "test") {
      if (!c.cron_secret || req.headers.get("x-cron") !== c.cron_secret) return json({ error: "no" }, 401);
      SUB = 0;
      const { results } = await env.DB.prepare("SELECT endpoint, keys FROM cripto_subs").all();
      const out = [];
      for (const s of results) out.push(await send(env, c, s, { title: "Alertas cripto", body: "Prueba: toc\xE1 este aviso para abrir Trading Latino con BTC en futuros.", url: "./?par=BTCUSDT&mercado=USDT-FUTURES#trading-latino" }));
      return json({ out });
    }
    return json({ error: "action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "server" }, 500);
  }
}
__name(api, "api");
__name2(api, "api");
var worker_default = {
  fetch: /* @__PURE__ */ __name2((req, env) => api(req, env), "fetch"),
  scheduled: /* @__PURE__ */ __name2((ev, env, ctx) => {
    ctx.waitUntil(check(env));
  }, "scheduled")
};
export {
  worker_default as default,
  encrypt
};
//# sourceMappingURL=worker.js.map
