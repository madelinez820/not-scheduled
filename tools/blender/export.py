"""Write the cabin's shape as one compressed file for the page.

  flatpak run org.blender.Blender -b WORK/lit.blend --python export.py -- public/cabin/cabin.glb

The pictures travel separately. Switches and rivets carry their light in their corners,
stored as cube roots so the dark end keeps its steps.
"""
import sys

import bpy
import numpy as np

out = sys.argv[sys.argv.index("--") + 1]
small = bpy.data.objects["small"].data
corner = np.empty(len(small.loops), np.int32)
small.loops.foreach_get("vertex_index", corner)
count = np.maximum(np.bincount(corner, minlength=len(small.vertices)), 1)


def by_vertex(name):
    a = np.empty(len(corner) * 4, np.float32)
    small.color_attributes[name].data.foreach_get("color", a)
    a = a.reshape(-1, 4)
    return np.stack([np.bincount(corner, a[:, k], len(count)) / count for k in range(3)], 1)


paint = by_vertex("paint")
for kind in ("moon", "lamp"):
    lit = np.cbrt(np.clip(paint * by_vertex(kind), 0, 1)).astype(np.float32)
    small.attributes.new(f"_{kind}", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", lit.ravel())
for name in ("paint", "moon", "lamp"):
    small.color_attributes.remove(small.color_attributes[name])

bpy.ops.object.select_all(action="DESELECT")
for name in ("wall-a", "wall-b", "small"):
    o = bpy.data.objects[name]
    layers = o.data.uv_layers
    for l in [l.name for l in layers if l.name != "atlas"]:
        layers.remove(layers[l])
    if "near" in o.data.attributes:
        o.data.attributes.remove(o.data.attributes["near"])
    o.data.materials.clear()
    o.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=out,
    export_format="GLB",
    use_selection=True,
    export_normals=False,
    export_attributes=True,
    export_materials="NONE",
    export_draco_mesh_compression_enable=True,
    export_draco_position_quantization=16,
    export_draco_texcoord_quantization=14,
    export_draco_generic_quantization=10,
    export_yup=True,
)
