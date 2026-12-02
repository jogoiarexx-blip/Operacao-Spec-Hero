import argparse
import json
import math
import struct
from pathlib import Path

import numpy as np
from scipy.spatial.transform import Rotation

parser = argparse.ArgumentParser(description="Gera as animações da Íris para o rig SmartRigArmature.")
parser.add_argument("source", type=Path, help="Modelo original da Íris em GLB")
parser.add_argument("output", type=Path, help="Destino do GLB de animações")
args = parser.parse_args()
with args.source.open('rb') as file:
    file.seek(12)
    size, chunk = struct.unpack('<I4s', file.read(8))
    if chunk != b'JSON':
        raise ValueError('GLB sem chunk JSON')
    rig = json.loads(file.read(size))

# Track targets and transforms match the mesh rig. The sidecar contains no mesh or textures.
nodes = [{k: v for k, v in n.items() if k in ('name', 'children', 'rotation', 'translation', 'scale')}
         for n in rig['nodes']]
asset = {'asset': {'version': '2.0', 'generator': 'Spec Hero Iris Motion'},
         'nodes': nodes, 'scene': 0, 'scenes': [{'nodes': rig['scenes'][rig.get('scene', 0)]['nodes']}],
         'buffers': [{'byteLength': 0}], 'bufferViews': [], 'accessors': []}
parents = {child: i for i, node in enumerate(nodes) for child in node.get('children', ())}
names = {n['name']: i for i, n in enumerate(nodes)}
rest_translation = [np.array(n.get('translation', [0, 0, 0])) for n in nodes]
rest_rotation = [Rotation.from_quat(n.get('rotation', [0, 0, 0, 1])) for n in nodes]
hips = names['Bone_001']
spine = names['Bone_005']
chest = names['Bone_003']
neck = names['Bone_017']
right_arm = tuple(names[f'Bone_{n:03}'] for n in (26, 25, 24, 23))
left_arm = tuple(names[f'Bone_{n:03}'] for n in (21, 20, 19, 18))
right_leg = tuple(names[f'Bone_{n:03}'] for n in (15, 14, 13, 12))
left_leg = tuple(names[f'Bone_{n:03}'] for n in (10, 9, 8, 7))

def rotation(x=0, y=0, z=0):
    return Rotation.from_euler('xyz', [x, y, z])

def normalized(v):
    return v / np.linalg.norm(v)

def shortest_arc(v, target):
    v, target = normalized(v), normalized(target)
    d = np.dot(v, target)
    if d < -0.999999:
        axis = normalized(np.cross(v, np.eye(3)[np.argmin(np.abs(v))]))
        return Rotation.from_rotvec(axis * math.pi)
    return Rotation.from_quat([*np.cross(v, target), d + 1])

def basis(forward, down):
    forward = normalized(forward)
    perpendicular = normalized(np.cross(forward, down))
    return Rotation.from_matrix(np.column_stack([forward, np.cross(perpendicular, forward), perpendicular]))

class Pose:
    def __init__(self):
        self.positions = list(rest_translation)
        self.rotations = list(rest_rotation)
        self.world_cache = {}

    def global_transform(self, i):
        if i not in self.world_cache:
            p, q = self.positions[i], self.rotations[i]
            if i in parents:
                origin, parent_rotation = self.global_transform(parents[i])
                p, q = origin + parent_rotation.apply(p), parent_rotation * q
            self.world_cache[i] = (p, q)
        return self.world_cache[i]

    def position(self, i):
        return self.global_transform(i)[0]

    def set_world_rotation(self, i, q):
        self.rotations[i] = self.global_transform(parents[i])[1].inv() * q
        self.world_cache.clear()

    def translate(self, i, delta):
        parent_rotation = self.global_transform(parents[i])[1]
        self.positions[i] = rest_translation[i] + parent_rotation.inv().apply(delta)
        self.world_cache.clear()

    def rotate_from_rest(self, i, q):
        pr = self.global_transform(parents[i])[1]
        self.rotations[i] = pr.inv() * q * pr * rest_rotation[i]
        self.world_cache.clear()

    def point(self, joint, child, end):
        p, q = self.global_transform(joint)
        self.set_world_rotation(joint, shortest_arc(self.position(child) - p, end - p) * q)

    def joint_at(self, chain, target, bend):
        upper, lower, end = chain[:3]
        origin = self.position(upper)
        first = np.linalg.norm(rest_translation[lower])
        second = np.linalg.norm(rest_translation[end])
        aim = target - origin
        distance = np.clip(np.linalg.norm(aim), abs(first - second) + .0001, first + second - .0001)
        forward = normalized(aim)
        along = (first**2 - second**2 + distance**2) / (2*distance)
        pole = normalized(bend - forward * np.dot(bend, forward))
        pivot = origin + forward * along + pole * math.sqrt(max(0, first**2 - along**2))
        self.point(upper, lower, pivot)
        self.point(lower, end, origin + forward * distance)

