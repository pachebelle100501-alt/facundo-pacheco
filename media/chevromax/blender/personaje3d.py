"""Escena 3D con un personaje que habla, sincronizado con la voz (gratis, Blender).

Uso (desde la carpeta del proyecto, después de voz.py):
  blender -b -P blender/personaje3d.py -- guion.json [--borrador] [--motor eevee|cycles]
  # sin instalar Blender: pip install bpy  y  python3 blender/personaje3d.py guion.json --borrador
Deja public/fondo3d.mp4 (sin audio). Remotion le pone voz, títulos y subtítulos encima.

--borrador: mitad de resolución y pocas muestras, para revisar rápido.
Motor: eevee si la PC tiene placa de video (rápido); cycles sin placa (lento pero funciona siempre).
"""
import json, math, os, subprocess, sys
import bpy

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
ruta = next(a for a in argv if a.endswith('.json'))
borrador = '--borrador' in argv
motor = argv[argv.index('--motor') + 1] if '--motor' in argv else 'cycles'
g = json.load(open(ruta, encoding='utf-8'))
fps = g['fps']
palabras = g.get('palabras', [])
total = sum(e['segundos'] for e in g['escenas'])
frames = max(1, round(total * fps))
P = g.get('personaje', {})
COLOR_CUERPO = P.get('color', '#4cc9f0')

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = fps
sc.frame_start, sc.frame_end = 1, frames
esc = 0.5 if borrador else 1
sc.render.resolution_x, sc.render.resolution_y = int(g['ancho'] * esc), int(g['alto'] * esc)


def rgb(h, a=1.0):
    h = h.lstrip('#')
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    # Blender trabaja en color lineal: convertir para que el hex se vea igual que en pantalla
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb) + (a,)


def material(nombre, color, rugosidad=0.4, emision=0.0):
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = rgb(color)
    b.inputs['Roughness'].default_value = rugosidad
    if emision:
        b.inputs['Emission Color'].default_value = rgb(color)
        b.inputs['Emission Strength'].default_value = emision
    return m


def esfera(nombre, loc, escala, mat, padre=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, location=loc)
    o = bpy.context.object
    o.name, o.scale = nombre, escala
    bpy.ops.object.shade_smooth()
    o.data.materials.append(mat)
    if padre:
        o.parent = padre
        o.matrix_parent_inverse = padre.matrix_world.inverted()
    return o


# --- Personaje: cuerpo redondo, ojos grandes, boca, brazos ---
piel = material('piel', COLOR_CUERPO, 0.35)
blanco, negro = material('blanco', '#ffffff', 0.2), material('negro', '#111111', 0.1)
boca_mat = material('boca', '#5a1220', 0.5)
cuerpo = esfera('cuerpo', (0, 0, 1.2), (1.0, 0.9, 1.15), piel)
ojos = []
for x in (-0.38, 0.38):
    ojo = esfera('ojo', (x, -0.78, 1.55), (0.27, 0.12, 0.3), blanco, cuerpo)
    esfera('pupila', (x * 0.95, -0.9, 1.52), (0.12, 0.06, 0.14), negro, ojo)
    ojos.append(ojo)
boca = esfera('boca', (0, -0.86, 0.95), (0.28, 0.08, 0.05), boca_mat, cuerpo)
brazos = []
for lado in (-1, 1):
    bpy.ops.mesh.primitive_cylinder_add(radius=0.12, depth=0.9, location=(lado * 1.05, 0, 1.0), rotation=(0, lado * 0.5, 0))
    b = bpy.context.object
    bpy.ops.object.shade_smooth()
    b.data.materials.append(piel)
    b.parent = cuerpo
    b.matrix_parent_inverse = cuerpo.matrix_world.inverted()
    brazos.append((b, lado))

# --- Piso y fondo con el color de cada escena ---
bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
piso = bpy.context.object
piso_mat = material('piso', g['escenas'][0]['fondo'], 0.6)
piso.data.materials.append(piso_mat)
mundo = bpy.data.worlds.new('mundo')
sc.world = mundo
mundo.use_nodes = True
fondo_nodo = mundo.node_tree.nodes['Background']

