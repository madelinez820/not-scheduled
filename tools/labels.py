"""Draw the stickers on the film magazines and the camera.

python tools/labels.py FONT_FOLDER public/kit
"""
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

fonts, out = sys.argv[1], sys.argv[2]
random.seed(3)
rng = np.random.default_rng(3)
gorton = lambda s: ImageFont.truetype(f"{fonts}/routed-gothic.ttf", s)


def worn(im, dirt=0.16):
    """Handled for a week: softer edges, scuffs, uneven ink."""
    w, h = im.size
    a = np.asarray(im).astype(np.float32)
    n = Image.fromarray((rng.random((h // 24 + 1, w // 24 + 1)) * 255).astype(np.uint8)).resize((w, h), 3)
    fine = Image.fromarray((rng.random((h // 2 + 1, w // 2 + 1)) * 255).astype(np.uint8)).resize((w, h), 3)
    k = 1 - dirt * (np.asarray(n) / 255.0) - 0.06 * (np.asarray(fine) / 255.0)
    a[..., :3] *= k[..., None]
    im = Image.fromarray(a.clip(0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    for _ in range(9):
        x, y = random.random() * w, random.random() * h
        d.line([x, y, x + random.uniform(-60, 60), y + random.uniform(-14, 14)], fill=(70, 62, 50, 255), width=1)
    return im.filter(ImageFilter.GaussianBlur(0.6))


def tape(w, h, colour, lines, ink=(24, 20, 16, 255)):
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    j = lambda: random.uniform(0, 5)
    d.polygon([(j(), j()), (w - 1 - j(), j()), (w - 1 - j(), h - 1 - j()), (j(), h - 1 - j())], fill=colour)
    for text, size, y, bold in lines:
        f = gorton(size)
        x = (w - d.textlength(text, font=f)) / 2
        d.text((x, y), text, font=f, fill=ink, stroke_width=bold, stroke_fill=ink)
    return worn(im)


ORANGE = (222, 118, 44, 255)
PAPER = (214, 205, 180, 255)
GREY = (150, 156, 150, 255)

# The film stocks Apollo 8 carried: 3400 is black and white, SO-368 is colour.
for letter, stock, kind, colour in (
    ("B", "SO-368", "COLOR EXTERIOR", ORANGE),
    ("D", "3400", "BLACK & WHITE", PAPER),
    ("E", "3400", "BLACK & WHITE", PAPER),
    ("F", "3400", "BLACK & WHITE", PAPER),
    ("G", "3400", "BLACK & WHITE", PAPER),
):
    tape(768, 512, colour, [(f"MAG {letter}", 170, 26, 7), (stock, 130, 212, 5), (kind, 72, 384, 3)]).save(f"{out}/label-{letter}.webp", quality=90)

tape(768, 200, ORANGE, [("REMOVE DARKSLIDE", 66, 22, 3), ("BEFORE INSTALLING MAGAZINE", 44, 122, 2)]).save(f"{out}/label-slide.webp", quality=90)
