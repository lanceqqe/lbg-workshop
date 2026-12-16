"""Bake the workshop head shapes into our existing GLB. Requires NumPy.

Argument is the makehuman/data directory in MakeHuman Community
a8bc2d54ff0ac92e78ff71431b1023eda42bf482 (hm08). Sources used here have
an explicit CC0 header. The web renderer needs only the baked GLB.
"""
from functools import lru_cache
import json
from pathlib import Path
import struct
import sys
import numpy as np

MEDIA = Path(__file__).resolve().parents[1] / "public/media/mechanic.glb"
SCALE = 105.0  # mm per unit in the LBG blockout
ORIGIN = np.array([0, 8.176, 0])


def smooth(x, start, end):
    v = np.clip((x-start)/(end-start), 0, 1)
    return v*v*(3-2*v)


def read_glb(source):
    data = source.read_bytes()
    magic, version, size, n, kind = struct.unpack_from("<4sIII4s", data)
    assert magic == b"glTF" and version == 2 and kind == b"JSON" and size == len(data)
    scene = json.loads(data[20:20+n])
    return scene, data[28+n:]


def skin_primitive(scene):
    return next(p for m in scene["meshes"] for p in m["primitives"]
                if scene["materials"][p["material"]]["name"] == "Skin")


class Pattern:
    def __init__(self, path, source):
        self.path = path
        base = (path/"3dobjs/base.obj").read_text()
        assert "CC0" in base and "basemesh hm08" in base
        self.mesh = np.array([line.split()[1:4] for line in base.splitlines()
                              if line.startswith("v ")], dtype=float)
        self.scene, self.buffer = read_glb(source)
        self.prim = skin_primitive(self.scene)
        accessor = self.scene["accessors"][self.prim["attributes"]["POSITION"]]
        view = self.scene["bufferViews"][accessor["bufferView"]]
        self.neutral = np.frombuffer(self.buffer, "<f4", accessor["count"]*3,
                                     view["byteOffset"]).reshape(-1, 3)*1000.
        # Recover hm08 indices from the exact authored shape. This handles
        # duplicated texture seams without relying on GLTFLoader ordering.
        blend = .38*smooth(self.mesh[:, 1], 6.21, 7.36)
        authored = self.mesh+self.target("macrodetails/caucasian-male-young")*blend[:, None]
        authored = np.array((authored+ORIGIN)*.105, dtype="<f4")*1000.
        lookup = {tuple(point): k for k, point in enumerate(authored)}
        self.indices = np.array([lookup[tuple(p)] for p in self.neutral])
        assert len(self.indices) == 4539
        self.neutral = self.neutral.astype(float)
        self.base = (self.mesh[self.indices]+ORIGIN)*SCALE
        index = self.scene["accessors"][self.prim["indices"]]
        view = self.scene["bufferViews"][index["bufferView"]]
        triangles = np.frombuffer(self.buffer, "<u2", index["count"], view["byteOffset"])
        self.quads = self.indices[triangles.reshape(-1, 6)[:, [0,1,2,5]]]

    @lru_cache(None)
    def target(self, name):
        lines = (self.path/"targets"/(name+".target")).read_text()
        if "CC0" not in lines or "basemesh hm08" not in lines:
            raise ValueError(f"Unverified target {name}")
        delta = np.zeros_like(self.mesh)
        for line in lines.splitlines():
            if line and line[0].isdigit():
                k, x, y, z = line.split()
                delta[int(k)] = (float(x), float(y), float(z))
        return delta

    def change(self, name):
        return self.target(name)[self.indices]*SCALE

    def shape(self, base, details):
        # The source macro targets change height as well as face shape.
        # Register both orbital rims to the workshop eye rig in millimetres.
        form = self.base.copy()
        assert abs(sum(base.values())-1.) < 1e-6
        for key, weight in base.items():
            form += weight*self.change("macrodetails/"+key)
        for key, weight in details.items():
            for side in ("l-", "r-") if key.startswith(("ear-", "cheek-", "eye-")) else ("",):
                region = key.split("-")[0]
                if region in ("eye", "ear"):
                    region += "s"
                form += weight*.56*self.change(region+"/"+side+key)
        delta = form-self.neutral
        x, y, z = self.neutral.T
        u, v = abs(x), y-1659
        eye = (abs(u-32) < 14) & (abs(v) < 6) & (z > 144)
        delta[:, 1:] -= np.median(delta[eye, 1:], axis=0)
        delta[:, 0] -= np.sign(x)*np.median(np.sign(x[eye])*delta[eye, 0])*smooth(u, 1, 25)*.46
        # The crown fits under the original millinery. Keep the chest
        # seam and sliding eyelids absolutely stationary across the cast.
        rim = (1-smooth(abs(u-32), 14, 23))*(1-smooth(abs(v), 9, 20))*smooth(z, 115, 137)
        collar = smooth(v, -210, -139)*smooth(z+.64*u, -12, 118)
        collar = np.maximum(collar, smooth(v, -121, -32))
        fade = collar*(1-smooth(v, 21, 86))*(1-rim)
        delta *= fade[:, None]
        role = next(k for k, item in CAST.items() if item[0] == base)
        delta = self.sculpt(role, delta)
        delta = self.fair(delta)
        delta = self.lips(role, delta)
        if not np.all(np.isfinite(delta)) or np.max(np.abs(delta)) >= 64:
            raise ValueError(f"Invalid head shape {base}")
        return delta


    def fair(self, delta):
        # Relax the control polygons (before subdivision), not just the
        # fine triangles. Keep both edges of an eyelid, the vermilion and
        # concha intact. Weld the texture cuts for this entire operation.
        ids, first, rev = np.unique(self.indices, return_inverse=True, return_index=True)
        quad = np.searchsorted(ids, self.quads)
        i, j = quad.ravel(), np.roll(quad, 1, axis=1).ravel()
        ref = self.neutral[first]
        x, y, z = ref.T
        x, y = abs(x), y-1659
        pts = ref+delta[first]
        dist = np.maximum(1, np.linalg.norm(pts[i]-pts[j], axis=1))
        w = 1/dist
        total = np.bincount(i, w, minlength=len(ids))
        weight = w/np.maximum(total[i], 1.e-6)
        face = smooth(z, 69, 108)
        temple = smooth(z, -24, 28)*smooth(y, -175, -111)
        eye = (1-smooth(abs(x-32), 11, 24))*(1-smooth(abs(y), 6, 21))*face
        mouth = (1-smooth(x, 22, 38))*(1-smooth(abs(y+96), 10, 25))*face
        nose = (1-smooth(x, 12, 24))*(1-smooth(abs(y+56), 9, 22))*face
        ear = smooth(x, 63, 76)*(1-smooth(z, 63, 79))*(1-smooth(y, 6, 25))
        bridge = np.exp(-(x/15)**2-((y+20)/29)**2)*face
        amount = .50*temple*(1-np.maximum.reduce([mouth, eye, .88*nose, .83*ear, .5*bridge]))
        amount *= 1-smooth(y, 46, 84)
        amount[total==0]=0
        for iteration in range(7):
            lap = np.array([np.bincount(i, weight*d[j], minlength=len(ids)) for d in pts.T]).T-pts
            # A small compensating pass limits shrinkage of the cheekbones.
            pts += lap*amount[:, None]*(1. if iteration%2 == 0 else -.40)
        return pts[rev]-self.neutral

    def lips(self, role, delta):
        # Follow the actual upper and lower rings. A simple distance from
        # the mouth centre moves both rims the same way, leaving a gap.
        # The upper ring has twice as many control points as the lower.
        neighbours, adjacent = {}, {}
        for face in self.quads:
            for a, b in zip(face, np.roll(face, 1)):
                neighbours.setdefault(a, set()).add(b)
                neighbours.setdefault(b, set()).add(a)
                adjacent.setdefault(a, []).append(face)
        pts = self.neutral+delta-[0.,1659.,0.]
        index = {k:i for i,k in enumerate(self.indices)}
        height, depth, width, roll = MOUTHS[role][:4]
        # From Cupid's bow, around the mouth opening, to the lower roll.
        sections = [(466, .96, 4.3), (467, .77, 4.7), (509, .53, 4.1),
                    (468, .25, 2.7), (474, .015, .70), (520, .04, -2.3),
                    (523, -.06, -2.6), (493, -.04, -.48), (494, -.22, .97),
                    (513, -.43, 2.14), (495, -.72, 2.88), (496, -1.08, 3.28),
                    (492, -1.48, 1.52)]
        for row, v, projection in sections:
            for side in (-1, 1):
                prev = None
                k = row
                for step in range(16):
                    i = index[k]
                    x = abs(self.neutral[i,0])
                    u = min(x/24.2, 1)
                    ease = 1-smooth(u, .7, 1.)
                    if ease <= 0:
                        break
                    bow = .88*np.exp(-((u-.35)/.26)**2)-.42*np.exp(-(u/.22)**2)
                    y = -height+.62*bow+.35*u*u
                    y += v*roll*(1-u*u*.73)+max(0., v)*.84*bow
                    z = depth-7.5*u*u+projection*(1-.63*u*u)
                    if step or side < 0:
                        pts[i,1:] += ease*(np.array([y,z])-pts[i,1:])
                    if prev is None:
                        next_k = max(neighbours[k], key=lambda j:side*self.neutral[index[j],0])
                    else:
                        opposite = neighbours[k]-{v for f in adjacent[k] if prev in f for v in f}
                        if len(opposite) != 1:
                            break
                        next_k = opposite.pop()
                    prev, k = k, next_k
        return pts[[index[i] for i in self.indices]]+[0,1659,0]-self.neutral

    def sculpt(self, role, delta):
        # Loft a continuous deformation field from profile and 3/4 landmarks.
        # These are absolute measurements in the rig's neutral frame. A point
        # on the temple has a broad influence. A point on the lips follows
        # the two local loops without pulling the tip of the nose with it.
        shape = self.neutral+delta-[0., 1659., 0.]
        pts = {i: k for k, i in enumerate(self.indices)}
        knots, pulls = [], []

        def pin(index, x=None, y=None, z=None):
            i = pts[index]
            aim = [shape[i, d] if n is None else n for d, n in enumerate((x,y,z))]
            for side in (1, -1) if self.neutral[i, 0] > .01 else (1,):
                knots.append((self.neutral[i]-[0, 1659, 0])*[side, 1, 1])
                pulls.append((aim-shape[i])*[side, 1, 1])

        # Maintain the seating of the eye globes while relaxing the steep
        # plane directly above the inner corner of the eye.
        for point in (7029, 11932, 10411, 7570, 11993, 12044, 12072, 7488):
            pin(point)
        pin(220, 0, 15, 158 if role != 2 else 156)
        pin(6980, 27, 21, 156 if role != 2 else 155)
        pin(132, 0, 2, 153 if role != 7 else 151)
        pin(7609, 16, -21, 150)
        depth, tip, length, flare, slope, alar = NOSES[role]
        pin(134, 0, -4, 154 if role != 7 else 151)
        pin(164, 0, -16, depth)
        pin(201, 0, -25, depth+.48*(tip-depth)+slope)
        pin(294, 0, -length+4, tip-.46)
        pin(297, 0, -length, tip)
        pin(312, 0, -length-7, tip-8.5)
        pin(343, 0, -length-11, alar+4.4)
        pin(7045, flare*.55, -length+.7, tip-4.9)
        pin(7106, flare*.68, -length-3, alar+6)
        pin(7080, flare, -length-1, alar)
        pin(11750, flare+4.3, -length-6, alar-4)

        # Mouth width and chin projection vary separately. Give the lower
        # lip space to turn under before the plane of the chin begins.
        height, lip, half, roll, chin, point, span = MOUTHS[role]
        pin(455, 0, -height+roll, lip+4.6)
        pin(474, 0, -height, lip)
        pin(495, 0, -height-.84*roll, lip+2.9)
        pin(491, 0, -height-16, point-3)
        pin(733, 0, -chin+20, point)
        pin(732, 0, -chin, point-13)
        pin(7217, 8, -height+roll+.6, lip+3.1)
        pin(7227, 8.6, -height+.45, lip-.6)
        pin(7208, half*.78, -height+.65*roll, lip-1.6)
        pin(7176, half, -height+.21, lip-6.4)
        pin(7184, half+3, -height, lip-8.6)
        pin(11823, span, -chin+16, point-7.3)
        pin(7466, span*.62, -chin+2.66, point-20)

        # Carry the zygomatic arch onto the lower cheek in a soft S.
        # Set the mandible back at its angle, not at the mouth corners.
        cheek, mass, corner, rise, turn = JAWS[role]
        pin(11667, 37, -31, 145+mass*.60)
        pin(11681, 52, -32, 139+mass)
        pin(11815, cheek, -35, 105)
        pin(11847, cheek+1.6, -45, 93)
        pin(11767, cheek-8.8, -54, 129+mass)
        pin(11754, 39+mass*.27, -60, 142+mass*.94)
        pin(11850, .5*(corner+cheek)+1, -69, 94)
        pin(7691, corner+2.2, -74, 66)
        pin(7457, corner-3.5, -rise, 105+turn)
        pin(7595, corner-5.0, -rise-4, 101+turn)
        pin(7594, corner-10, -rise-10, 99+turn)
        pin(7695, corner-4, -rise-4, 81)
        pin(11822, .58*corner+7.5, -height-11, 137+mass)
        pin(11834, .44*corner+9.4, -chin+19, 130+mass)
        pin(7501, .53*corner, -chin+10, 99)
        pin(7471, corner-7.8, -106, 49)

        # Two length scales in a regularised radial basis. The positive
        # diagonal keeps neighbourhoods soft where the loops are very close.
        def kernel(a, b):
            d2 = np.sum((a[:, None, :]-b[None, :, :])**2, axis=2)
            return .74*np.exp(-d2/1440)+.26*np.exp(-d2/222)
        knots = np.array(knots)
        matrix = kernel(knots, knots)
        coef = np.linalg.solve(matrix+np.eye(len(knots))*.021, pulls)
        ref = self.neutral-[0, 1659, 0]
        shift = kernel(ref, knots) @ coef
        x, y, z = ref.T
        eye = (1-smooth(abs(abs(x)-32), 14, 23))*(1-smooth(abs(y), 8, 19))*smooth(z, 115, 137)
        return delta+shift*((1-eye)*smooth(y, -200, -165)*(1-smooth(y, 36, 75)))[:, None]


