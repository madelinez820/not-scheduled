"""Repack the cabin's hundred textures into two, spending pixels where you float close.

  flatpak run org.blender.Blender -b WORK/cabin.blend --python atlas.py -- WORK_FOLDER

Needs seen.npy from seen.py. Leaves WORK/packed.blend with four objects:
wall-a and wall-b (one 8192 texture each), small (switches and rivets, coloured by
vertex) and dark (never seen from the windows, kept only to block light).
"""
import sys

import bpy
import numpy as np

work = sys.argv[sys.argv.index("--") + 1]
SIZE = 8192
CLOSE = 38  # pixels per cm on something 35 cm from your face, falling off with distance
scene = bpy.context.scene
near = np.load(f"{work}/seen.npy")

at = 0
walls, small = [], []
for o in sorted(bpy.data.objects, key=lambda o: o.name):
    n = len(o.data.polygons)
    o.data.attributes.new("near", "FLOAT", "FACE").data.foreach_set("value", near[at : at + n])
    at += n
    layers = o.data.uv_layers
    if not layers:
        layers.new(name="UVMap")
    layers.active.name = "source"
    for extra in [l.name for l in layers if l.name != "source"]:
        layers.remove(layers[extra])
    for a in [a.name for a in o.data.color_attributes]:
        o.data.color_attributes.remove(o.data.color_attributes[a])
    (small if o["repeats"] else walls).append(o)
assert at == len(near)


def join(parts, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    parts[0].name = name
    return parts[0]


def only(o, faces, name):
    """A copy of o with just these faces."""
    c = o.copy()
    c.data = o.data.copy()
    c.name = name
    scene.collection.objects.link(c)
    c.data.polygons.foreach_set("select", ~faces)
    c.data.vertices.foreach_set("select", np.zeros(len(c.data.vertices), bool))
    c.data.edges.foreach_set("select", np.zeros(len(c.data.edges), bool))
    bpy.ops.object.select_all(action="DESELECT")
    c.select_set(True)
    bpy.context.view_layer.objects.active = c
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_mode(type="FACE")
    bpy.ops.mesh.delete(type="FACE")
    bpy.ops.object.mode_set(mode="OBJECT")
    return c


def get(data, field, width, kind=np.float32):
    a = np.empty(len(data) * width, kind)
    data.foreach_get(field, a)
    return a.reshape(-1, width) if width > 1 else a


wall = join(walls, "wall")
bits = join(small, "bits")
seen_wall = get(wall.data.attributes["near"].data, "value", 1) > 0
seen_bits = get(bits.data.attributes["near"].data, "value", 1) > 0
dark = [only(wall, ~seen_wall, "dark"), only(bits, ~seen_bits, "dark-bits")]
join(dark, "dark")
only(bits, seen_bits, "small")
wall = only(wall, seen_wall, "seen")

# --- find the islands of the photographed layout -------------------------------------------
me = wall.data
n = len(me.polygons)
corner = get(me.loops, "vertex_index", 1, np.int32)
uv = get(me.uv_layers["source"].data, "uv", 2)
place = get(me.vertices, "co", 3)[corner].reshape(n, 3, 3)
material = get(me.polygons, "material_index", 1, np.int32)
far = get(me.attributes["near"].data, "value", 1)
key = np.column_stack([corner, np.round(uv * 16384).astype(np.int64)])
node = np.unique(key, axis=0, return_inverse=True)[1].reshape(n, 3)
label = np.arange(node.max() + 1)
while True:
    low = label[node].min(1)
    new = label.copy()
    for c in range(3):
        np.minimum.at(new, node[:, c], low)
    new = new[new]
    if (new == label).all():
        break
    label = new
island = np.unique(label[node[:, 0]], return_inverse=True)[1]
count = island.max() + 1

# --- how many pixels per centimetre each deserves --------------------------------------------
pixels = np.zeros(len(me.materials))
for i, m in enumerate(me.materials):
    images = [x.image for x in m.node_tree.nodes if x.type == "TEX_IMAGE" and x.image] if m and m.node_tree else []
    pixels[i] = images[0].size[0] * images[0].size[1] if images else 0
tri = uv.reshape(n, 3, 2)
e, f = tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]
flat = np.abs(e[:, 0] * f[:, 1] - e[:, 1] * f[:, 0]) / 2
area = np.linalg.norm(np.cross(place[:, 1] - place[:, 0], place[:, 2] - place[:, 0]), axis=1) / 2
sum_flat = np.bincount(island, flat, count)
sum_area = np.bincount(island, area, count)
native = np.sqrt(np.bincount(island, flat * pixels[material], count) / np.maximum(sum_area, 1e-9))
nearest = np.full(count, np.inf)
np.minimum.at(nearest, island, far)
typical = np.bincount(island, far * area, count) / np.maximum(sum_area, 1e-9)
want = CLOSE * (35 / np.maximum(20, 0.6 * nearest + 0.4 * typical)) ** 1.5
want = np.where(native > 0, np.minimum(want, native), 3)
need = sum_area * want**2
print("ISLANDS", count, "native median", np.median(native).round(1), "need", round(need.sum() / 1e6), "Mpx of", round(2 * SIZE * SIZE / 1e6))

for i in np.argsort(-need)[:14]:
    print("BIG", me.materials[material[island == i][0]].name, round(need[i] / 1e6, 1), "Mpx", want[i].round(1), "px/cm", nearest[i].round(), typical[i].round(), "cm")

scale = want / np.sqrt(np.maximum(sum_flat, 1e-12) / np.maximum(sum_area, 1e-9)) / SIZE
scale[sum_flat < 1e-10] = 0.001
middle = np.stack([np.bincount(island, tri[..., k].mean(1), count) / np.bincount(island, minlength=count) for k in (0, 1)], 1)
loop_island = np.repeat(island, 3)
placed = (uv - middle[loop_island]) * scale[loop_island, None] + 0.5
layer = me.uv_layers.new(name="atlas")
layer.data.foreach_set("uv", placed.astype(np.float32).ravel())

# --- two halves with equal need -----------------------------------------------------------------
order = np.argsort(-need)
half = np.zeros(count, int)
half[order[1::4]] = half[order[2::4]] = 1
for k, name in enumerate(("wall-a", "wall-b")):
    o = only(wall, half[island] == k, name)
    o.data.uv_layers["atlas"].active = True
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=0.0007, shape_method="CONVEX")
    bpy.ops.object.mode_set(mode="OBJECT")
    q = get(o.data.uv_layers["atlas"].data, "uv", 2).reshape(-1, 3, 2)
    e, f = q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]
    print("PACKED", name, len(q), "filled", (np.abs(e[:, 0] * f[:, 1] - e[:, 1] * f[:, 0]).sum() / 2).round(3), "range", q.min().round(3), q.max().round(3), flush=True)
bpy.data.objects.remove(wall)
for o in [o for o in bpy.data.objects if o.name in ("wall", "bits")]:
    bpy.data.objects.remove(o)
bpy.ops.wm.save_as_mainfile(filepath=f"{work}/packed.blend")
print("DONE", [(o.name, len(o.data.polygons)) for o in bpy.data.objects])
