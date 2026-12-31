"""Cut Earth out of Bill Anders' photograph, and make light-table copies of the frames.

python tools/film.py SOURCE_FOLDER public
"""
import sys
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
src, out = sys.argv[1], sys.argv[2]

photo = Image.open(f"{src}/as08-14-2383hr.jpg").convert("RGB")
a = np.asarray(photo).astype(np.float32)
grey = a.mean(2)
print("size", photo.size)

# Earth is the bright thing left of the Moon.
box = (4000, 3600, 7000, 6200)
part = grey[box[1] : box[3], box[0] : box[2]]
lit = part > 60
ys, xs = np.nonzero(lit)
keep = (np.abs(xs - np.median(xs)) < 1100) & (np.abs(ys - np.median(ys)) < 1100)
ys, xs = ys[keep], xs[keep]

# The sunlit limb is a clean circle, the night side is not. Take the outline and keep
# the circle that the most outline points agree on.
from scipy import ndimage

mask = np.zeros_like(lit)
mask[ys, xs] = True
mask = ndimage.binary_opening(ndimage.binary_fill_holes(ndimage.binary_closing(mask, iterations=6)), iterations=6)
rim = np.argwhere(mask & ~ndimage.binary_erosion(mask))[:, ::-1].astype(float)
rng = np.random.default_rng(8)
best = 0
for _ in range(4000):
    p = rim[rng.integers(0, len(rim), 3)]
    A = np.c_[2 * p, np.ones(3)]
    if abs(np.linalg.det(A)) < 1e4:
        continue
    s = np.linalg.solve(A, (p**2).sum(1))
    r0 = np.sqrt(max(s[2] + s[0] ** 2 + s[1] ** 2, 0))
    votes = (np.abs(np.hypot(*(rim - s[:2]).T) - r0) < 3).sum()
    if votes > best:
        best, cx, cy, R = votes, s[0], s[1], r0
print(f"limb: {best} of {len(rim)} outline points agree")
ex, ey = cx + box[0], cy + box[1]
print(f"Earth centre {ex:.0f} {ey:.0f} radius {R:.0f}")

# Horizon: first bright pixel right of Earth, row by row.
rows, cols = [], []
for y in range(300, 11000, 20):
    line = grey[y : y + 8, 7300:11150].mean(0)
    hit = np.nonzero(line > 45)[0]
    if len(hit):
        rows.append(y + 4)
        cols.append(hit[0] + 7300)
rows, cols = np.array(rows), np.array(cols)
q = np.polyfit(rows, cols, 2)
print("horizon fit", q, "residual", np.std(np.polyval(q, rows) - cols))
near = np.argmin(np.hypot(np.polyval(q, rows) - ex, rows - ey))
hx, hy = np.polyval(q, rows[near]), rows[near]
angle = np.degrees(np.arctan2(-(ey - hy), ex - hx))
print(f"nearest horizon {hx:.0f} {hy:.0f}: {np.hypot(hx - ex, hy - ey) / R:.2f} Earth radii below; up is at {angle:.2f} deg")

# Turn it so the Moon is straight down, and take the film's own black off.
half = int(R * 1.12)
crop = photo.crop((int(ex) - half * 2, int(ey) - half * 2, int(ex) + half * 2, int(ey) + half * 2))
crop = crop.rotate(90 - angle, Image.BICUBIC).crop((half, half, half * 3, half * 3))
c = np.asarray(crop).astype(np.float32)
c = np.clip(c - np.percentile(c, 4, axis=(0, 1)) - 2, 0, None)
yy, xx = np.mgrid[: c.shape[0], : c.shape[1]]
r = np.hypot(xx - half, yy - half) / R
c *= np.clip((1.02 - r) / 0.02, 0, 1)[..., None]
Image.fromarray(np.clip(c * 255 / 248, 0, 255).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS).save(f"{out}/film/earth.webp", quality=92)

for name in ("as08-14-2383", "as08-14-2384", "as08-13-2329"):
    im = Image.open(f"{src}/{name}hr.jpg").convert("RGB")
    im.resize((1600, 1600), Image.LANCZOS).save(f"{out}/film/{name}.webp", quality=88)
