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
