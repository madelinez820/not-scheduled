"""Bake the cabin's paint, the Moon's light and a dim lamp into the packed layout.

  flatpak run org.blender.Blender -b WORK/packed.blend --python bake.py -- WORK_FOLDER paint|light SAMPLES [panes.glb]

The ship flew nose down, so in the cabin's own frame the Moon is always the same
70 degree cap around the nose, whatever the roll. One bake of that light is exact.
"""
import math
import sys

import bpy
from mathutils import Vector

work, job, samples = sys.argv[sys.argv.index("--") + 1 :][:3]
panes = sys.argv[-1]
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = int(samples)
scene.cycles.use_adaptive_sampling = False
scene.render.bake.margin = 10
walls = [bpy.data.objects["wall-a"], bpy.data.objects["wall-b"]]
small = bpy.data.objects["small"]
dark = bpy.data.objects["dark"]


def bake(o, kind, size, pass_type, vertex=False):
    """Bake one object, to a picture or to its corners."""
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    if vertex:
        c = o.data.color_attributes.get(kind) or o.data.color_attributes.new(kind, "FLOAT_COLOR", "CORNER")
        o.data.color_attributes.active_color = c
        bpy.ops.object.bake(type=pass_type, target="VERTEX_COLORS")
    else:
        image = bpy.data.images.new(f"{kind}-{o.name}", size, size, float_buffer=job != "paint", alpha=False)
        for m in {s.material for s in o.material_slots if s.material}:
            t = m.node_tree
            node = t.nodes.get("target") or t.nodes.new("ShaderNodeTexImage")
            node.name = "target"
            node.image = image
            t.nodes.active = node
        o.data.uv_layers["atlas"].active = True
        bpy.ops.object.bake(type=pass_type)
        image.file_format = "PNG" if job == "paint" else "OPEN_EXR"
        image.filepath_raw = f"{work}/{kind}-{o.name}.{'png' if job == 'paint' else 'exr'}"
        image.save()
    print("BAKED", kind, o.name, flush=True)


if job == "paint":
    for m in {s.material for o in (*walls, small) for s in o.material_slots if s.material}:
        t = m.node_tree
        body = next((n for n in t.nodes if n.type == "BSDF_PRINCIPLED"), None)
        socket = body.inputs["Base Color"] if body else None
        # the photographs, whatever the original shader does with them
        photo = next((n for n in t.nodes if n.type == "TEX_IMAGE" and n.image), None)
        end = next(n for n in t.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output)
        glow = t.nodes.new("ShaderNodeEmission")
        if photo:
            for link in list(photo.inputs[0].links):
                t.links.remove(link)
            layout = t.nodes.new("ShaderNodeUVMap")
            layout.uv_map = "source"
            t.links.new(layout.outputs[0], photo.inputs[0])
            t.links.new(photo.outputs[0], glow.inputs[0])
        else:
            print("PLAIN", m.name, [round(c, 3) for c in socket.default_value] if socket else "?")
            if socket:
                glow.inputs[0].default_value = socket.default_value
        t.links.new(glow.outputs[0], end.inputs[0])
    for o in walls:
        bake(o, "paint", 8192, "EMIT")
    bake(small, "paint", 0, "EMIT", vertex=True)
    bpy.ops.wm.save_as_mainfile(filepath=f"{work}/painted.blend")
    sys.exit()

# --- light. Every surface becomes matt, in the colour that was photographed. ------------------------


def matt(o, picture=None, attribute=None, grey=0.35):
    m = bpy.data.materials.new(f"matt-{o.name}")
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    end = t.nodes.new("ShaderNodeOutputMaterial")
    body = t.nodes.new("ShaderNodeBsdfDiffuse")
    body.inputs[0].default_value = (grey, grey, grey, 1)
    if picture:
        node = t.nodes.new("ShaderNodeTexImage")
        node.image = bpy.data.images.load(picture)
        node.image.scale(2048, 2048)
        layout = t.nodes.new("ShaderNodeUVMap")
        layout.uv_map = "atlas"
        t.links.new(layout.outputs[0], node.inputs[0])
        t.links.new(node.outputs[0], body.inputs[0])
    if attribute:
        node = t.nodes.new("ShaderNodeVertexColor")
        node.layer_name = attribute
        t.links.new(node.outputs[0], body.inputs[0])
    t.links.new(body.outputs[0], end.inputs[0])
    o.data.materials.clear()
    o.data.materials.append(m)
    o.data.polygons.foreach_set("material_index", [0] * len(o.data.polygons))