# --- Luces y cámara ---
for loc, energia, color in [((-3, -4, 5), 900, '#fff4e0'), ((4, -2, 3), 400, '#bde0fe'), ((0, 4, 4), 600, '#ffffff')]:
    bpy.ops.object.light_add(type='AREA', location=loc)
    l = bpy.context.object
    l.data.energy, l.data.size, l.data.color = energia, 3, rgb(color)[:3]
    l.rotation_euler = (math.atan2(math.hypot(loc[0], loc[1]), loc[2]), 0, math.atan2(loc[0], -loc[1]))
bpy.ops.object.camera_add(location=(0, -7.5, 0.75), rotation=(math.radians(92), 0, 0))
cam = bpy.context.object
cam.data.lens = 42
sc.camera = cam

# --- Animación por escena: color de fondo, entrada, empuje de cámara ---
f0 = 1
for e in g['escenas']:
    dur = max(1, round(e['segundos'] * fps))
    for f, c in ((f0, e['fondo']), (f0 + dur - 1, e['fondo'])):
        fondo_nodo.inputs['Color'].default_value = rgb(e['fondo'])
        fondo_nodo.inputs['Color'].keyframe_insert('default_value', frame=f)
        piso_mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = rgb(e['fondo'])
        piso_mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].keyframe_insert('default_value', frame=f)
    cam.location = (0, -7.5, 0.75); cam.keyframe_insert('location', frame=f0)
    cam.location = (0, -6.6, 0.8); cam.keyframe_insert('location', frame=f0 + dur - 1)
    cuerpo.scale = (1.15, 1.0, 0.95); cuerpo.keyframe_insert('scale', frame=f0)       # aplastado al entrar
    cuerpo.scale = (1.0, 0.9, 1.15); cuerpo.keyframe_insert('scale', frame=f0 + 6)
    f0 += dur

# --- Rebote suave continuo y parpadeo cada ~3 s ---
for f in range(1, frames + 1, 4):
    cuerpo.location = (0, 0, 1.2 + 0.06 * math.sin(f / fps * 2 * math.pi * 0.8))
    cuerpo.rotation_euler = (0, 0.05 * math.sin(f / fps * 2 * math.pi * 0.4), 0)
    cuerpo.keyframe_insert('location', frame=f); cuerpo.keyframe_insert('rotation_euler', frame=f)
for f in range(int(fps * 1.5), frames, int(fps * 3)):
    for o in ojos:
        for df, z in ((0, 0.3), (2, 0.03), (4, 0.3)):
            o.scale = (0.27, 0.12, z); o.keyframe_insert('scale', frame=f + df)

# --- Boca y brazos sincronizados con cada palabra ---
boca.scale = (0.28, 0.08, 0.05); boca.keyframe_insert('scale', frame=1)
for k, p in enumerate(palabras):
    fi, ff = 1 + round(p['i'] * fps), 1 + round(p['f'] * fps)
    abre = 0.12 + 0.06 * (len(p['p']) % 3)
    boca.scale = (0.28, 0.08, 0.05); boca.keyframe_insert('scale', frame=max(1, fi - 1))
    boca.scale = (0.3, 0.08, abre); boca.keyframe_insert('scale', frame=fi + max(1, (ff - fi) // 2))
    boca.scale = (0.28, 0.08, 0.05); boca.keyframe_insert('scale', frame=ff)
    if p['p'].endswith(('!', '?')) or len(p['p']) > 8:   # gesto en palabras fuertes
        for b, lado in brazos:
            b.rotation_euler = (0, lado * 0.5, 0); b.keyframe_insert('rotation_euler', frame=max(1, fi - 2))
            b.rotation_euler = (0, lado * 1.4, 0); b.keyframe_insert('rotation_euler', frame=fi + 3)
            b.rotation_euler = (0, lado * 0.5, 0); b.keyframe_insert('rotation_euler', frame=fi + 10)

# --- Render ---
if motor == 'eevee':
    sc.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE'
    sc.eevee.taa_render_samples = 16 if borrador else 64
else:
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 8 if borrador else 48
    sc.cycles.use_denoising = True
sc.view_settings.view_transform = 'Standard'  # colores vivos de dibujo animado
sc.render.image_settings.file_format = 'PNG'
os.makedirs('out3d', exist_ok=True)
sc.render.filepath = os.path.abspath('out3d/f_')
bpy.ops.render.render(animation=True)
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-framerate', str(fps), '-i', 'out3d/f_%04d.png',
                '-vf', f"scale={g['ancho']}:{g['alto']}", '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18',
                'public/fondo3d.mp4'], check=True)
print('Listo: public/fondo3d.mp4,', frames, 'cuadros')
