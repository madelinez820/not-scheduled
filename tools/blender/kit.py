"""Model the Hasselblad 500EL, its ring sight and a 70 mm film magazine.

  flatpak run org.blender.Blender -b --python kit.py -- WORK_FOLDER public/kit/kit.glb

Centimetres. The lens looks along +Y and up is +Z. Proportions are taken from
the Smithsonian's photographs of the Apollo training cameras.
"""
import math
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

work, out = sys.argv[sys.argv.index("--") + 1 :][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# --- materials: black paint worn to metal on its edges ------------------------------


def paint(name, base, rough, metal, bare=None, crinkle=0.0, wear=0.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    n, l = t.nodes, t.links
    bsdf = next(x for x in n if x.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Metallic"].default_value = metal
    noise = n.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 0.9
    noise.inputs["Detail"].default_value = 8
    coord = n.new("ShaderNodeTexCoord")
    l.new(coord.outputs["Object"], noise.inputs["Vector"])
    smear = n.new("ShaderNodeMapRange")
    smear.inputs["From Min"].default_value = 0.35
    smear.inputs["From Max"].default_value = 0.7
    smear.inputs["To Min"].default_value = rough - 0.09
    smear.inputs["To Max"].default_value = rough + 0.14
    l.new(noise.outputs[0], smear.inputs["Value"])
    # sprayed enamel is pebbled, and handling polishes the tops of the pebbles
    pebble = n.new("ShaderNodeTexNoise")
    pebble.inputs["Scale"].default_value = 16
    pebble.inputs["Detail"].default_value = 3
    l.new(coord.outputs["Object"], pebble.inputs["Vector"])
    grit = n.new("ShaderNodeMath")
    grit.operation = "MULTIPLY_ADD"
    grit.inputs[1].default_value = 0.5
    l.new(pebble.outputs[0], grit.inputs[0])
    drop = n.new("ShaderNodeMath")
    drop.operation = "SUBTRACT"
    drop.inputs[1].default_value = 0.25
    l.new(smear.outputs[0], drop.inputs[0])
    l.new(drop.outputs[0], grit.inputs[2])
    l.new(grit.outputs[0], bsdf.inputs["Roughness"])
    if bare:
        geo = n.new("ShaderNodeNewGeometry")
        edge = n.new("ShaderNodeMapRange")
        # an edge is wherever a rounded-off normal disagrees with the real one
        soft = n.new("ShaderNodeBevel")
        soft.samples = 16
        soft.inputs["Radius"].default_value = 0.2
        agree = n.new("ShaderNodeVectorMath")
        agree.operation = "DOT_PRODUCT"
        l.new(soft.outputs[0], agree.inputs[0])
        l.new(geo.outputs["Normal"], agree.inputs[1])
        edge.inputs["From Min"].default_value = 0.992
        edge.inputs["From Max"].default_value = 0.93
        l.new(agree.outputs["Value"], edge.inputs["Value"])
        chips = n.new("ShaderNodeTexNoise")
        chips.inputs["Scale"].default_value = 1.6
        chips.inputs["Detail"].default_value = 6
        l.new(coord.outputs["Object"], chips.inputs["Vector"])
        cut = n.new("ShaderNodeMapRange")
        cut.inputs["From Min"].default_value = 0.6 - wear * 0.3
        cut.inputs["From Max"].default_value = 0.66 - wear * 0.3
        l.new(chips.outputs[0], cut.inputs["Value"])
        both = n.new("ShaderNodeMath")
        both.operation = "MULTIPLY"
        l.new(edge.outputs[0], both.inputs[0])
        l.new(cut.outputs[0], both.inputs[1])
        mix = n.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.inputs["A"].default_value = (*base, 1)
        mix.inputs["B"].default_value = (*bare, 1)
        l.new(both.outputs[0], mix.inputs["Factor"])
        l.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*base, 1)
    return m


BLACK = paint("black", (0.022, 0.024, 0.030), 0.42, 0.25, (0.30, 0.285, 0.26), wear=0.95)
LEATHER = paint("panel", (0.014, 0.014, 0.016), 0.62, 0.0, (0.12, 0.12, 0.12), wear=0.2)
STEEL = paint("steel", (0.44, 0.43, 0.41), 0.3, 1.0)
CHROME = paint("bright", (0.62, 0.61, 0.58), 0.22, 1.0)
VELCRO = paint("velcro", (0.62, 0.58, 0.47), 0.95, 0.0)
WHITE = paint("ink", (0.75, 0.74, 0.70), 0.6, 0.0)
GLASS = paint("lens-glass", (0.01, 0.012, 0.02), 0.06, 0.0)
PRESS = paint("pressure-plate", (0.36, 0.37, 0.38), 0.35, 0.9)


def finish(o, m, bevel=0.0, segments=3):
    o.data.materials.clear()
    o.data.materials.append(m)
    for p in o.data.polygons:
        p.use_smooth = True
    if bevel:
        b = o.modifiers.new("bevel", "BEVEL")
        b.width, b.segments, b.limit_method, b.angle_limit = bevel, segments, "ANGLE", math.radians(40)
        b.harden_normals = True
    w = o.modifiers.new("normals", "WEIGHTED_NORMAL")
    w.keep_sharp = True
    return o


def block(size, at, m, bevel=0.12, segments=3, round_x=None, name="part"):
    """A box; round_x = (radius, which) rounds the edges along x at the back."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    if round_x:
        edges = [e for e in bm.edges if all(v.co.y < 0 for v in e.verts) and abs(e.verts[0].co.x - e.verts[1].co.x) > 0.1]
        bmesh.ops.bevel(bm, geom=edges, offset=round_x, segments=10, profile=0.5, affect="EDGES")
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    o.location = at
    return finish(o, m, bevel, segments)


def drum(r, length, at, m, axis="Y", bevel=0.06, sides=64, r2=None, grooves=0, name="part"):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=r, radius2=r2 if r2 else r, depth=length)
    if grooves:
        for v in bm.verts:
            a = math.atan2(v.co.y, v.co.x)
            # flat-topped ridges with straight sides, as a milling cutter leaves them
            if math.cos(a * grooves + 0.01) < -0.3:
                v.co.x *= 1 - 0.13 / r
                v.co.y *= 1 - 0.13 / r
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    turn = {"Y": Matrix.Rotation(-math.pi / 2, 4, "X"), "X": Matrix.Rotation(math.pi / 2, 4, "Y"), "Z": Matrix()}[axis]
    me.transform(turn)
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    o.location = at
    finish(o, m, 0 if grooves else bevel, 2)
    if grooves:
        for p in o.data.polygons:
            p.use_smooth = False
        o.modifiers.clear()
    return o


def wire(points, r, m, closed=False, name="wire"):
    c = bpy.data.curves.new(name, "CURVE")
    c.dimensions = "3D"
    c.bevel_depth = r
    c.bevel_resolution = 3
    s = c.splines.new("POLY")
    s.points.add(len(points) - 1)
    for p, q in zip(s.points, points):
        p.co = (*q, 1)
    s.use_cyclic_u = closed
    o = bpy.data.objects.new(name, c)
    scene.collection.objects.link(o)
    o.data.materials.append(m)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target="MESH")
    o.select_set(False)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def circle(r, at, n=72):
    return [(at[0] + r * math.cos(2 * math.pi * k / n), at[1], at[2] + r * math.sin(2 * math.pi * k / n)) for k in range(n)]


def screw(at, axis, r=0.16):
    d = {"Z": (0, 0, 1), "X": (1, 0, 0), "-X": (-1, 0, 0), "Y": (0, 1, 0), "-Y": (0, -1, 0)}[axis]
    return drum(r, 0.07, Vector(at) + Vector(d) * 0.02, STEEL, axis=axis.strip("-"), bevel=0.02, sides=16)


def rounded(points, radius, steps=6):
    """Round the corners of a flat outline in the y-z plane."""
    result = []
    n = len(points)
    for i in range(n):
        p, a, b = (Vector(points[j % n]) for j in (i, i - 1, i + 1))
        u, v = (a - p).normalized(), (b - p).normalized()
        for k in range(steps + 1):
            t = k / steps
            result.append(tuple(p + u * radius * (1 - t) ** 2 + v * radius * t**2))
    return result


def group(name, parts):
    e = bpy.data.objects.new(name, None)
    scene.collection.objects.link(e)
    for o in parts:
        o.parent = e
    return e


# --- the film magazine, origin at the middle of its front plate ----------------------
mag = [
    block((9.3, 9.2, 9.6), (0, -5.0, 0), BLACK, 0.16, 3, round_x=2.6, name="mag-shell"),
    block((8.9, 0.8, 9.2), (0, -0.4, 0), BLACK, 0.08, name="mag-plate"),
    block((6.0, 0.1, 6.0), (0, 0.01, 0), PRESS, 0.03, name="mag-gate"),
    block((6.9, 0.16, 0.45), (0, 0.04, 3.4), BLACK, 0.05),
    block((6.9, 0.16, 0.45), (0, 0.04, -3.4), BLACK, 0.05),
    block((0.45, 0.16, 7.2), (3.4, 0.04, 0), BLACK, 0.05),
    block((0.45, 0.16, 7.2), (-3.4, 0.04, 0), BLACK, 0.05),
    block((0.16, 6.2, 7.0), (4.68, -4.6, -0.1), LEATHER, 0.05),
    block((0.16, 6.2, 7.0), (-4.68, -4.6, -0.1), LEATHER, 0.05),
    drum(2.0, 0.35, (-4.85, -4.6, 0.2), BLACK, "X", 0.08, 48, name="dial"),
    drum(1.45, 0.3, (-5.05, -4.6, 0.2), STEEL, "X", 0.06, 48, grooves=24),
    drum(0.5, 0.36, (-5.1, -4.6, 0.2), BLACK, "X", 0.05, 24),
    drum(0.55, 0.24, (0, -2.2, 4.86), STEEL, "Z", 0.05, 24),
]
for x in (-3.5, 3.5):
    mag.append(block((1.5, 0.12, 2.6), (x, -9.62, -2.0), VELCRO, 0.04, 1))
mag.append(block((2.6, 3.4, 0.12), (0, -5.4, -4.84), VELCRO, 0.04, 1))
for y in (-1.5, -8.0):
    for z in (-3.4, 3.4):
        mag += [screw((4.77, y, z), "X"), screw((-4.77, y, z), "X")]
bail = rounded([(5.15, -1.6, 2.9), (5.15, -8.3, 2.9), (5.15, -8.3, -2.9), (5.15, -1.6, -2.9)], 1.0)
mag.append(wire(bail, 0.09, CHROME, True, "bail"))
for z in (2.9, -2.9):
    mag.append(drum(0.24, 0.5, (4.95, -1.75, z), STEEL, "X", 0.04, 16))
group("magazine", mag)

# --- the body, in front of the magazine ------------------------------------------------
body = [
    block((8.6, 8.6, 9.2), (0, 4.5, 0), BLACK, 0.18, 4, name="body-shell"),
    block((0.14, 7.2, 7.8), (4.33, 4.5, -0.2), LEATHER, 0.05),
    block((0.14, 7.2, 7.8), (-4.33, 4.5, -0.2), LEATHER, 0.05),
    block((8.4, 7.6, 0.16), (0, 4.5, 4.65), BLACK, 0.06),
    block((4.6, 3.0, 0.5), (0, 1.9, 4.95), BLACK, 0.12),
    drum(1.05, 0.5, (0, 2.0, 5.35), BLACK, "Z", 0.08, 40),
    block((0.75, 2.7, 0.55), (0.0, 1.4, 5.65), BLACK, 0.18, 4),
    block((8.8, 14.6, 4.8), (0, 1.2, -7.1), BLACK, 0.5, 6, name="motor"),
    block((0.12, 9.5, 3.5), (4.42, 2.4, -7.1), LEATHER, 0.05),
    block((0.12, 9.5, 3.5), (-4.42, 2.4, -7.1), LEATHER, 0.05),
    drum(1.55, 0.7, (4.6, -4.1, -7.1), BLACK, "X", 0.12, 48),
    drum(0.85, 0.8, (4.62, -4.1, -7.1), STEEL, "X", 0.08, 32),
    drum(0.7, 0.6, (2.6, 8.7, -6.4), CHROME, "Y", 0.1, 32),
    block((1.7, 0.5, 2.2), (4.5, 4.5, 1.2), STEEL, 0.06),
    block((8.7, 0.2, 0.3), (0, 0.18, 4.72), STEEL, 0.05),
]
for x in (-3.7, 3.7):
    for y in (1.3, 7.8):
        body.append(screw((x, y, 4.73), "Z"))
for y, z in ((1.4, 3.3), (7.7, 3.3), (1.4, -3.7), (7.7, -3.7)):
    body += [screw((4.4, y, z), "X"), screw((-4.4, y, z), "X")]
group("body", body)

# --- 250 mm lens -------------------------------------------------------------------------
lens = [
    drum(3.9, 1.2, (0, 9.3, 0), BLACK, bevel=0.1),
    drum(3.65, 1.7, (0, 10.7, 0), BLACK, grooves=0),
    drum(3.7, 0.14, (0, 11.45, 0), BLACK, bevel=0.03),
    drum(3.95, 1.4, (0, 12.2, 0), BLACK, sides=288, grooves=48),
    drum(3.72, 0.12, (0, 13.0, 0), STEEL, bevel=0.02),
    drum(3.75, 3.0, (0, 14.5, 0), BLACK),
    drum(4.1, 2.6, (0, 17.2, 0), BLACK, sides=288, grooves=48),
    drum(4.18, 0.22, (0, 18.55, 0), BLACK, bevel=0.05),
    drum(4.18, 0.22, (0, 15.85, 0), BLACK, bevel=0.05),
    drum(4.25, 3.0, (0, 20.0, 0), BLACK, r2=4.4),
    drum(3.9, 0.1, (0, 21.55, 0), GLASS, bevel=0.0),
    wire(circle(4.28, (0, 21.5, 0)), 0.13, BLACK, True),
]
group("lens", lens)

# --- ring sight: two rings and a post, all the finder they had ------------------------------
sight = [
    block((1.3, 2.2, 0.5), (0, 5.6, 4.95), STEEL, 0.08),
    wire([(0, 5.6, 5.1), (0, 5.6, 7.05)], 0.09, BLACK),
    wire(circle(2.15, (0, 5.6, 9.2)), 0.05, BLACK, True),
    wire(circle(0.78, (0, 5.6, 9.2)), 0.03, BLACK, True),
    wire([(-2.15, 5.6, 9.2), (-0.78, 5.6, 9.2)], 0.02, BLACK),
    wire([(2.15, 5.6, 9.2), (0.78, 5.6, 9.2)], 0.02, BLACK),
    wire([(0, 5.6, 7.05), (0, 5.6, 8.42)], 0.035, BLACK),
    wire([(0, 5.6, 11.35), (0, 5.6, 9.98)], 0.02, BLACK),
]
group("sight", sight)

# --- join each group, unwrap, bake its paint into one picture ---------------------------------
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 16
scene.render.bake.margin = 6
for name, size in (("magazine", 2048), ("body", 1024), ("lens", 1024), ("sight", 256)):
    top = bpy.data.objects[name]
    bpy.ops.object.select_all(action="DESELECT")
    kids = list(top.children)
    for o in kids:
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.data.objects.remove(top)
    o.name = name
    while o.data.uv_layers:
        o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004)
    bpy.ops.object.mode_set(mode="OBJECT")
    maps = {}
    for kind in ("colour", "rough", "metal"):
        image = bpy.data.images.new(f"{name}-{kind}", size, size)
        if kind != "colour":
            image.colorspace_settings.name = "Non-Color"
        maps[kind] = image
        for slot in o.material_slots:
            t = slot.material.node_tree
            node = t.nodes.get("target") or t.nodes.new("ShaderNodeTexImage")
            node.name = "target"
            node.image = image
            t.nodes.active = node
            bsdf = next(x for x in t.nodes if x.type == "BSDF_PRINCIPLED")
            end = next(x for x in t.nodes if x.type == "OUTPUT_MATERIAL")
            glow = t.nodes.get("glow") or t.nodes.new("ShaderNodeEmission")
            glow.name = "glow"
            socket = bsdf.inputs[{"colour": "Base Color", "rough": "Roughness", "metal": "Metallic"}[kind]]
            for link in list(glow.inputs[0].links):
                t.links.remove(link)
            if socket.links:
                t.links.new(socket.links[0].from_socket, glow.inputs[0])
            else:
                v = socket.default_value
                glow.inputs[0].default_value = tuple(v) if kind == "colour" else (v, v, v, 1)
            t.links.new(glow.outputs[0], end.inputs[0])
        bpy.ops.object.bake(type="EMIT")
        image.pack()
        for slot in o.material_slots:
            t = slot.material.node_tree
            bsdf = next(x for x in t.nodes if x.type == "BSDF_PRINCIPLED")
            end = next(x for x in t.nodes if x.type == "OUTPUT_MATERIAL")
            t.links.new(bsdf.outputs[0], end.inputs[0])
    final = bpy.data.materials.new(name)
    final.use_nodes = True
    t = final.node_tree
    bsdf = next(x for x in t.nodes if x.type == "BSDF_PRINCIPLED")
    for kind, socket in (("colour", "Base Color"), ("rough", "Roughness"), ("metal", "Metallic")):
        node = t.nodes.new("ShaderNodeTexImage")
        node.image = maps[kind]
        t.links.new(node.outputs[0], bsdf.inputs[socket])
    o.data.materials.clear()
    o.data.materials.append(final)
    for p in o.data.polygons:
        p.material_index = 0
    print("KIT", name, len(o.data.polygons), flush=True)

bpy.ops.wm.save_as_mainfile(filepath=f"{work}/kit.blend")
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_image_format="WEBP", export_image_quality=88, export_draco_mesh_compression_enable=True, export_yup=True)
