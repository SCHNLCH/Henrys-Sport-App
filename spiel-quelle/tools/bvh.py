"""BVH lesen und als Weltdrehungen je Gelenk ausgeben."""
import numpy as np
from scipy.spatial.transform import Rotation as R

def load(path):
    names, parents, offs, chans, stack, lines = [], [], [], [], [], open(path).read().split('\n')
    i, end = 0, False
    while not lines[i].startswith('MOTION'):
        t = lines[i].split()
        if t and t[0] in ('ROOT', 'JOINT'):
            names.append(t[1]); parents.append(stack[-1] if stack else -1); stack.append(len(names) - 1)
        elif t and t[0] == 'End':
            end = True; stack.append(-9)
        elif t and t[0] == '}':
            stack.pop(); end = False
        elif t and t[0] == 'OFFSET' and not end:
            offs.append([float(x) for x in t[1:4]])
        elif t and t[0] == 'CHANNELS':
            chans.append(int(t[1]))
        i += 1
    data = np.array([[float(x) for x in l.split()] for l in lines[i + 3:] if l.strip()])
    offs = np.array(offs)
    W, P, c = [], [], 0
    for j, p in enumerate(parents):
        if chans[j] == 6:
            root = data[:, c:c + 3]; c += 3
        r = R.from_euler('ZYX', data[:, c:c + 3], degrees=True); c += 3
        W.append(r if p < 0 else W[p] * r)
        P.append(root if p < 0 else P[p] + W[p].apply(offs[j]))
    return names, parents, offs, W, np.stack(P, 1)
