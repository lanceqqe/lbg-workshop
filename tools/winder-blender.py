"""Bake a copy of Worker from CMU ASF/AMC. Run in Blender on art/mechanic.blend."""
import json
import math
import re
from pathlib import Path

import bpy
from mathutils import Euler, Quaternion, Vector

root = Path(__file__).resolve().parents[1]
source = root / 'art/mocap/winder'
scene = bpy.context.scene
rig = bpy.data.objects['Worker']
assert Path(bpy.data.filepath).resolve() == root / 'art/mechanic.blend'
assert len(rig.data.bones) == 59 and not bpy.data.actions
scene.render.fps = 60
source_fps = 120
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(source / 'winder.blend'))
up = Vector((0, 1, 0))
x_axis = Vector((1, 0, 0))
forward = Vector((0, 0, 1))
rest = rig.data.bones
pose = rig.pose.bones
# The rest axes of every Worker bone are Y-up, +Z forward in bone space.
def offset(name):
    b = rest[name]
    return b.parent.matrix_local.inverted() @ b.head_local

def angles(values):
    return Euler(tuple(math.radians(float(v)) for v in values[:3]), 'XYZ').to_quaternion()

def capture(take, first, last):
    asf = (source / (take.split('_')[0] + '.asf')).read_text()
    skeleton, tree = asf.split(':hierarchy')
    bones = {}
    for block in skeleton.split(':bonedata')[1].split('begin')[1:]:
        fields = {line.split()[0]: line.split()[1:] for line in block.splitlines() if line.strip()}
        bones[fields['name'][0]] = (angles(fields['axis']), fields.get('dof', []),
            Vector(tuple(map(float, fields['direction']))) * float(fields['length'][0]) * (.0254/.45))
    hierarchy = [line.split() for line in tree.strip().splitlines()[1:-1]]
    frames = re.split(r'(?m)^\d+\s*$', (source / (take + '.amc')).read_text())
    for frame in range(first, last+1):
        data = {name: list(map(float, numbers)) for name, *numbers in
                (line.split() for line in frames[frame].strip().splitlines())}
        r = {'root': angles(data['root'][3:])}
        p = {'root': Vector(data['root'][:3]) * (.0254/.45)}
        for parent, *children in hierarchy:
            for name in children:
                axis, dof, vector = bones[name]
                values = dict(zip(dof, data.get(name, [])))
                local = angles([values.get(k, 0) for k in ('rx','ry','rz')])
                r[name] = r[parent] @ axis @ local @ axis.inverted()
                p[name] = p[parent] + r[name] @ vector
        yield p, r

def yaw(q):
    v = q @ forward
    return math.atan2(v.x, v.z)

def aim(child, direction, parent):
    # Tails in this rig point up even at the elbow. Use child joint centres.
    return offset(child).rotation_difference(parent.inverted() @ direction)

def transfer(name, frames):
    walking = name in ('Stride', 'QuickStep')
    turning = name.startswith('Pivot')
    mirror = name == 'PivotR'
    start, end = (yaw(f[1]['root']) for f in (frames[0],frames[-1]))
    arc = math.remainder(end - start, math.tau)
    positions = [p['root'] for p, r in frames]
    height = sum(v.y for v in positions) / len(positions)
    result = []
    for i,(p,r) in enumerate(frames):
        t = i/(len(frames)-1)
        # Remove travel in the floor plane. The route owns the absolute heading.
        heading = start + arc*t if turning else (math.radians(-47 if name == 'Stride' else 0) if walking else yaw(r['root']))
        basis = Quaternion(up, -heading)
        displacement = basis @ (p['root'] - positions[0].lerp(positions[-1], t))
        pos = Vector((displacement.x*.68, (p['root'].y-height)*.86, displacement.z*.42))
        hip = basis @ r['root']
        spine = r['root'].inverted() @ r['lowerback']
        chest = r['lowerback'].inverted() @ r['thorax']
        head = r['thorax'].inverted() @ r['head']
        q = {'pelvis':hip, 'spine':spine, 'chest':chest, 'head':head}
        for s,sign in [('l',1),('r',-1)]:
            def limb(a,b):
                return (basis @ (p[s+b] - p[s+a])).normalized()
            thigh, shin = limb('hipjoint','femur'),limb('femur','tibia')
            upper, lower = limb('clavicle','humerus'),limb('humerus','radius')
            thigh_q = aim(s+'_shin',thigh,hip)
            shin_q = aim(s+'_foot',shin,hip @ thigh_q)
            q[s+'_thigh'], q[s+'_shin'] = thigh_q, shin_q
            toe = limb('tibia','foot')
            pitch = math.atan2(-toe.y, math.hypot(toe.x,toe.z)) - .30
            shoe = Quaternion(up,math.atan2(toe.x,toe.z)) @ Quaternion(x_axis,pitch)
            q[s+'_foot'] = (hip @ thigh_q @ shin_q).inverted() @ shoe
            # Ease the elbows out around the tailored waistcoat. Keep the recorded
            # wrist arc, reserving a little flex even on the straightest backswing.
            if walking or turning:
                swing = math.atan2(upper.z,-upper.y)
                bend = upper.angle(lower)
                pitch = (swing+.14)*(1.53 if walking else 1.07) - .196
                # The wrist trails the elbow on the forward swing. Leave a
                # softer bend behind the hip, with room for a straight arm.
                flex = .433 + .78*(bend-.56) + .12*math.tanh(2.2*(pitch+.196))
                upper = Vector((sign*.22 + upper.x*.36, -math.cos(pitch), math.sin(pitch)))
                lower = Vector((sign*.01 + lower.x*.38,-math.cos(pitch+flex),math.sin(pitch+flex)))
            upper_q = aim(s+'_forearm',upper,basis @ r['thorax'])
            fore_q = aim(s+'_hand',lower,basis @ r['thorax'] @ upper_q)
            q[s+'_upper_arm'], q[s+'_forearm'] = upper_q, fore_q
        if mirror:
            pos.x *= -1
            q = {('lr'[k[0]=='l']+k[1:] if k[1]=='_' else k): Quaternion((v.w,v.x,-v.y,-v.z))
                 for k,v in q.items()}
        result.append((pos,q))
    if name == 'QuickStep':
        # The second actor uses a different spinal rest pose. Keep their
        # relative motion but remove the constant neck and pelvis offset.
        for key in ('pelvis','spine','chest','head'):
            mean = Quaternion(tuple(sum(q[key][j] for _,q in result) for j in range(4))).normalized()
            for _,q in result:
                q[key] = mean.inverted() @ q[key]
    if walking:
        # Share the seam correction between both ends of the measured stride.
        a,b = result[0],result[-1]
        delta_y = (b[0].y-a[0].y)*.5
        changes = {k:v.inverted() @ b[1][k] for k,v in a[1].items()}
        ramp = round(7 * source_fps / 30)
        for i,(pos,q) in enumerate(result):
            distance = min(i,len(result)-1-i)
            if distance >= ramp:
                continue
            w = .5*(1+math.cos(math.pi*distance/ramp))
            pos.y += (1 if i<ramp else -1)*delta_y*w
            for k in q:
                delta = changes[k]
                q[k] = q[k] @ Quaternion().slerp(delta if i<ramp else delta.inverted(), .5*w)
    return result

