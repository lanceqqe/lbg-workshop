"""Import the workshop snapshot, restore ambient light and save an editable .blend."""

import sys
from pathlib import Path

import bpy
from mathutils import Vector


source, output = (Path(arg).resolve() for arg in sys.argv[sys.argv.index("--") + 1:])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))

scene = bpy.context.scene
scene.name = "LBG · Workshop"
scene.unit_settings.system = "METRIC"
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 1458
scene.render.resolution_y = 820
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = "AgX"
def area(name, position, target, color, power, size):
    lamp = bpy.data.lights.new(name, "AREA")
    lamp.color, lamp.energy, lamp.size = color, power, size
    light = bpy.data.objects.new(name, lamp)
    scene.collection.objects.link(light)
    light.location = position
    light.rotation_euler = (Vector(target) - light.location).to_track_quat("-Z", "Y").to_euler()


if "Work" in bpy.data.objects:
    scene.camera = bpy.data.objects["Work"]
    for name in ("Work", "About", "Security", "Bench"):
        if name not in bpy.data.objects:
            continue
        # Three.js offsets by viewport width. glTF cameras use vertical sensor fit.
        camera = bpy.data.objects[name].data
        aspect = scene.render.resolution_x / scene.render.resolution_y
        camera.shift_x = 0 if name == "Bench" else -.20 * (aspect if camera.sensor_fit == "VERTICAL" else 1)
    # glTF carries photometric values. Set authoring exposure in Blender's light units.
    for light in bpy.data.lights:
        if light.type == "SUN":
            light.energy = .55
        elif light.name.startswith("Window · "):
            # glTF spotlights do not carry the web renderer's colour mask.
            # The glass will also be opaque to unmodified Eevee light rays.
            light.energy *= 1.8
        else:
            light.energy *= 20
    key = bpy.data.lights.get("Work bench · warm key")
    rim = bpy.data.lights.get("Work bench · cool rim")
    if key:
        key.energy, key.shadow_soft_size = 21.0, .085
    if rim:
        rim.energy, rim.shadow_soft_size = 7.0, .16
    area("Engine · warm reflection", (-2.0, 8.0, 5.6), (0, 4, 3.8), (1, .73, .49), 245, 2.2)
    area("Workshop · soft fill", (-5, 7.5, 5.2), (-.8, 4.5, 1.8), (.60, .75, 1), 153, 3.8)
    scene["web_runtime"] = "Live transitions, glass and HTML are authored in the Three.js project."
else:
    scene.name = "LBG · Mechanic"
    camera_data = bpy.data.cameras.new("Costume")
    camera = bpy.data.objects.new("Costume", camera_data)
    scene.collection.objects.link(camera)
    camera.location = (2.18, -4.1, 1.77)
    camera.rotation_euler = (Vector((0, 0, .98)) - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera_data.lens = 60
    scene.camera = camera

    area("Key · warm", (-2.0, -2.80, 3.25), (0, 0, 1.11), (1, .77, .59), 560, 2.45)
    area("Fill · cool", (2.2, -1.65, 1.94), (0, 0, 1.11), (.56, .70, 1), 200, 1.9)
    area("Rim", (0, 2.0, 2.55), (0, 0, 1.11), (.70, .83, 1), 380, 1.4)

world = bpy.data.worlds.new("Workshop · Sky fill")
world.use_nodes = True
background = world.node_tree.nodes.get("Background")
background.inputs["Color"].default_value = (.31, .40, .52, 1)
background.inputs["Strength"].default_value = .16 if "Work" in bpy.data.objects else .35
scene.world = world
scene["web_runtime"] = "Live transitions, glass and HTML are authored in the Three.js project."

for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == "VIEW_3D":
            area.spaces.active.region_3d.view_perspective = "CAMERA"

output.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.file.pack_all()
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True)
