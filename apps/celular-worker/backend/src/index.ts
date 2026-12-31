// Cola de trabajos: Claude encola (POST /jobs), el celular reclama (POST /claim),
// sube resultado (PUT /jobs/:id/result) y cierra (POST /jobs/:id/complete).
interface Env { DB: D1Database; BUCKET: R2Bucket; API_TOKEN: string }

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json" } });

function authed(req: Request, env: Env) {
  const a = req.headers.get("authorization") ?? "";
  const t = a.startsWith("Bearer ") ? a.slice(7) : "";
  if (!env.API_TOKEN || t.length !== env.API_TOKEN.length) return false;
  let r = 0; for (let i = 0; i < t.length; i++) r |= t.charCodeAt(i) ^ env.API_TOKEN.charCodeAt(i);
  return r === 0;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const p = url.pathname;
    if (p === "/health") return json({ ok: true });
    if (!authed(req, env)) return json({ error: "unauthorized" }, 401);
    const now = Date.now();

    if (p === "/jobs" && req.method === "POST") {
      const b = (await req.json()) as { type?: string; params?: unknown };
      if (!b.type) return json({ error: "type requerido" }, 400);
      const id = crypto.randomUUID();
      await env.DB.prepare("INSERT INTO jobs (id,type,params,created_at,updated_at) VALUES (?,?,?,?,?)")
        .bind(id, b.type, JSON.stringify(b.params ?? {}), now, now).run();
      return json({ id }, 201);
    }
    if (p === "/jobs" && req.method === "GET") {
      const { results } = await env.DB.prepare("SELECT id,type,status,result_key,error,created_at,updated_at FROM jobs ORDER BY created_at DESC LIMIT 50").all();
      return json(results);
    }
    // Reclamo atómico: un trabajo en cola pasa a running.
    if (p === "/claim" && req.method === "POST") {
      const row = await env.DB.prepare(
        "UPDATE jobs SET status='running', updated_at=? WHERE id=(SELECT id FROM jobs WHERE status='queued' ORDER BY created_at LIMIT 1) RETURNING id,type,params"
      ).bind(now).first();
      return row ? json(row) : new Response(null, { status: 204 });
    }
    const m = p.match(/^\/jobs\/([\w-]+)(?:\/(result|complete|fail|download))?$/);
    if (m) {
      const [, id, action] = m;
      if (!action && req.method === "GET") {
        const row = await env.DB.prepare("SELECT * FROM jobs WHERE id=?").bind(id).first();
        return row ? json(row) : json({ error: "no existe" }, 404);
      }
      if (action === "result" && req.method === "PUT") {
        const key = `results/${id}`;
        await env.BUCKET.put(key, req.body, { httpMetadata: { contentType: req.headers.get("content-type") ?? "application/octet-stream" } });
        await env.DB.prepare("UPDATE jobs SET result_key=?, updated_at=? WHERE id=?").bind(key, now, id).run();
        return json({ key });
      }
      if (action === "complete" && req.method === "POST") {
        await env.DB.prepare("UPDATE jobs SET status='done', updated_at=? WHERE id=?").bind(now, id).run();
        return json({ ok: true });
      }
      if (action === "fail" && req.method === "POST") {
        const b = (await req.json().catch(() => ({}))) as { error?: string };
        await env.DB.prepare("UPDATE jobs SET status='failed', error=?, updated_at=? WHERE id=?").bind(b.error ?? "error", now, id).run();
        return json({ ok: true });
      }
      if (action === "download" && req.method === "GET") {
        const o = await env.BUCKET.get(`results/${id}`);
        return o ? new Response(o.body, { headers: { "content-type": o.httpMetadata?.contentType ?? "application/octet-stream" } }) : json({ error: "sin resultado" }, 404);
      }
    }
    return json({ error: "not found" }, 404);
  },
};
