# Arma escenas-vN.json: mismo video, distinto gancho, orden, color y música
import json, copy
B = json.load(open('escenas.json')); S = {x['voz'][:-4]: x for x in B['escenas']}
AP = {'54': 0, '542': 4.45, '543': 5.75}
V = {
 'v1-papa-noel':  dict(g='Lo que encontramos en este baúl 🎁', o='54 542 543 55 56 562 563 564 565 57', tono='', m=0),
 'v2-precio':     dict(g='¿Un 0km a este precio? 😳', o='55 56 562 563 564 565 57', tono='saturate(1.12) contrast(1.04)', m=3),
 'v3-leiste-bien':dict(g='Nadie lo cree hasta que lo ve 👀', o='56 54 542 543 55 562 563 564 565 57', tono='sepia(0.12) saturate(1.1) hue-rotate(-5deg)', m=7),
 'v4-urgencia':   dict(g='Mirá esto antes del 24/12 ⏳', o='565 54 542 543 55 56 562 563 564 57', tono='hue-rotate(8deg) saturate(0.95) contrast(1.06)', m=11),
 'v5-regalos':    dict(g='3 regalos. ¿Cuál te llevás? 🎁', o='543 55 56 562 563 564 565 57', tono='brightness(1.05) contrast(1.08)', m=15),
 'v6-s10':        dict(g='Esto estaba en un baúl 😮', o='563 54 542 543 55 56 562 564 565 57', tono='sepia(0.08) contrast(1.1) saturate(1.05)', m=19),
}
for n, c in V.items():
    es = []
    for i, k in enumerate(c['o'].split()):
        e = copy.deepcopy(S[k])
        if k in AP: e['ap'] = AP[k]
        if i and e['tipo'] in ('regalo', 'foto', 'familia'): e['sello'] = True
        if i == 0:
            e['gancho'] = c['g']
            if k == '565': e.update(recorte=0.14, seg=3.6)
            if k == '563': e.update(recorte=0.74, seg=5.66, explota=1.12)
            if k == '543': e['pos'] = 'abajo'
            if k == '56': e['ganchoY'] = 1470
        es.append(e)
    out = dict(B, voz=f'voz-{n}.wav', tono=c['tono'] or None, musicaDesde=c['m'], escenas=es)
    json.dump(out, open(f'variantes/{n}.json', 'w'), ensure_ascii=False, indent=1)
    print(n, round(sum(e['seg'] for e in es), 2), 's')
