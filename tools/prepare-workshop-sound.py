"""Cut the local field recordings into browser assets. No network or synthesis."""
from array import array
from hashlib import sha256
import html
import json
from math import sqrt
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
SOURCES = ROOT / 'art/review/sound/sources'
OUT = ROOT / 'src/site/sounds'
RATE = 32000

# Start and end are seconds on the recording, including the natural decay.
# The optional third value is the overlap for a continuous loop.
CUTS = {
    'hall': {'hall': (4, 40, 1.0)},
    'engine': {'engine': (17.70, 49.95, .085)},
    'clock': {'tick': (10.565, 11.30), 'tock': (11.75, 12.35),
              'tick2': (12.826, 13.47), 'tock2': (14, 14.72)},
    # The drive turns alone after the final pass. Keep the old working
    # cycle in the bank for the audit, off the live friction bus.
    'press': {'press1': (3.78, 5.58), 'press2': (5.58, 7.38),
              'pressRoll': (.17, 3.83, .087), 'pressIdle': (42.49, 43.97, .17)},
    # Steady centres of three different paper slides, without either end
    # hitting the table. The contact at the nib is the paper side only.
    'paper': {'paper1': (3.99, 4.32), 'paper2': (.15, .79), 'paper3': (6.83, 7.74),
              'feedPaper': (.42, .613, .061), 'recorderPaper': (7.036, 7.329, .086),
              'paperEdge': (12.766, 12.975, .066)},
    'latch': {'release1': (30.35, 30.86), 'release2': (32.73, 33.22),
              'latch1': (31.41, 31.86), 'latch2': (33.77, 34.22)},
    'case': {'stone1': (1.34, 2.04), 'stone2': (2.46, 3.15), 'stone3': (3.64, 4.72),
             'wood1': (8.88, 9.85), 'wood2': (10.40, 11.15), 'wood3': (11.65, 12.48)},
    'fasteners': {'nut1': (4.25, 4.79), 'nut2': (7.8, 8.56), 'scatter': (30.22, 31.28)},
    'lathe': {'cut': (25.05, 32.9, .22), 'jam': (115.925, 116.80)},
    'steam': {'steam1': (.20, .88), 'steam2': (1.10, 1.66), 'vent': (1.88, 11.95)},
    'rupture': {'rupture': (1.45, 2.92)},
    'ratchet': {'tooth1': (.01, .24), 'tooth2': (3.59, 3.84),
                'crank': (5.40, 5.86), 'slack': (7.22, 7.56)},
    'sleeve': {'slide': (.62, 2.30), 'remove': (1.42, 2.30)},
    'solid': {'solid1': (5.37, 5.92), 'solid2': (7.65, 8.22), 'solid3': (10.35, 10.94)},
    'bolt': {'bolt1': (12.14, 12.83), 'bolt2': (15.19, 15.86)},
    'splash': {'splash': (.04, 2.32)},
    'rod': {'rod1': (5.13, 5.67), 'rod2': (1.83, 3.33), 'rod3': (28, 28.81)},
    'wind': {'wind': (20.45, 25.50)},
    'piston': {'piston1': (21.52, 24.56), 'piston2': (24.70, 27.85),
               'duplex': (19.12,25.44,.162)},
    'bubbles': {'bubbles1': (61, 64), 'bubbles2': (67, 70),
                'returnFlow': (48.23,56.62,.67), 'supplyFlow': (56.5,65.93,.71)},
    'stamp': {'stamp1': (3.79, 4.59), 'stamp2': (8.86, 9.69),
              'indexing': (1.79,3.66,.104)},
    'winder': {'winder': (28, 38, .15), 'journal': (40.2, 51.465, .42),
               'headLock': (53.998, 54.39)},
    'rolling': {'rolling': (4.9, 22.76, .84)},
    'spindle': {'spindle': (3, 13, .10)},
    'strain': {'strain': (.03, 1.74)},
    'wrench': {'keyA': (.65, 1.51), 'keyB': (3.99, 4.66), 'keyC': (7.05, 7.91),
               'keyD': (10.39, 11.21), 'keyE': (13.06, 14.02)},
    'spanner': {'keySmallA': (.795, 1.58), 'keySmallB': (3.75, 4.68), 'keySmallC': (7.4, 8.03)},
    'instruments': {'legsA': (2.85, 3.63), 'legsB': (4.01, 4.64), 'barA': (5.20, 5.84),
                    'barB': (7.96, 8.44), 'ringA': (9.13, 9.94), 'ringB': (10.91, 11.88)},
    'grasp': {'grip1': (3.04, 3.4), 'grip2': (17.404, 17.95), 'grip3': (24.41, 24.85)},
    'tools': {'lift1': (.267, .745), 'lift2': (.796, 1.147), 'lift3': (1.63, 2.08),
              'lift4': (2.346, 2.765), 'lift5': (3.89, 4.09), 'lift6': (4.10, 4.71)},
    'handle': {'clutch1': (.08, .56), 'clutch2': (1.74, 2.37), 'clutch3': (3.376, 3.94),
               'clutch4': (5.08, 5.63), 'joint1': (.815, 1.48), 'joint2': (2.437, 3.08),
               'linkage': (.51, 1.615, .082)},
    'gears': {'grind': (1.87, 3.01, .095), 'mesh1': (3.027,3.46),
              'mesh2': (4.675,5.143), 'mesh3': (6.333,6.873)},
    'valve': {'wheel1': (1.89, 2.49), 'wheel2': (4.174, 4.78), 'wheel3': (6.78, 7.32),
              'seat1': (7.93, 8.41), 'seat2': (10.15, 10.76), 'seat3': (18.37, 18.96)},
    'book': {'binding1': (1.51, 2.19), 'binding2': (5.7, 6.37), 'binding3': (9.117, 9.967),
             'binding4': (18.53, 19.4), 'pages1': (.007, .65), 'pages2': (3.59, 4.21),
             'pages3': (7.358, 8.1), 'pages4': (12.36, 13.11), 'pages5': (17.16, 17.95)},
    'timber': {'board1': (.325, .96), 'board2': (2.77, 3.61),
               'board3': (6.08, 7.14), 'board4': (9.16, 10.27)},
    'drawer': {'drawerPull': (1.22, 2.15), 'drawerPush': (4.028, 5.34),
               'woodTap': (1.82, 2.11), 'woodStop': (4.877, 5.17)},
    'pull': {'toolsOut': (2.135, 3.21)},
    'shut': {'toolsIn': (2.13, 3.21)},
    'rail': {'rail': (.04, 1.32, .14), 'railEnd': (1.43, 1.99)},
    'siren': {'siren': (6.53, 24.4, .63), 'sirenStop': (23.68, 29.89)},
    'embers': {'embers': (1.02, 16.91, .61)},
    'blast': {'blast': (.456, 4.73)},
    'fire': {'fire': (1, 18, .86)},
    'boots': {'heel1': (.065,.494), 'heel2': (.65,1.06), 'heel3': (1.223,1.67),
              'heel4': (1.77,2.19), 'heel5': (2.363,2.83), 'heel6': (2.971,3.46)},
    'steps': {'sole1': (.007,.46), 'sole2': (.593,1.115), 'sole3': (1.18,1.67),
              'sole4': (1.75,2.24), 'sole5': (2.306,2.812)},
    'drip': {'drop1': (1.985,2.52), 'drop2': (2.98,3.78), 'drop3': (9.011,9.52),
             'drop4': (10.524,11.363)},
    'pickup': {'box1': (.005,.61), 'box2': (1.318,1.887), 'box3': (2.31,2.96),
               'box4': (3.826,4.56), 'box5': (5.19,5.78), 'box6': (6.235,6.862)},
    'glass': {'glass1': (.39,1.01), 'glass2': (3.053,3.73), 'glass3': (4.788,5.48),
              'glass4': (7.919,8.8), 'glass5': (8.949,9.45)},
    'crash': {'crash': (0,1.896)},
    'iron': {'iron1': (.045,.853), 'iron2': (.937,2.52)},
    'coin': {'disc1': (1.29,2.18), 'disc2': (4.36,5.36), 'disc3': (8.11,9.10),
             'pinch1': (3.19,3.61), 'pinch2': (6.65,7.05)},
    'chain': {'chain1': (.177,.691), 'chain2': (.715,1.245), 'chain3': (1.45,2.262)},
    'jar': {'rim1': (.312,.87), 'rim2': (1.234,1.67), 'rim3': (2.077,2.517), 'rim4': (2.576,3.25)},
    'drill': {'threads': (4.57,6.37,.145), 'pinion': (7.69,9.35,.092)},
    'tap': {'creak1': (.004,.345), 'creak2': (1.008,1.47), 'creak3': (1.981,2.185),
            'creak4': (2.899,3.205), 'valveStem': (4.842,6.821,.094)},
}


