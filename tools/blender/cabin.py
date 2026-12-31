"""Shut Columbia's hatch: join the Smithsonian's full-size interior to their hatch.

  flatpak run org.blender.Blender -b INTERIOR.blend --python cabin.py -- SOURCE_FOLDER WORK_FOLDER

SOURCE_FOLDER holds hatch.glb and textures/interior/. Writes WORK_FOLDER/cabin.blend
and triangles.npy, the shape of everything, for seen.py.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree

src, work = sys.argv[sys.argv.index("--") + 1 :][:2]
scene = bpy.context.scene
scene.unit_settings.scale_length = 1  # or the importer scales the hatch to match
# From the interior's own origin to the one the rest of this project measures from.
SHIFT = Matrix.Translation(Vector((83.501, 108.599, -181.471)))

for image in bpy.data.images:
    if image.source == "FILE":
        path = f"{src}/textures/interior/" + os.path.basename(image.filepath.replace("\\", "/"))
        if os.path.exists(path):
            image.filepath = path

for o in list(bpy.data.objects):
    if o.type != "MESH" or not o.data.polygons or o.name.startswith("glass"):
        bpy.data.objects.remove(o)

# Switches and rivets repeat hundreds of times; thin them, then make every mesh its own.
thinned = {}
for o in list(bpy.data.objects):
    o.hide_set(False)
    o.hide_render = False
    o.animation_data_clear()
    keep = 0.22 if o.name.startswith("switch_2part") else 0.5 if "rivet" in o.name else 1
    if keep < 1:
        if o.data.name not in thinned:
            m = o.modifiers.new("thin", "DECIMATE")
            m.ratio = keep
            graph = bpy.context.evaluated_depsgraph_get()
            thinned[o.data.name] = bpy.data.meshes.new_from_object(o.evaluated_get(graph))
            o.modifiers.remove(m)
        o.data = thinned[o.data.name].copy()
    elif o.data.users > 1:
        o.data = o.data.copy()
    place = SHIFT @ o.matrix_world
    o.parent = None
    o.data.transform(place)
    if place.determinant() < 0:
        o.data.flip_normals()
    o.matrix_world = Matrix()
    o["repeats"] = keep < 1
bpy.context.view_layer.update()

before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=f"{src}/hatch.glb")
new = [o for o in bpy.data.objects if o not in before]
hatch = next(o for o in new if o.type == "MESH")
hatch.data.transform(hatch.matrix_world)
hatch.parent = None
hatch.matrix_world = Matrix()
for o in new:
    if o != hatch:
        bpy.data.objects.remove(o)
hatch.name = "hatch"
# The hatch is in metres and the cabin in centimetres. The wall leans 32.8 degrees.
lean = math.radians(32.8)
out = Vector((0, -math.cos(lean), math.sin(lean)))
up = Vector((0, math.sin(lean), math.cos(lean)))
side = Vector((1, 0, 0))
centre = Vector((83.9, -19.2, 15.9))
hatch_at = centre + out * 4 + up * 4
hatch.data.transform(Matrix.LocRotScale(hatch_at, Euler((-lean, 0, 0)), Vector((100, 100, 100))))

# The ship's own seal frame is in neither scan. Fill the gap with a plain dark collar,
# from the edge of the doorway to the edge of the hatch.
verts, faces = [], []
for o in bpy.data.objects:
    if o != hatch and not o["repeats"]:
        n = len(verts)
        verts += [v.co.copy() for v in o.data.vertices]
        faces += [[i + n for i in p.vertices] for p in o.data.polygons]
wall = BVHTree.FromPolygons(verts, faces)
STEPS = 240
eye = Vector((84, 30, 10))
reach = [0.0] * STEPS
depth = [0.0] * STEPS
for v in hatch.data.vertices:
    d = v.co - hatch_at
    x, y, z = d.dot(side), d.dot(up), d.dot(out)
    k = int((math.atan2(y, x) / (2 * math.pi) % 1) * STEPS) % STEPS
    r = math.hypot(x, y)
    if r > reach[k]:
        reach[k], depth[k] = r, z
loops = []
for k in range(STEPS):
    a = 2 * math.pi * (k + 0.5) / STEPS
    flat = side * math.cos(a) + up * math.sin(a)
    door = None
    for i in range(60, 700):
        p = centre + flat * (i * 0.1)
        hit = wall.ray_cast(eye, (p - eye).normalized(), 400)
        # only the wall round the doorway counts, not the couches in front of it
        if hit[0] and abs((hit[0] - centre).dot(out)) < 14:
            door = hit[0] + (hit[0] - eye).normalized() * 1.5 + flat * 2.5
            break
    edge = hatch_at + flat * (reach[k] - 2.5) + out * depth[k]
    if door is None:
        door = edge + flat * 3
    loops.append((door, edge.lerp(door, 0.35) + out * 3, edge))
mesh = bpy.data.meshes.new("seal")
quads = [(k * 3 + i, k * 3 + i + 1, (k + 1) % STEPS * 3 + i + 1, (k + 1) % STEPS * 3 + i) for k in range(STEPS) for i in range(2)]
mesh.from_pydata([p for row in loops for p in row], [], quads)
layer = mesh.uv_layers.new(name="UVMap")
for f in mesh.polygons:
    k, i = divmod(f.index, 2)
    for loop, (u, w) in zip(f.loop_indices, ((k, i), (k, i + 1), (k + 1, i + 1), (k + 1, i))):
        layer.data[loop].uv = (u / STEPS, w / 2)
seal = bpy.data.objects.new("seal", mesh)
scene.collection.objects.link(seal)
rubber = bpy.data.materials.new("seal")
rubber.use_nodes = True
next(n for n in rubber.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (0.16, 0.15, 0.135, 1)
mesh.materials.append(rubber)
hatch["repeats"] = seal["repeats"] = False

# Everything as plain triangles, in a fixed order seen.py can answer in.
shape = []
for o in sorted(bpy.data.objects, key=lambda o: o.name):
    m = o.modifiers.new("tri", "TRIANGULATE")
    graph = bpy.context.evaluated_depsgraph_get()
    flat = bpy.data.meshes.new_from_object(o.evaluated_get(graph))
    o.modifiers.clear()
    o.data = flat
    p = np.empty(len(flat.vertices) * 3, np.float32)
    flat.vertices.foreach_get("co", p)
    t = np.empty(len(flat.polygons) * 3, np.int64)
    flat.polygons.foreach_get("vertices", t)
    shape.append(p.reshape(-1, 3)[t.reshape(-1, 3)])
np.save(f"{work}/triangles.npy", np.concatenate(shape))
bpy.ops.wm.save_as_mainfile(filepath=f"{work}/cabin.blend")
print("CABIN", len(shape), "parts", sum(map(len, shape)), "triangles")
