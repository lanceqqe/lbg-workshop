"""Check the self-contained workshop snapshot after reopening the saved file."""
import json
import bpy

scene = bpy.context.scene
meshes = [obj for obj in scene.objects if obj.type == "MESH"]
cameras = {obj.name: obj.data for obj in scene.objects if obj.type == "CAMERA"}
lights = [obj for obj in scene.objects if obj.type == "LIGHT"]
images = [image for image in bpy.data.images if image.source == "FILE"]
unpacked = [image.name for image in images if not image.packed_file]
required = ["central-engine", "work-sign", "Isolator · handwheel", "Recorder · paper",
            "Prototype · sidereal movement", "Bench vice · lead screw"]
required += ["station-" + str(i) for i in range(1, 11)]
missing = [name for name in required if scene.objects.get(name) is None]
characters = [obj.name for obj in scene.objects if obj.type == "ARMATURE" or
              obj.name.startswith(("rigged-mechanic", "workshop-hand"))]
report = dict(meshes=len(meshes), lamps=len(lights), images=len(images),
              triangles=sum(len(o.data.loop_triangles) for o in meshes),
              cameras=list(cameras), missing=missing, characters=characters, unpacked=unpacked)
print("Workshop snapshot", json.dumps(report, ensure_ascii=False))
if missing or unpacked or characters or len(meshes) < 1000 or len(images) < 10:
    raise RuntimeError("The workshop snapshot is incomplete or contains a character")
if set(cameras) != {"Work", "About", "Bench", "Security"} or cameras["Bench"].shift_x != 0:
    raise RuntimeError("Incorrect camera rig")