# Nasal bridge depth, tip depth, tip drop, half-width, dorsum, alar base.
NOSES = {
    1: (163, 180, 43, 18.3,  1.5, 155),
    2: (160, 174, 36, 15.0, -1.6, 155),
    4: (158, 175, 40, 20.6, -.24, 156),
    5: (162, 179, 42, 16.3,  1.1, 155),
    7: (157, 172, 39, 17.7, -.75, 153),
    9: (163, 181, 44, 17.1,   .0, 156),
}
# Lip seam drop, depth, half-width, upper roll, chin drop, depth, half-width.
MOUTHS = {
    1: (73, 156, 25.5, 5.4, 115, 155, 23.8),
    2: (67, 159, 24.7, 8.6, 108, 153, 20.7),
    4: (71, 163, 27.1, 9.1, 117, 161, 24.2),
    5: (73, 158, 25.9, 6.7, 116, 158, 23.6),
    7: (70, 157, 24.1, 7.4, 112, 154, 21.3),
    9: (75, 159, 25.2, 6.8, 120, 157, 24.8),
}
# Malar width, cheek projection, jaw angle width, drop, depth.
JAWS = {
    1: (70, 3.2, 61, 87, -2),
    2: (65, 2.3, 52, 79,  5),
    4: (71, 1.4, 62, 89, -2),
    5: (68, 0.3, 58, 84,  1),
    7: (70, 2.8, 56, 83,  3),
    9: (69, -.8, 60, 88, -2),
}