rest = Pose()
rest_pos = [rest.position(i) for i in range(len(nodes))]
rest_world_rotation = [rest.global_transform(i)[1] for i in range(len(nodes))]
mount = len(nodes)
nodes[right_arm[2]]['children'].append(mount)
nodes.append({'name': 'IrisWeaponMount'})
finger_sets = ([51, 55, 59, 63, 67], [31, 35, 39, 43, 47])
animated_joints = sorted({hips, spine, chest, neck, *right_arm, *left_arm, *right_leg[:3], *left_leg[:3],
                          *(names[f'Bone_{n-k:03}'] for seq in finger_sets for n in seq for k in (0, 1, 2)), mount})

def smooth(x):
    x = np.clip(x, 0., 1.)
    return x*x*(3 - 2*x)

duration = {'Idle':2.8, 'Walk':.84, 'Run':.64, 'Backpedal':.84, 'StrafeLeft':.74, 'StrafeRight':.74,
            'Aim':1.8, 'Fire':.24, 'Reload':1.10, 'Jump':.70, 'Land':.25, 'Hit':.28, 'Death':.83, 'Heal':.56, 'Ring':.65, 'Surge':.98, 'Plant':1.16, 'Defuse':1.24, 'Interact':1.04, 'Showcase':3.6}
locomotion = {'Walk':(.26,0), 'Run':(.40,0), 'Backpedal':(-.24,0), 'StrafeLeft':(.055,.25), 'StrafeRight':(.055,-.25)}

