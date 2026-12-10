"""Genera index.html de subtítulos HyperFrames desde palabras.json.
uso: python3 generar.py <dir_proyecto> <palabras.json> <duracion_s> [fix=a:b,c:d] [skip=palabra,...]"""
import json, html, sys, re
d, pj, dur = sys.argv[1], sys.argv[2], float(sys.argv[3])
fix = dict(x.split(':') for x in (sys.argv[4][4:].split(',') if len(sys.argv) > 4 and sys.argv[4][4:] else []))
W = json.load(open(pj))
ws = [{'t': fix.get(w['w'], w['w']), 's': w['s'], 'e': w['e']} for w in W]
G, cur = [], []
for k, w in enumerate(ws):
    cur.append(w); nxt = ws[k + 1] if k + 1 < len(ws) else None
    if w['t'][-1] in '.,?' or len(cur) == 3 or not nxt or nxt['s'] - w['e'] >= 0.15: G.append(cur); cur = []
h, js, wid = [], [], 0
for gi, g in enumerate(G):
    st = max(0.15, g[0]['s'] - 0.05); nx = G[gi + 1][0]['s'] - 0.05 if gi + 1 < len(G) else 99
    en = min(g[-1]['e'] + 0.35, nx, dur - 0.05)
    sp = ''
    for w in g:
        sp += f'<span class="w" id="w{wid}"><span class="bg" id="b{wid}"></span><span class="tx">{html.escape(w["t"].upper())}</span></span> '
        js.append(f'word("#w{wid}","#b{wid}",{w["s"]},{w["e"]});'); wid += 1
    h.append(f'        <div class="grp" id="g{gi}">{sp.strip()}</div>')
    js.append(f'group("#g{gi}",{st:.2f},{en:.2f});')
t = open('sidra/index.html').read()
t = re.sub(r'data-duration="[\d.]+"', f'data-duration="{dur}"', t)
a = t.index('<div class="grp"'); a = t.rindex('\n', 0, a) + 1; b = t.index('      </div>\n    </div>\n    <script>')
t = t[:a] + '\n'.join(h) + '\n' + t[b:]
a = t.index('      word(') if '      word(' in t else t.index('group(')
a = t.rindex('\n', 0, t.index('group("#g0"') if 'group("#g0"' in t else a) + 1
b = t.index('      window.__timelines["main"] = tl;')
t = t[:a] + '\n'.join('      ' + x for x in js) + '\n' + t[b:]
open(f'{d}/index.html', 'w').write(t)
print(len(G), 'grupos:', ' | '.join(' '.join(w['t'] for w in g) for g in G))
