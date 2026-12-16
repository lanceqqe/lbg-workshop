"""Bake the two CC0 Blender Studio multires heads for the workshop rigs.

blender -b -noaudio -Y human_base_meshes_bundle.blend -P tools/sculpt-heads.py
Uses the Blender Studio Human Base Meshes 1.4.1 bundle. No linked scenes,
pose data or scripts from the source file are exported. Units here are mm.
"""
import json
import math
import os
from pathlib import Path
import struct
import zlib

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

media = Path(__file__).resolve().parents[1] / 'public' / 'media'
samples = int(os.environ.get('PORTRAIT_SAMPLES', '96'))


def pigment_cage():
    """Only transfer the UV coordinates of the six clean pigment plates."""
    glb = (media / 'mechanic.glb').read_bytes()
    end = 20 + struct.unpack_from('<I', glb, 12)[0]
    doc = json.loads(glb[20:end])
    skin = next(p for p in doc['meshes'][0]['primitives']
                if doc['materials'][p['material']]['name'] == 'Skin')

    def read(index):
        accessor = doc['accessors'][index]
        view = doc['bufferViews'][accessor['bufferView']]
        fmt = {5123: '<u2', 5125: '<u4', 5126: '<f4'}[accessor['componentType']]
        start = end + 8 + view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
        return np.frombuffer(glb[start:start + view['byteLength']], dtype=fmt).reshape(accessor['count'], -1)

    xyz = read(skin['attributes']['POSITION']) * 1000 - [0, 1659, 0]
    uv = read(skin['attributes']['TEXCOORD_0'])
    tri = read(skin['indices']).reshape(-1, 3)
    tri = tri[np.all((uv[tri, 0] > .63) & (uv[tri, 1] > .17) & (uv[tri, 1] < .86), axis=1)]
    tree = BVHTree.FromPolygons(xyz.tolist(), tri.tolist(), all_triangles=True)
    a, b, c = xyz[tri, :2].transpose(1, 0, 2)
    inverse = np.linalg.pinv(np.stack((b-a, c-a), axis=-1))

    def project(x, y):
        hit, _, k, _ = tree.ray_cast((x, y, 250), (0, 0, -1), 230)
        if hit is None:
            return (0, 0)
        s, t = inverse[k] @ ([x, y] - a[k])
        u, v, w = uv[tri[k]]
        return u * (1-s-t) + v * s + w * t
    return project


def head(name):
    """Apply multires and register the two corneal centres in a common frame."""
    original = bpy.data.objects[name]
    eyes = [bpy.data.objects[name + '.eye.' + side].matrix_world.translation for side in ('R', 'L')]
    centre = (eyes[0] + eyes[1]) * .5
    right = (eyes[1] - eyes[0]).normalized()
    front = Vector((0, 0, 1)).cross(right).normalized() * -1
    up = right.cross(front) * -1
    basis = np.array([right, up, front])
    original.modifiers[0].levels = 2
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    obj = original.evaluated_get(deps)
    mesh = obj.to_mesh()
    points = np.empty(len(mesh.vertices) * 3, np.float32)
    mesh.vertices.foreach_get('co', points)
    world = points.reshape(-1, 3) @ np.array(obj.matrix_world.to_3x3()).T
    points = (world + np.array(obj.matrix_world.translation - centre)) @ basis.T * 1000
    mesh.calc_loop_triangles()
    index = np.empty(len(mesh.loop_triangles)*3, np.int32)
    mesh.loop_triangles.foreach_get('vertices', index)
    tris = index.reshape(-1, 3)
    obj.to_mesh_clear()
    # The entire cut sits under the shirt collar in all working poses.
    tris = tris[np.min(points[tris, 1], axis=1) > -170]
    used, remap = np.unique(tris, return_inverse=True)
    return points[used], remap.reshape(-1, 3)


def bake(v, f, female, project):
    tree = BVHTree.FromPolygons(v.tolist(), f.tolist(), all_triangles=True)
    a, b, c = v[f].transpose(1, 0, 2)
    face_normal = np.cross(b-a, c-a)
    normals = np.zeros_like(v)
    for k in range(3):
        np.add.at(normals, f[:, k], face_normal)
    normals /= np.maximum(1e-12, np.linalg.norm(normals, axis=1))[:, None]
    # Cosine-weighted hemisphere, 22 mm range. This preserves subtle contact
    # inside the nostrils, helix and eyelid folds, independent of key light.
    rays = []
    for i in range(samples):
        a = i * 2.39996323
        r = math.sqrt((i+.5) / samples)
        rays.append((r * math.cos(a), r * math.sin(a), math.sqrt(1-r*r)))
    up = Vector((0, 0, 1))
    occ = np.zeros(len(v))
    uv = np.zeros((len(v), 2))
    mouth_y = -67.66 if female else -71.35
    for i, (x, y, z) in enumerate(v):
        if z > -56 and -140 < y < 62:
            sample_y = np.interp(y, [-135, mouth_y, -41, -9, 0, 58], [-151, -96.55, -56, -10, 0, 58])
            uv[i] = project(x, sample_y)
        if z < -123 or y > 62 or y < -129:
            continue
        n = Vector(normals[i])
        rot = up.rotation_difference(n)
        origin = Vector(v[i]) + n * .092
        shadow = 0.
        for ray in rays:
            t = tree.ray_cast(origin, rot @ Vector(ray), 22.)[3]
            if t is not None:
                shadow += 1 - (t/22.)**2
        occ[i] = shadow / samples
    # Filter sample speckle along the surface, never across lips or eyelids.
    corners = f.ravel()
    for _ in range(2):
        neighbours = np.bincount(corners, np.repeat(occ[f].mean(axis=1), 3))
        occ += .65 * (neighbours / np.bincount(corners) - occ)
    assert len(v) < 65535
    words = np.empty((len(v), 6), '<u2')
    words[:, :3] = np.round(v * 128).astype('<i2').view('<u2')
    words[:, 3:5] = np.clip(np.round(uv * 65535), 0, 65535)
    words[:, 5] = np.round(occ * 255)
    # Delta coding places the tightly clustered multires vertices together.
    vert = np.diff(words, axis=0, prepend=np.zeros((1, 6), '<u2'))
    indices = np.diff(f.astype('<u2'), axis=0, prepend=np.zeros((1, 3), '<u2'))
    print('Portrait', len(v), 'vertices,', len(f), 'triangles,', samples, 'rays', flush=True)
    return struct.pack('<II', len(v), len(f)) + vert.T.tobytes() + indices.T.tobytes()


project = pigment_cage()
data = bytearray(b'LBG1')
for body in ('male', 'female'):
    data += bake(*head('GEO-body_' + body + '_realistic'), body == 'female', project)
result = zlib.compress(data, 9)
(media / 'portraits.bin').write_bytes(result)
print('Saved portraits.bin', len(result), 'bytes')