def ffmpeg(*args, pcm=None):
    return subprocess.run(['ffmpeg', '-v', 'error', '-nostdin', '-y', *args],
                          input=pcm, stdout=subprocess.PIPE, check=True).stdout


def excerpt(samples, key, start, end, overlap=0):
    a = samples[round(start*RATE):round(end*RATE)]
    assert len(a) == round((end-start)*RATE), key
    if key in ('feedPaper', 'recorderPaper', 'paperEdge'):
        # Remove the hand's acceleration from the recorded slide. Its
        # envelope now comes from the actual web or nib speed in the scene.
        power = [0.]
        for x in a:
            power.append(power[-1]+x*x)
        radius = round(.012*RATE)
        for i in range(len(a)):
            lo, hi = max(0, i-radius), min(len(a), i+radius)
            a[i] /= sqrt(1e-8+(power[hi]-power[lo])/(hi-lo))
    if overlap:
        # Blend the tail into the head, then start where that blend leaves off.
        n = round(overlap * RATE)
        for i in range(n):
            t = i / n
            a[i-n] = a[i-n]*sqrt(1-t) + a[i]*sqrt(t)
        a = a[n:]
    else:
        # Preserve transient attacks. Fade already-running machinery in more slowly.
        fade = .14 if key in ('wind', 'rolling', 'bubbles1', 'bubbles2', 'sirenStop') else .008
        if key.startswith(('press', 'water', 'piston')): fade = .065
        tail = min(1.2 if key=='blast' else .45 if key in ('wind', 'vent') else .12, len(a)/RATE*.18)
        for i in range(round(fade*RATE)): a[i] *= i/(fade*RATE)
        for i in range(round(tail*RATE)): a[-i-1] *= i/(tail*RATE)
    peak = max(map(abs, a))
    rms = sqrt(sum(x*x for x in a)/len(a))
    assert peak > .0001, key
    scale = min(.93 / peak, .21 / rms) if key=='blast' else min(.82 / peak, .14 / rms)
    return array('f', (x*scale for x in a))