CAST = {
    1: ({"caucasian-male-old": .88, "caucasian-male-young": .12}, {
        "head-round": .54, "head-fat-incr": .77, "forehead-temple-decr": .37,
        "head-scale-vert-incr": .14, "cheek-volume-incr": .55, "cheek-trans-down": .65,
        "ear-scale-vert-incr": .43, "ear-lobe-incr": .65, "ear-rot-forward": .23,
        "nose-width2-incr": .56, "nose-point-width-incr": .71, "nose-hump-incr": .49,
        "nose-point-down": .49, "nose-scale-depth-incr": .42, "mouth-laugh-lines-in": .52,
        "mouth-upperlip-height-decr": .37, "mouth-scale-horiz-incr": .23,
        "chin-width-incr": .38, "chin-prominent-decr": .31, "chin-height-incr": .27,
        "eye-bag-incr": .63, "eyebrows-trans-down": .24,
    }),
    2: ({"caucasian-female-young": .9, "asian-female-young": .1}, {
        "head-invertedtriangular": .46, "head-oval": .28, "head-scale-horiz-decr": .16,
        "forehead-trans-backward": .34, "cheek-volume-incr": .48, "cheek-bones-incr": .29,
        "nose-curve-concave": .62, "nose-scale-depth-decr": .52, "nose-point-up": .30,
        "nose-scale-horiz-decr": .24, "chin-width-decr": .71, "chin-prominent-incr": .18,
        "chin-height-incr": .31, "mouth-lowerlip-volume-incr": .36,
        "mouth-upperlip-volume-incr": .41, "mouth-cupidsbow-incr": .49,
        "mouth-angles-up": .44, "mouth-scale-horiz-incr": .22, "eyebrows-trans-up": .36,
        "ear-scale-decr": .38, "ear-rot-backward": .17,
    }),
    4: ({"african-male-young": .83, "caucasian-male-young": .17}, {
        "head-scale-horiz-incr": .34, "head-round": .4, "chin-bones-incr": .4,
        "chin-prominent-incr": .26, "cheek-bones-incr": .38, "ear-rot-backward": .28,
        "nose-scale-depth-decr": .22, "nose-base-up": .21, "nose-width2-incr": .24,
        "nose-flaring-incr": .32, "mouth-scale-horiz-incr": .29,
        "mouth-angles-up": .25, "eyebrows-angle-down": .18,
    }),
    5: ({"caucasian-male-young": .8, "caucasian-male-old": .2}, {
        "head-scale-vert-incr": .35, "head-diamond": .36, "head-fat-decr": .26,
        "forehead-temple-decr": .32, "chin-width-decr": .26, "chin-cleft-incr": .38,
        "chin-prominent-incr": .32, "cheek-trans-up": .29, "cheek-inner-decr": .32,
        "ear-rot-forward": .21, "nose-hump-incr": .63, "nose-curve-convex": .29,
        "nose-point-down": .41, "nose-scale-depth-incr": .17, "mouth-trans-down": .15,
        "mouth-scale-horiz-incr": .34, "mouth-laugh-lines-in": .29,
    }),
    7: ({"asian-male-young": .86, "asian-male-old": .14}, {
        "head-round": .53, "head-scale-vert-decr": .11, "cheek-volume-incr": .46,
        "cheek-trans-up": .32, "chin-width-decr": .41, "chin-triangle": .18,
        "ear-wing-incr": .24, "mouth-scale-horiz-decr": .19, "mouth-angles-up": .18,
        "mouth-cupidsbow-decr": .39, "nose-curve-concave": .35, "nose-flaring-decr": .31,
        "eyebrows-angle-up": .17, "eyebrows-trans-up": .27,
    }),
    9: ({"caucasian-male-old": .43, "caucasian-male-young": .57}, {
        "head-oval": .56, "head-scale-vert-incr": .43, "cheek-inner-decr": .57,
        "cheek-bones-incr": .43, "chin-width-incr": .54, "chin-cleft-incr": .51,
        "mouth-scale-horiz-incr": .41, "mouth-angles-down": .21, "nose-greek-incr": .53,
        "nose-scale-vert-incr": .25, "nose-width1-decr": .33, "nose-curve-convex": .29,
        "eyebrows-angle-down": .36, "ear-lobe-incr": .25,
    }),
}