def pose_at(clip, t):
    p = Pose()
    cycle = 2 * math.pi * t
    breathe = math.sin(cycle)
    walk_z, walk_x = locomotion.get(clip, (0,0))
    moving = clip in locomotion
    fast = clip == 'Run'
    peak = lambda center, width: smooth(1-abs(t-center)/width)
    aim = 1. if clip in ('Aim', 'Fire') else 0.
    shot = peak(.18,.37) if clip == 'Fire' else 0.
    hit = peak(.23,.53) if clip == 'Hit' else 0.
    jump = math.sin(math.pi * smooth(t)) if clip == 'Jump' else 0.
    land = peak(.29,.56) if clip == 'Land' else 0.
    reload = peak(.52,.5) if clip == 'Reload' else 0.
    insert = peak(.69,.22) if clip == 'Reload' else 0.
    fall = smooth(t) if clip == 'Death' else 0.
    heal = peak(.35,.45) if clip == 'Heal' else 0.
    ring = peak(.42,.47) if clip == 'Ring' else 0.
    surge = peak(.46,.52) if clip == 'Surge' else 0.
    cast = heal + ring + surge
    objective = clip in ('Plant', 'Defuse')
    interact = clip == 'Interact'
    crouch = smooth(t * 6) * smooth((1 - t) * 6) if objective else 0.
    reach = peak(.37 if clip == 'Plant' else .52, .48) if objective or interact else 0.
    showcase = clip == 'Showcase'
    idle_sway = (.010 if showcase else .006) * breathe
    dip = (.072 if not showcase else .040) - (.033 if fast else .018 if moving else .006) * math.cos(cycle*2)
    dip += .077 * land + .055 * jump + .055 * hit + .28 * crouch
    p.translate(hips, np.array([idle_sway + (.023 * math.sin(cycle) if moving else 0) - .08 * fall,
                               -dip - .76 * fall, -.04 if fast else -.024 - .24 * fall]))
    p.rotate_from_rest(hips, rotation(.07 if fast else .018, .078 * math.sin(cycle) if moving else .05, -.62 * fall))
    p.rotate_from_rest(spine, rotation((.24 if fast else .09) + .30*crouch - .12*hit - 1.43*fall, -.12 - .07 * aim + .22 * reload - .25*cast, -.20 * hit - .22 * fall))
    p.rotate_from_rest(chest, rotation(-.06 - .06*aim - .15*shot, .065 * math.sin(cycle) if moving else .035, .036*breathe - .1*hit))
    p.rotate_from_rest(neck, rotation(-.10*reload + .085*hit + .23*fall, (.14 * math.sin(cycle - .65) if showcase else .04*breathe), .045*breathe + .08*hit))
    for i, leg in enumerate((right_leg, left_leg)):
        ankle = leg[2]
        side = -1 if i == 0 else 1
        f = (t + i*.5) % 1
        if f < .6:
            step = .5 - f/.6
            lift = 0.
        else:
            swing = (f-.6)/.4
            step = -.5 + smooth(swing)
            lift = math.sin(math.pi * swing)**1.4
        ankle_position = rest_pos[ankle] + [side*(-.075) + step*walk_x,
            .002 + lift*(.16 if fast else .085)*moving + jump*(.24 if i else .15) - .085*fall,
            (.075 if i else -.085) + step*walk_z + side*.19*jump + .30*fall]
        p.joint_at(leg, ankle_position, np.array([side*.12, .01, 1.]))
        p.set_world_rotation(ankle, rotation((-lift*.25 + .14*jump + .43*fall), -side*.06, 0) * rest_world_rotation[ankle])

    if showcase:
        grips = (np.array([-.206,1.065,.073]), np.array([.222,1.06,.083]))
        palm_dirs = (np.array([-.035,-1.,.18]), np.array([.06,-1.,.22]))
    else:
        sway = (.017 if fast else .009) * breathe + idle_sway
        grips = (np.array([-.112+sway,1.232+.034*aim-.102*reload+.026*shot,.241+.035*aim-.053*reload-.027*shot]),
                 np.array([-.008+sway,1.239+.033*aim-.209*reload+.062*insert,.270+.030*aim-.09*reload+.032*insert-.02*shot]))
        palm_dirs = (np.array([-.04,-.89,.55+.17*aim]), np.array([-.88,-.16,.42]))
    grips = (grips[0] + np.array([-.036*cast,-.13*cast,-.05*cast]),
             grips[1] + np.array([.11*heal + .22*ring + .22*surge,.075*heal - .16*ring + .24*surge - .40*crouch,.05*heal - .03*ring - .07*surge + .18*reach]))
    palm_dirs = (palm_dirs[0],palm_dirs[1]+np.array([.87*cast,.60*heal-.64*ring+.94*surge,.42*heal]))
    gun_rotation = rotation((.06 if aim else .17) - .43*reload - .14*shot -.16*jump+.52*cast, math.pi + .32*reload, .32*reload + .48*hit)
    for i, arm in enumerate((right_arm, left_arm)):
        wrist, palm = arm[2:]
        side = -1 if i == 0 else 1
        grip = grips[i] + np.array([side*.13*hit + side*.13*fall, -.08*hit - .78*fall, -.07*hit - .21*fall])
        p.joint_at(arm, grip, np.array([side*(.32 if showcase else .77),-1.,-.20]))
        rest_v = rest_pos[palm] - rest_pos[wrist]
        rest_down = np.array([0.,-1.,0.])
        desired_down = np.array([0.,0.,-.95]) if showcase else np.array([.92*side,-.02,-.47])
        desired = basis(palm_dirs[i], desired_down) * basis(rest_v, rest_down).inv() * rest_world_rotation[palm]
        p.set_world_rotation(palm, desired)
        # Curl each phalanx in its bind frame, keeping the original finger spread.
        for finger, number in enumerate(finger_sets[i]):
            for segment in range(3):
                n = names[f'Bone_{number-segment:03}']
                child = names[f'Bone_{number-segment-1:03}']
                direction = normalized(rest_pos[child] - rest_pos[n])
                axis = np.cross(direction, np.array([0.,-.65,-.75]))
                if np.linalg.norm(axis) < 1e-5:
                    continue
                local_axis = rest_world_rotation[n].inv().apply(normalized(axis))
                curve = (.19 if showcase else .39) * (1.07 if segment == 1 else 1.)
                if finger == 0:
                    curve *= .45
                if i == 1:
                    curve *= 1 - .55 * reload - .79 * cast
                p.rotations[n] = p.rotations[n] * Rotation.from_rotvec(local_axis * curve)
    wrist_position, wrist_rotation = p.global_transform(right_arm[2])
    mount_pos = p.position(right_arm[3]) + [.014, .034, .035]
    p.positions.append(wrist_rotation.inv().apply(mount_pos - wrist_position))
    p.rotations.append(wrist_rotation.inv() * gun_rotation)
    return p

