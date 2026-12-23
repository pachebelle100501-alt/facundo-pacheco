c=open('/tmp/worker_base.js').read()
fa=open('/tmp/build/frag_a.js').read(); fr=open('/tmp/build/frag_routes.js').read(); fp=open('/tmp/build/frag_api.js').read()
def rep(old,new,cnt=1):
    global c
    assert c.count(old)==cnt,(old,c.count(old))
    c=c.replace(old,new)
rep('var worker_default = { async fetch(req, env) {', fa+'var worker_default = { async fetch(req, env) {')
rep('const u = new URL(req.url), P = u.pathname, M = req.method;\n','const u = new URL(req.url), P = u.pathname, M = req.method;\n'+fr)
rep('    const D = await db(env);\n    if (P === "/crm/api/datos") {','    const D = await db(env);\n'+fp+'    if (P === "/crm/api/datos") {')
# nuevoLead: usar vendedor ya elegido y avisar
old='''  const v = await turno(D), numero = waNum(v.numero);'''
rep(old,'''  const v = b.__v || await turno(D), numero = waNum(v.numero);''')
old='''clip(b.codigo, 40), clip(b.texto, 200)).run();
  return numero;'''
rep(old,'''clip(b.codigo, 40), clip(b.texto, 200)).run();
  try { await pshAvisar(D, clip(v.nombre, 40), pshAviso(b, clip(v.nombre, 40))); } catch (e) { console.error("aviso", e); }
  return numero;''')
# panel
i=c.index('var PANEL = `'); j=c.index('</body>',i)
c=c[:j]+'${PSH_UI}'+c[j:]
open('/tmp/build/worker_new.js','w').write(c)
print(len(c))
# cookie de sesión atada a un secreto aleatorio guardado en D1
rep('return hex(await crypto.subtle.digest("SHA-256", enc.encode("crm|" + AUTH.hash)));','return hex(await crypto.subtle.digest("SHA-256", enc.encode("crm|" + AUTH.hash + "|" + PSH_SES)));')
rep('var worker_default = { async fetch(req, env) {','''var PSH_SES = "";
async function pshSes(D) {
  if (PSH_SES) return;
  await D.prepare("INSERT OR IGNORE INTO ajustes(k,v) VALUES('sesion',?)").bind(hex(crypto.getRandomValues(new Uint8Array(32)))).run();
  PSH_SES = (await D.prepare("SELECT v FROM ajustes WHERE k='sesion'").first()).v;
}
var worker_default = { async fetch(req, env) {''')
rep('M = req.method;\n','M = req.method;\n  if (P.startsWith("/crm")) await pshSes(await db(env));\n')
open('/tmp/build/worker_new.js','w').write(c)

# cambio de clave: la nueva sal+hash queda en D1 (ajustes 'clave'); el valor del código deja de valer
rep('if (PSH_SES) return;\n','await pshClave(D);\n  if (PSH_SES) return;\n')
rep('var worker_default = { async fetch(req, env) {','''async function pshClave(D) {
  const r = await D.prepare("SELECT v FROM ajustes WHERE k='clave'").first();
  if (r) { try { const c = JSON.parse(r.v); if (c.salt && c.hash) { AUTH.salt = c.salt; AUTH.hash = c.hash; } } catch (e) {} }
}
var worker_default = { async fetch(req, env) {''')
rep('    if (P === "/crm/api/vapid")','''    if (P === "/crm/api/clave" && M === "POST") {
      const b = await req.json().catch(() => ({}));
      const n = typeof b.nueva === "string" ? b.nueva : "";
      if (typeof b.actual !== "string" || b.actual.length > 200 || await pb(b.actual) !== AUTH.hash) return J({ error: "La clave actual no coincide" }, 403);
      if (n.length < 12 || n.length > 200) return J({ error: "La clave nueva necesita al menos 12 caracteres" }, 400);
      AUTH.salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      AUTH.hash = await pb(n);
      await D.prepare("INSERT INTO ajustes(k,v) VALUES('clave',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(JSON.stringify(AUTH)).run();
      return J({ ok: true }, 200, { "Set-Cookie": "crm=" + await tok() + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000" });
    }
    if (P === "/crm/api/vapid")''')
rep("function pinta(vs){box.style.display=\"block\";box.innerHTML=\"Activar avisos de contactos nuevos:<br>\";","function clave(){var f=document.createElement(\"form\");f.style.cssText=\"margin-top:8px;display:flex;flex-direction:column;gap:5px\";f.innerHTML=\\'<input type=password name=a placeholder=\"Clave actual\" autocomplete=current-password><input type=password name=n placeholder=\"Clave nueva (12 o m\\u00e1s)\" autocomplete=new-password><button>Cambiar clave</button><span></span>\\';f.onsubmit=function(e){e.preventDefault();api(\"/crm/api/clave\",{actual:f.a.value,nueva:f.n.value}).then(function(j){f.querySelector(\"span\").textContent=j.ok?\"Clave cambiada\":j.error;if(j.ok){f.a.value=\"\";f.n.value=\"\"}})};return f}function pinta(vs){box.style.display=\"block\";box.innerHTML=\"Activar avisos de contactos nuevos:<br>\";")
rep("b.onclick=function(){act(n)};box.appendChild(b)})}","b.onclick=function(){act(n)};box.appendChild(b)});var c=document.createElement(\"button\");c.textContent=\"Cambiar clave\";c.style.cssText=\"display:block;margin-top:8px;background:none;border:0;color:#fff;text-decoration:underline\";c.onclick=function(){c.replaceWith(clave())};box.appendChild(c)}")
open('/tmp/build/worker_new.js','w').write(c)
