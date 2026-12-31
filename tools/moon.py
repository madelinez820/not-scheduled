"""Cut the piece of the Moon that Apollo 8 flew over on orbit 4 out of NASA's maps.

  height      SLDEM2015, 512 pixels a degree (LRO laser altimeter + Kaguya stereo)
  brightness  LROC Wide Angle Camera, 643 nm, 304 pixels a degree
  far ground  LOLA 16 pixels a degree and the LROC colour map, for everything else

python tools/moon.py SOURCE_FOLDER public/moon
"""
import sys
import numpy as np
import imagecodecs
import tifffile
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
src, out = sys.argv[1], sys.argv[2]

# Everything the crew could see near the western horizon.
WEST, EAST, SOUTH, NORTH = 90, 122, -24, 8
SIZE = 8192
RADIUS = 1737.4  # km


def height():
    """Metres above the mean radius, north up."""
    rows = []
    for name, top in (("sldemN.jp2", 30), ("sldem.jp2", 0)):
        tile = imagecodecs.jpeg2k_decode(open(f"{src}/{name}", "rb").read())
        a = max(0, (top - NORTH) * 512)
        b = min(30, top - SOUTH) * 512
        rows.append(tile[a:b, : (EAST - WEST) * 512].astype(np.int16))
    full = np.vstack(rows).astype(np.float32) * 0.5
    # two source pixels to one
    return full.reshape(SIZE, 2, SIZE, 2).mean((1, 3))


def brightness():
    """Reflectance with the terrain shading already taken out by the LROC team."""
    wide = 27360
    south = np.memmap(f"{src}/wac.img", "<f4", "r", offset=wide * 4)
    south = south.reshape(-1, wide)[: -SOUTH * 304]
    north = np.memmap(f"{src}/wacN.img", "<f4", "r").reshape(-1, wide)[-NORTH * 304 :]
    a = np.vstack([north, south])[:, : (EAST - WEST) * 304].copy()
    a[~np.isfinite(a) | (a < 0) | (a > 1)] = np.nan
    a = np.where(np.isnan(a), np.nanmedian(a), a)
    return np.asarray(Image.fromarray(a).resize((SIZE, SIZE), Image.LANCZOS))


def slopes(h):
    """East and north slope, for lighting finer than the mesh."""
    lat = np.linspace(NORTH, SOUTH, SIZE)[:, None]
    metres = np.radians((EAST - WEST) / SIZE) * RADIUS * 1000
    e = np.gradient(h, axis=1) / (metres * np.cos(np.radians(lat)))
    n = -np.gradient(h, axis=0) / metres
    return e, n


def save(array, name, **kw):
    Image.fromarray(array).save(f"{out}/{name}", **kw)
    print(name, array.shape)


h = height()
print("height", h.min(), h.max())
e, n = slopes(h)
b = brightness()
print("brightness", np.percentile(b, [1, 50, 99]))

# Slope in two channels and brightness in the third, all at 118 m a pixel.
pack = lambda s: np.clip(np.sign(s) * np.sqrt(np.abs(s)) * 127 + 128, 0, 255)
detail = np.dstack([pack(e), pack(n), np.clip(b / 0.22, 0, 1) ** 0.5 * 255])
save(detail.astype(np.uint8), "near-detail.avif", quality=80, subsampling="4:4:4", speed=6)

# Height only has to move vertices, so half the size will do. 16 bits in two channels.
small = h.reshape(SIZE // 2, 2, SIZE // 2, 2).mean((1, 3))
code = np.clip((small + 10000) * 3, 0, 65535).astype(np.uint16)
save(np.dstack([code >> 8, code & 255, code * 0]).astype(np.uint8), "near-height.png")

far = tifffile.imread(f"{src}/ldem_16_uint.tif").astype(np.float32) * 0.5 - 10000
far = far[::2, ::2]
code = np.clip((far + 10000) * 3, 0, 65535).astype(np.uint16)
save(np.dstack([code >> 8, code & 255, code * 0]).astype(np.uint8), "far-height.png")

colour = Image.open(f"{src}/color8k.tif").convert("RGB").resize((4096, 2048), Image.LANCZOS)
colour.save(f"{out}/far-colour.webp", quality=88)
