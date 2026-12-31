"""Clean the last speckle out of the baked light with Blender's own denoiser.

  flatpak run org.blender.Blender -b --factory-startup --python denoise.py -- FILE.exr ...

Writes each picture back beside itself as FILE-clean.exr.
"""
import os
import sys

import bpy

scene = bpy.context.scene
scene.render.engine = "BLENDER_WORKBENCH"
scene.view_settings.view_transform = "Standard"
for path in sys.argv[sys.argv.index("--") + 1 :]:
    image = bpy.data.images.load(path)
    image.colorspace_settings.name = "Non-Color"
    scene.render.resolution_x, scene.render.resolution_y = image.size
    scene.render.resolution_percentage = 100
    tree = bpy.data.node_groups.new("clean", "CompositorNodeTree")
    tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    scene.compositing_node_group = tree
    take = tree.nodes.new("CompositorNodeImage")
    take.image = image
    clean = tree.nodes.new("CompositorNodeDenoise")
    clean.inputs["HDR"].default_value = True
    give = tree.nodes.new("NodeGroupOutput")
    tree.links.new(take.outputs[0], clean.inputs[0])
    tree.links.new(clean.outputs[0], give.inputs[0])
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "16"
    scene.render.filepath = os.path.splitext(path)[0] + "-clean.exr"
    bpy.ops.render.render(write_still=True)
    print("CLEAN", scene.render.filepath, flush=True)
