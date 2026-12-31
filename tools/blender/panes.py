"""Cut the five window panes to the shape of their frames.

  flatpak run org.blender.Blender -b INTERIOR.blend --python panes.py -- WORK_FOLDER public/cabin/panes.glb

The scan has glass for the side and rendezvous windows. The hatch scan has only a hole,
so its pane is a disc fitted to the hole.
"""
import math
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

work, out = sys.argv[sys.argv.index("--") + 1 :][:2]
bpy.context.scene.unit_settings.scale_length = 1
SHIFT = Matrix.Translation(Vector((83.501, 108.599, -181.471)))
panes = []
for name, new in (("glass_04", "side"), ("glass_03", "rendezvous"), ("glass_02", "left-side"), ("glass_01", "left-rendezvous")):
    o = bpy.data.objects[name]
    o.data = o.data.copy()
    o.data.transform(SHIFT @ o.matrix_world)
    o.parent = None
    o.matrix_world = Matrix()
    o.name = new
    panes.append(o)
for o in list(bpy.data.objects):
    if o not in panes:
        bpy.data.objects.remove(o)

with bpy.data.libraries.load(f"{work}/cabin.blend") as (a, b):
    b.objects = ["hatch"]
hatch = b.objects[0]
tree = BVHTree.FromPolygons([v.co for v in hatch.data.vertices], [p.vertices[:] for p in hatch.data.polygons])
lean = math.radians(32.8)
n = Vector((0, -math.cos(lean), math.sin(lean)))
u, v = Vector((1, 0, 0)), Vector((0, math.sin(lean), math.cos(lean)))
start = Vector((84, -19, 16))
# straight through the hatch along its own axis: where nothing is hit is the hole
free = [(x, y) for x in np.arange(-25, 25, 0.5) for y in np.arange(-10, 40, 0.5) if not tree.ray_cast(start + u * x + v * y - n * 40, n, 90)[0]]
free = np.array([p for p in free if math.hypot(p[0], p[1] - 8) < 24])
cx, cy = free.mean(0)
r = math.sqrt(len(free) * 0.25 / math.pi)
rim = [tree.ray_cast(start + u * (cx + (r + 0.6) * math.cos(a)) + v * (cy + (r + 0.6) * math.sin(a)) - n * 40, n, 90)[3] or 0 for a in np.linspace(0, 6.28, 40)]
deep = float(np.median(rim)) - 40 + 0.5
centre = start + u * cx + v * cy + n * deep
print("HATCH PANE centre", [round(c, 1) for c in centre], "radius", round(r, 1))
ring = [centre + (u * math.cos(a) + v * math.sin(a)) * (r + 2) for a in np.linspace(0, 2 * math.pi, 65)[:-1]]
me = bpy.data.meshes.new("hatch-window")
me.from_pydata(ring, [], [list(range(64))])
disc = bpy.data.objects.new("hatch-window", me)
bpy.context.scene.collection.objects.link(disc)
panes.append(disc)
bpy.ops.object.select_all(action="DESELECT")
for o in panes:
    c = np.array([p.co[:] for p in o.data.vertices])
    print("PANE", o.name, c.mean(0).round(1), (c.max(0) - c.min(0)).round(1))
    o.data.materials.clear()
    o.hide_set(False)
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", use_selection=True, export_normals=False, export_texcoords=False, export_materials="NONE", export_yup=True)
