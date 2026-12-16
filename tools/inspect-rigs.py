"""Print rig hierarchy, world axes, and evaluated height with Blender's own interpreter."""

import json
import sys
from pathlib import Path

import bpy


args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if args:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(Path(args[0]).resolve()))

scene = bpy.context.scene
scene.frame_set(1)
bpy.context.view_layer.update()
required = {"pelvis", "spine", "chest", "neck", "head"}
required.update(f"{side}_{joint}" for side in ("l", "r") for joint in
                ("upper_arm", "forearm", "hand", "thigh", "shin", "foot"))
evaluated = bpy.context.evaluated_depsgraph_get()
rigs = []
bind_meshes = {}
for obj in scene.objects:
    if obj.type != "MESH":
        continue
    for modifier in obj.modifiers:
        if modifier.type == "ARMATURE" and modifier.object:
            bind_meshes.setdefault(modifier.object.name, []).append(obj)
for obj in scene.objects:
    if obj.type != "ARMATURE":
        continue
    bones = obj.data.bones
    info = {"object": obj.name, "bones": len(bones), "missing": sorted(required - set(bones.keys())),
            "meshes": len(bind_meshes.get(obj.name, []))}
    vertices_z = []
    for mesh in bind_meshes.get(obj.name, []):
        posed = mesh.evaluated_get(evaluated)
        vertices_z.extend((posed.matrix_world @ vertex.co).z for vertex in posed.data.vertices)
    # The welted shoes are rigid objects parented under the foot bones.
    # The hem of the skinned trousers is above the actual floor.
    soles = [part for part in obj.children_recursive
             if part.type == "MESH" and part.name.startswith("Outsole")]
    for sole in soles:
        posed = sole.evaluated_get(evaluated)
        vertices_z.extend((posed.matrix_world @ vertex.co).z for vertex in posed.data.vertices)
    if soles:
        info["soles"] = len(soles)
    if vertices_z:
        info["height_m"] = round(max(vertices_z) - min(vertices_z), 3)
        info["ground_z_m"] = round(min(vertices_z), 3)
    rigs.append(info)
print(json.dumps({"scene": scene.name, "frame": scene.frame_current, "up": "+Z", "rigs": rigs}, indent=2))
if not rigs or any(report["missing"] or not report["meshes"] or
                   not 1.55 <= report.get("height_m", 0) <= 1.95 for report in rigs):
    raise RuntimeError("Workshop armature or evaluated dimensions are invalid")

if "Governor · calibration jig" in scene.objects:
    for side, handle in (("r", "Ratchet screwdriver"), ("l", "Governor · clamp")):
        centre = scene.objects[f"{side} fitted glove"].matrix_world.translation
        axis = scene.objects[handle].matrix_world.translation
        error = (centre - axis).length
        print(f"{side} grip to {handle}: {error * 1000:.5f} mm")
        if error >= .001:
            raise RuntimeError("Glove slipped off the tool during export")