for o in walls:
    matt(o, picture=f"{work}/paint-{o.name}.png")
matt(small, attribute="paint")
matt(dark)

# The scan has gaps between its panels, and any light behind the hull would glow through
# them. So nothing outside is lit at all: the window panes themselves shine, each point
# sending in exactly what the Moon would send through it from every direction.
world = bpy.data.worlds.new("black")
scene.world = world
world.use_nodes = True
next(x for x in world.node_tree.nodes if x.type == "BACKGROUND").inputs[1].default_value = 0
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=panes)
glow_strength = []
for o in [o for o in bpy.data.objects if o not in before and o.type == "MESH"]:
    centre = sum((o.matrix_world @ v.co for v in o.data.vertices), Vector()) / len(o.data.vertices)
    m = bpy.data.materials.new(f"moon through {o.name}")
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    n.clear()
    geo = n.new("ShaderNodeNewGeometry")  # Incoming points back along the ray, into the cabin
    split = n.new("ShaderNodeSeparateXYZ")
    l.new(geo.outputs["Incoming"], split.inputs[0])
    cap = n.new("ShaderNodeMath")
    cap.operation = "LESS_THAN"
    cap.inputs[1].default_value = -math.cos(math.radians(70.1))
    l.new(split.outputs[2], cap.inputs[0])
    into = n.new("ShaderNodeVectorMath")
    into.operation = "DOT_PRODUCT"
    into.inputs[1].default_value = Vector((83.6, 60, -20)) - centre
    l.new(geo.outputs["Incoming"], into.inputs[0])
    inside = n.new("ShaderNodeMath")
    inside.operation = "GREATER_THAN"
    inside.inputs[1].default_value = 0
    l.new(into.outputs["Value"], inside.inputs[0])
    both = n.new("ShaderNodeMath")
    both.operation = "MULTIPLY"
    l.new(cap.outputs[0], both.inputs[0])
    l.new(inside.outputs[0], both.inputs[1])
    gate = n.new("ShaderNodeMath")
    gate.operation = "MULTIPLY"
    gate.inputs[1].default_value = 1
    l.new(both.outputs[0], gate.inputs[0])
    glow_strength.append(gate.inputs[1])
    emit = n.new("ShaderNodeEmission")
    emit.inputs[0].default_value = (1.0, 0.93, 0.83, 1)
    l.new(gate.outputs[0], emit.inputs[1])
    end = n.new("ShaderNodeOutputMaterial")
    l.new(emit.outputs[0], end.inputs[0])
    o.data.materials.clear()
    o.data.materials.append(m)
    print("PANE", o.name, [round(c) for c in centre], flush=True)

scene.cycles.max_bounces = 8
scene.cycles.diffuse_bounces = 8
scene.render.bake.use_pass_direct = True
scene.render.bake.use_pass_indirect = True
scene.render.bake.use_pass_color = False


def light(kind):
    for o in walls:
        bake(o, kind, 4096, "DIFFUSE")
    bake(small, kind, 0, "DIFFUSE", vertex=True)


light("moon")

# Two small flood lamps on the couch struts, turned right down.
for strength in glow_strength:
    strength.default_value = 0
for x in (45, 123):
    lamp = bpy.data.lights.new("flood", "AREA")
    lamp.energy = 40000
    lamp.color = (1.0, 0.86, 0.66)
    lamp.shape = "RECTANGLE"
    lamp.size, lamp.size_y = 14, 5
    o = bpy.data.objects.new("flood", lamp)
    scene.collection.objects.link(o)
    o.location = (x, 75, -5)
    o.rotation_euler = (Vector((84, 40, 60)) - o.location).to_track_quat("-Z", "Y").to_euler()
light("lamp")
bpy.ops.wm.save_as_mainfile(filepath=f"{work}/lit.blend")
print("LIT", flush=True)
