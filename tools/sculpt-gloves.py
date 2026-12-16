"""Prepare the continuous CC0 Blender Studio hand for the LBG glove maker.

blender -b -noaudio -Y human_base_meshes_bundle.blend -P tools/sculpt-gloves.py
Run on Human Base Meshes 1.4.1. All dimensions below are millimetres.
"""
from pathlib import Path
import struct
import zlib

import bpy
import numpy as np


obj = bpy.data.objects['Hand  - Realistic']
obj.modifiers[0].levels = 1
smooth = obj.modifiers.new('Leather covers the nail beds', 'SMOOTH')
smooth.factor = .43
smooth.iterations = 2
refine = obj.modifiers.new('Glove support loops', 'SUBSURF')
refine.levels = 1
bpy.context.view_layer.update()
evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
mesh = evaluated.to_mesh()
mesh.calc_loop_triangles()
points = np.empty(len(mesh.vertices)*3, np.float32)
normals = np.empty_like(points)
indices = np.empty(len(mesh.loop_triangles)*3, np.int32)
mesh.vertices.foreach_get('co', points)
mesh.vertices.foreach_get('normal', normals)
mesh.loop_triangles.foreach_get('vertices', indices)
evaluated.to_mesh_clear()

# X towards thumb, -Y towards fingertips, Z towards back of hand.
p = points.reshape(-1, 3)[:, [0, 2, 1]] * [1000, 1000, -1000]
n = normals.reshape(-1, 3)[:, [0, 2, 1]] * [1, 1, -1]
f = indices.reshape(-1, 3)
f = f[np.all(p[f, 1] < 49., 1)]
used, index = np.unique(f, return_inverse=True)
p, n, f = p[used], n[used], index.reshape(-1, 3)
assert len(p) < 65535
# Cut a single skin with real interdigital webs. The cuff goes under
# the sleeve. Do not retain the forearm cap from the sculpting asset.
leather = p + n * (1.22 + 1.96 * np.clip((p[:, 1:2]+97.)/90., 0, 1))
words = np.rint(leather*128.).astype('<i2').view('<u2')
def delta(v):
    return np.diff(v.astype('<u2'), axis=0, prepend=np.zeros((1, 3), '<u2')).T.tobytes()

data = struct.pack('<4sII', b'LBG2', len(p), len(f)) + delta(words) + delta(f)
result = zlib.compress(data, 9)
file = Path(__file__).resolve().parents[1] / 'public' / 'media' / 'glove.bin'
file.write_bytes(result)
print('Glove:', len(p), 'vertices,', len(f), 'triangles,', len(result), 'bytes')