def main():
    assert sys.byteorder == 'little'
    OUT.mkdir(exist_ok=True)
    files = json.loads((SOURCES/'recordings.json').read_text())
    clips = {}
    credits = []
    for record in files:
        path = SOURCES/record['file']
        if sha256(path.read_bytes()).hexdigest() != record['sha256']:
            raise ValueError('Source changed: ' + str(path))
        name = path.stem[3:]
        # The research archive also contains rejected alternates, e.g. running water.
        if name not in CUTS: continue
        cuts = CUTS[name]
        # Each file contains takes from just one recording. Long stretches use MP3.
        compact = max(b[1]-b[0] for b in cuts.values()) > 2
        output = name + ('.mp3' if compact else '.wav')
        samples = array('f', ffmpeg('-i', str(path), '-vn', '-af', 'highpass=f=32',
                                    '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'))
        bank = array('f')
        for key, times in cuts.items():
            assert key not in clips
            clip = excerpt(samples, key, *times)
            # Padding keeps the MP3 encoder away from loop boundaries and adjacent takes.
            if compact or len(bank): bank.extend(array('f', [0]) * (RATE//12))
            clips[key] = [output, round(len(bank)/RATE, 6), round(len(clip)/RATE, 6)]
            bank.extend(clip)
        if compact: bank.extend(array('f', [0]) * (RATE//12))
        codec = ['-codec:a', 'libmp3lame', '-b:a', '128k'] if compact else ['-codec:a','pcm_s16le']
        ffmpeg('-f','f32le','-ar',str(RATE),'-ac','1','-i','-',*codec,str(OUT/output),pcm=bank.tobytes())
        fields = {k:html.escape(v) for k,v in record.items()}
        edits = 'Фрагменты, моно, фильтрация, уровень и плавные края. Excerpts, mono, filtering, level and fades.'
        if any(len(t)>2 for t in cuts.values()): edits += ' Цикл с перекрытием. Crossfaded loop.'
        if name=='spindle': edits += ' Автор убрал звук соседнего мотора. Neighbouring motor removed by the author.'
        if name=='blast': edits += ' Автор обработал запись из карьера. Quarry recording processed by its author.'
        credits.append(('<li><a href="{page}">{title}</a> — {author} · '
                        '<a href="{terms}">{license}</a><small>'+edits+'</small></li>').format(**fields))
    assert set(CUTS) <= {Path(f['file']).stem[3:] for f in files}
    (OUT/'clips.json').write_text(json.dumps(clips, separators=(',', ': ')).replace('],', '],\n ')+'\n')
    page = """<!doctype html><html lang="ru"><meta charset="utf-8">
<meta name="robots" content="noindex, nofollow">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Записи мастерской · Workshop recordings</title>
<style>body{background:#141719;color:#f0debf;font:1rem/1.5 system-ui;margin:5vh auto;max-width:56rem;padding:0 1.4rem}
h1{font:2rem Georgia,serif}ol{padding-left:1.8rem}li{margin-block:1rem;overflow-wrap:anywhere}
a{color:#ffca83;text-underline-offset:.16em}small{display:block;color:#c9c7c1}</style>
<h1>Записи мастерской · Workshop recordings</h1>
<p>Громкость, положение и скорость воспроизведения меняются в сцене. Лицензии относятся к записям.
<p lang="en">Volume, panning and playback speed vary with the scene. The licences cover the sound recordings.
<ol>""" + '\n'.join(credits) + '</ol></html>\n'
    (OUT/'credits.html').write_text(page)
    print(f'{len(credits)} local recordings, {len(clips)} playable excerpts')


if __name__ == '__main__':
    main()