buffer = bytearray()
views = asset['bufferViews']
accessor_cache = {}

def compact(times, values, quaternion):
    """Keep endpoints and keys that affect the interpolated pose."""
    tolerance = .0025 if quaternion else .0012
    keep = [0, len(times) - 1]
    segments = [(0, len(times) - 1)]
    while segments:
        first, last = segments.pop()
        if last - first < 2:
            continue
        span = times[first + 1:last]
        ratio = ((span - times[first]) / (times[last] - times[first]))[:, None]
        a, b = values[first], values[last]
        if quaternion and np.dot(a, b) < 0:
            b = -b
        lerped = a + ratio * (b - a)
        actual = values[first + 1:last]
        if quaternion:
            lerped /= np.linalg.norm(lerped, axis=1)[:, None]
            error = np.minimum(np.linalg.norm(lerped - actual, axis=1),
                               np.linalg.norm(lerped + actual, axis=1))
        else:
            error = np.linalg.norm(lerped - actual, axis=1)
        index = int(np.argmax(error))
        if error[index] > tolerance:
            split = first + 1 + index
            keep.append(split)
            segments.extend(((first, split), (split, last)))
    return np.asarray(sorted(keep))

def add_accessor(data, layout, include_bounds=False):
    data = np.array(data, dtype='<f4')
    raw = data.tobytes()
    key = (layout, raw)
    if key in accessor_cache:
        return accessor_cache[key]
    views.append({'buffer':0, 'byteOffset':len(buffer), 'byteLength':data.nbytes})
    buffer.extend(raw)
    result = {'bufferView':len(views)-1, 'componentType':5126, 'count':len(data), 'type':layout}
    if include_bounds:
        result.update(min=[float(data[0])],max=[float(data[-1])])
    asset['accessors'].append(result)
    accessor_cache[key] = len(asset['accessors']) - 1
    return accessor_cache[key]

asset['animations'] = []
for name, length in duration.items():
    samples = max(6, round(length * 24))
    keyframes = np.linspace(0, 1, samples+1)
    poses = [pose_at(name, t) for t in keyframes]
    times = keyframes * length
    animation = {'name':name, 'samplers':[], 'channels':[]}
    def add_track(node, path, array, layout):
        if np.allclose(array[0], array, rtol=0, atol=1e-6):
            # Constant poses may differ from bind; encode only their endpoints.
            bind = (rest_translation[node] if path == 'translation' else rest_rotation[node].as_quat()) if node != mount else None
            if bind is not None and np.allclose(bind, array[0], rtol=0, atol=1e-6):
                return
            input_accessor = add_accessor([0., length], 'SCALAR', True)
            array = [array[0], array[0]]
        else:
            array = np.asarray(array)
            keys = compact(times, array, layout == 'VEC4')
            input_accessor = add_accessor(times[keys], 'SCALAR', True)
            array = array[keys]
        animation['channels'].append({'sampler':len(animation['samplers']), 'target':{'node':node,'path':path}})
        animation['samplers'].append({'input':input_accessor,'output':add_accessor(array,layout),'interpolation':'LINEAR'})
    for joint in animated_joints:
        qs = [p.rotations[joint].as_quat() for p in poses]
        for i in range(1,len(qs)):
            if np.dot(qs[i],qs[i-1]) < 0:
                qs[i] *= -1
        add_track(joint,'rotation',qs,'VEC4')
        if joint in (hips,mount):
            add_track(joint,'translation',[p.positions[joint] for p in poses],'VEC3')
    asset['animations'].append(animation)

def write_glb(path, model, contents):
    model['buffers'][0]['byteLength'] = len(contents)
    info = json.dumps(model, separators=(',', ':')).encode('utf8')
    info += b' ' * (-len(info) % 4)
    path.write_bytes(struct.pack('<4sII', b'glTF', 2, 28+len(info)+len(contents)) +
                     struct.pack('<I4s', len(info), b'JSON') + info + struct.pack('<I4s', len(contents), b'BIN\0') + contents)

write_glb(args.output, asset, buffer)
print(f"{len(duration)} clips · {args.output.stat().st_size:,} bytes")