def bake(pattern, destination):
    # The original file ends with two jacket textures followed by two
    # maps of the injured face. Neither skin map belongs to this cast.
    g = pattern.scene
    material = g["materials"][pattern.prim["material"]]
    material["pbrMetallicRoughness"] = dict(baseColorFactor=[.57, .33, .22, 1],
                                          metallicFactor=0, roughnessFactor=.62)
    material.pop("normalTexture", None)
    assert [i["name"] for i in g["images"][:2]] == ["coat-color.jpg", "coat-normal.jpg"]
    assert g["images"][1]["bufferView"] == 33
    assert all(a["bufferView"] < 32 for a in g["accessors"][:32])
    g["images"] = g["images"][:2]
    g["textures"] = g["textures"][:2]
    g["accessors"] = g["accessors"][:32]
    g["bufferViews"] = g["bufferViews"][:34]
    end = g["bufferViews"][-1]
    blob = bytearray(pattern.buffer[:end["byteOffset"]+end["byteLength"]])
    blob.extend(bytes(-len(blob) % 4))
    attributes = pattern.prim["attributes"]
    for name in list(attributes):
        if name.startswith("_LBG_"):
            del attributes[name]
    for role, recipe in CAST.items():
        name = f"_LBG_HEAD_{role}"
        # Signed shorts in a 64 mm range, four-byte aligned. The fourth
        # channel pads each vertex. No additional mesh or draw call.
        values = np.zeros((len(pattern.indices), 4), dtype="<i2")
        delta = pattern.shape(*recipe)
        values[:, :3] = np.rint(delta*(32767/64))
        assert np.max(abs(values[:, :3]*(64/32767)-delta)) < .001
        block = values.tobytes()
        slot = len(g["bufferViews"])
        g["bufferViews"].append(dict(buffer=0, byteLength=len(block), byteOffset=len(blob),
                                     byteStride=8, target=34962))
        blob.extend(block)
        attributes[name] = len(g["accessors"])
        g["accessors"].append(dict(bufferView=slot, componentType=5122,
                                    type="VEC3", count=len(values), normalized=True))
    g["buffers"][0]["byteLength"] = len(blob)
    js = json.dumps(g, ensure_ascii=False, separators=(",", ":")).encode()
    js += b" "*(-len(js) % 4)
    header = struct.pack("<4sIII4s", b"glTF", 2, 28+len(js)+len(blob), len(js), b"JSON")
    data = header+js+struct.pack("<I4s", len(blob), b"BIN\0")+blob
    print(f"{len(CAST)} fitted shapes, {len(pattern.indices)} vertices, {len(data)} bytes")
    if destination.exists() and destination.read_bytes() == data:
        print("Already up to date.")
        return
    staging = destination.with_suffix(".glb.tmp")
    staging.write_bytes(data)
    staging.replace(destination)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Pass the directory containing MakeHuman 3dobjs and targets.")
    bake(Pattern(Path(sys.argv[1]), MEDIA), MEDIA)