def resample(take, motion):
    """Zero-phase filter before decimation. Use both sides of a stride seam."""
    loop = take in ('Stride', 'QuickStep')
    last = len(motion) - 1
    step = source_fps // scene.render.fps
    assert last % step == 0
    sigma = source_fps * (.027 if loop else .032)
    span = math.ceil(3 * sigma)
    kernel = [math.exp(-.5 * (i / sigma)**2) for i in range(-span, span+1)]
    total = sum(kernel)
    for n in range(0, last+1, step):
        samples = []
        for i, weight in enumerate(kernel, n-span):
            pos, pose = motion[i % last if loop else min(last,max(0,i))]
            samples.append((weight/total, pos, pose))
        p = sum((pos*w for w,pos,_ in samples), Vector((0,0,0)))
        channels = {}
        for key, reference in motion[n][1].items():
            # q and -q represent the same orientation. Average only after
            # bringing the neighbours to the same quaternion hemisphere.
            weights = [(w if q[key].dot(reference) >= 0 else -w, q[key]) for w,_,q in samples]
            channels[key] = Quaternion(tuple(sum(w*q[i] for w,q in weights) for i in range(4))).normalized()
        yield p, channels

rig.animation_data_create()
tracks = {}
for name,take,first,last in [('Stride','69_01',265,405), ('QuickStep','144_33',3081,3225),
                             ('PivotL','69_16',193,385),
                             ('PivotR','69_16',193,385), ('ReachL','144_22',1243,1303),
                             ('ReachR','144_24',737,801)]:
    motion = list(resample(name,transfer(name,list(capture(take,first,last)))))
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    action['cmu'] = f'{take} {first}-{last}'
    rig.animation_data.action = action
    previous = {}
    for frame,(pos,rotations) in enumerate(motion,1):
        pose['pelvis'].location = pos
        pose['pelvis'].keyframe_insert('location',frame=frame)
        for key,q in rotations.items():
            if key in previous and previous[key].dot(q)<0:
                q.negate()
            previous[key] = q
            pose[key].rotation_mode = 'QUATERNION'
            pose[key].rotation_quaternion = q
            pose[key].keyframe_insert('rotation_quaternion',frame=frame)
    # Export evaluated Blender channels only. Position in 0.01 mm, rotations Q15.
    keys = list(previous)
    if name.startswith('Reach'):
        keys = [k for k in keys if k.startswith(name[-1].lower()+'_') and k.endswith('arm')]
    samples = {k:[] for k in keys}
    if not name.startswith('Reach'):
        samples['offset'] = []
    for frame in range(1,len(motion)+1):
        scene.frame_set(frame)
        evaluated = rig.evaluated_get(bpy.context.evaluated_depsgraph_get()).pose.bones
        for k in keys:
            q = evaluated[k].rotation_quaternion.normalized()
            samples[k].extend(round(x*32767) for x in (q.x,q.y,q.z,q.w))
        if 'offset' in samples:
            samples['offset'].extend(round(x*100000) for x in evaluated['pelvis'].location)
        if frame in (1, len(motion)//2, len(motion)):
            print(name, frame, [(k,tuple(round(x,3) for x in evaluated[k].head)) for k in
                               ('pelvis','l_foot','r_foot','l_hand','r_hand')])
    tracks[name] = samples
rig.animation_data.action = bpy.data.actions['Stride']
scene.frame_start, scene.frame_end = 1, len(tracks['Stride']['offset'])//3
scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(source / 'winder.blend'))
(root / 'src/workshop/winder-clips.json').write_text(json.dumps(tracks,separators=(',',':'))+'\n')
