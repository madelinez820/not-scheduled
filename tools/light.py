"""Pack the baked pictures for the page.

python tools/light.py WORK_FOLDER public/cabin

Run denoise.py on the baked light first.

Light is stored as a cube root, so the dark end keeps its steps.
"""
import sys

import imagecodecs
import numpy as np
from PIL import Image

work, out = sys.argv[1:3]
Image.MAX_IMAGE_PIXELS = None

for name in ("wall-a", "wall-b"):
    Image.open(f"{work}/paint-{name}.png").convert("RGB").save(f"{out}/paint-{name}.webp", quality=84, method=4)
    for kind in ("moon", "lamp"):
        a = np.asarray(imagecodecs.exr_decode(open(f"{work}/{kind}-{name}-clean.exr", "rb").read()), np.float32)[..., :3]
        code = np.cbrt(np.clip(a, 0, 1)) * 255
        Image.fromarray(np.round(code).astype(np.uint8)).save(f"{out}/{kind}-{name}.webp", quality=88, method=4)
