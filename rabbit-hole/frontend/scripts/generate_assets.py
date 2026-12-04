"""Generate the original bundled static assets under frontend/assets/.

Everything is produced procedurally; nothing is downloaded or copied from a
third party. Requires Pillow (`pip install pillow`).

Usage: python scripts/generate_assets.py
"""
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parent.parent / "assets"
OUT.mkdir(parents=True, exist_ok=True)
rng = random.Random(1234)


def cork(size=512):
    img = Image.new("RGB", (size, size), (176, 132, 84))
    d = ImageDraw.Draw(img)
    for _ in range(5000):
        x, y = rng.randrange(size), rng.randrange(size)
        r = rng.choice([1, 1, 2, 3])
        shade = rng.randint(-40, 30)
        c = (176 + shade, 132 + shade, 84 + shade)
        for dx in (-size, 0, size):  # wrap for seamless tiling
            for dy in (-size, 0, size):
                d.ellipse([x + dx - r, y + dy - r, x + dx + r, y + dy + r], fill=c)
    img = img.filter(ImageFilter.GaussianBlur(0.6))
    img.save(OUT / "cork-texture.webp", quality=80)


def wood(w=256, h=256):
    img = Image.new("RGB", (w, h))
    d = ImageDraw.Draw(img)
    for y in range(h):
        wave = math.sin(y / 9.0) * 6 + rng.uniform(-3, 3)
        base = 92 + wave
        for x in range(0, w, 1):
            g = math.sin((x + y * 0.15) / 22.0) * 7
            v = int(base + g)
            d.point((x, y), fill=(v + 40, v + 8, max(0, v - 38)))
    img.save(OUT / "wood-frame.webp", quality=80)


def thread_twist(w=64, h=16):
    """Diagonal twisted-fibre pattern, greyscale so a category colour can be multiplied over it."""
    img = Image.new("RGB", (w, h), (255, 255, 255))
    d = ImageDraw.Draw(img)
    for x in range(-h, w + h, 8):
        d.line([(x, h), (x + h, 0)], fill=(150, 150, 150), width=3)
        d.line([(x + 4, h), (x + 4 + h, 0)], fill=(215, 215, 215), width=1)
    img.save(OUT / "thread-twist.webp", quality=90)


def write(name, text):
    (OUT / name).write_text(text, encoding="utf-8")


def svgs():
    write(
        "placeholder-silhouette.svg",
        """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
<rect width="120" height="120" fill="#d9d2c0"/>
<circle cx="60" cy="46" r="20" fill="#8c8576"/>
<path d="M20 120C20 88 40 74 60 74S100 88 100 120Z" fill="#8c8576"/>
</svg>
""",
    )
    write(
        "placeholder-logo.svg",
        """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
<rect width="120" height="120" fill="#d9d2c0"/>
<rect x="30" y="30" width="60" height="60" rx="6" fill="none" stroke="#8c8576" stroke-width="6"/>
<path d="M44 76V52L60 40l16 12v24" fill="none" stroke="#8c8576" stroke-width="6" stroke-linejoin="round"/>
</svg>
""",
    )
    write(
        "placeholder-generic.svg",
        """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
<rect width="120" height="120" fill="#d9d2c0"/>
<rect x="26" y="34" width="68" height="52" rx="4" fill="none" stroke="#8c8576" stroke-width="6"/>
<circle cx="46" cy="52" r="6" fill="#8c8576"/>
<path d="M30 84L52 62l14 14 10-10 18 18" fill="none" stroke="#8c8576" stroke-width="6" stroke-linejoin="round"/>
</svg>
""",
    )


if __name__ == "__main__":
    cork()
    wood()
    thread_twist()
    svgs()
    print("assets written to", OUT)
