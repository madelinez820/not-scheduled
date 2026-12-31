"""Work out which triangles a floating head at the right-hand windows can ever see.

python tools/seen.py WORK_FOLDER

Writes seen.npy: for each triangle, the nearest distance (cm) it is seen from, or 0.
"""
import sys

import numpy as np
import trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector

work = sys.argv[1]
tri = np.load(f"{work}/triangles.npy")
mesh = trimesh.Trimesh(tri.reshape(-1, 3), np.arange(len(tri) * 3).reshape(-1, 3), process=False)
rays = RayMeshIntersector(mesh, scale_to_box=False)

rng = np.random.default_rng(1)
stops = np.array([[150, 38, -18], [150, 26, 18], [86, 2, 21], [118, 45, -6.0]])
eyes = [s + rng.normal(size=3) * 5 for s in stops for _ in range(9)]
for a, b in ((0, 1), (0, 3), (1, 2), (3, 2), (0, 2)):
    eyes += [stops[a] + (stops[b] - stops[a]) * k + rng.normal(size=3) * 3 for k in (0.2, 0.4, 0.6, 0.8)]

best = np.zeros(len(tri), np.float32)
for n, eye in enumerate(eyes):
    if (np.linalg.norm(tri.mean(1) - eye, axis=1) < 3).any():
        continue  # inside something
    for corner in range(4):
        w = np.full(3, 0.06)
        if corner < 3:
            w[corner] = 0.88
        else:
            w[:] = 1 / 3
        aim = np.einsum("k,nkj->nj", w, tri)
        ray = aim - eye
        far = np.linalg.norm(ray, axis=1)
        ray /= far[:, None]
        hit = rays.intersects_first(np.broadcast_to(eye, aim.shape), ray)
        ok = hit == np.arange(len(tri))
        # a near miss on a neighbour in the same place still counts as seen
        other = np.where((hit >= 0) & ~ok)[0]
        gap = np.linalg.norm(tri[hit[other]].mean(1) - aim[other], axis=1)
        ok[other[gap < 0.25]] = True
        best = np.where(ok & ((best == 0) | (far < best)), far, best)
    print(n, round((best > 0).mean(), 3), flush=True)

# grow by one ring so nothing at the edge of view goes missing
key = np.unique(np.round(tri.reshape(-1, 3), 2), axis=0, return_inverse=True)[1].reshape(-1, 3)
near = np.full(key.max() + 1, np.inf)
d = np.where(best > 0, best, np.inf)
for c in range(3):
    np.minimum.at(near, key[:, c], d)
ring = near[key].min(1)
np.save(f"{work}/seen.npy", np.where(np.isfinite(ring), ring, 0).astype(np.float32))
print("SEEN", (best > 0).sum(), "of", len(tri), "with ring", np.isfinite(ring).sum())
