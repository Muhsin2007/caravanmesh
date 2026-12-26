"""Turns the renders into the pictures for the sites. Run with ordinary Python (needs Pillow):

    python -B scripts/caravan/pictures.py
"""
from pathlib import Path

from PIL import Image

import atlas

ROOT = Path(__file__).resolve().parents[2]
RENDERS, ASSETS, LIMIT = ROOT / "art/renders", ROOT / "sites/planner/assets", 200 * 1000
SITES = ("airlink", "staylocal", "movearound", "experiences")
# render, site, width of the picture on the page
BACKS = [
    ("hero", "planner", 2000), ("hero-tall", "planner", 1000), ("registan-night", "planner", 2000), ("caravan-dawn", "planner", 2000),
    ("tashkent", "planner", 720), ("samarkand", "planner", 720), ("bukhara", "planner", 720),
    *((site, site, 2000) for site in SITES),
]


def save(picture, target, best=90):
    """The best quality that fits into the limit."""
    for quality in range(best, 40, -5):
        picture.save(target, "WEBP", quality=quality, alpha_quality=90, method=6, exact=False)
        if target.stat().st_size <= LIMIT:
            break
    else:
        raise SystemExit(f"{target.name} is over {LIMIT} bytes")
    print(f"{target.relative_to(ROOT).as_posix()}: {picture.width}x{picture.height}, quality {quality}, {target.stat().st_size} bytes")


def main():
    Image.fromarray(atlas.draw()).save(ROOT / "art/atlas.png", optimize=True)
    for name, site, width in BACKS:
        picture = Image.open(RENDERS / f"back-{name}.png").convert("RGB")
        size = (width, round(picture.height * width / picture.width))
        save(picture.resize(size, Image.LANCZOS), ROOT / f"sites/{site}/assets/{'scene' if name == site else name}.webp", 84)
    for site in SITES:  # the tall picture on the planner's card for this site
        picture = Image.open(RENDERS / f"back-tile-{site}.png").convert("RGB")
        save(picture.resize((720, round(picture.height * 720 / picture.width)), Image.LANCZOS), ASSETS / f"agent-{site}.webp", 84)
    for site in SITES:
        picture = Image.open(RENDERS / f"provider-{site}.png").convert("RGBA")
        left, top, right, foot = picture.getbbox()
        if left == 0 or top == 0 or right == picture.width or foot == picture.height:
            raise SystemExit(f"{site}: the object is cut by the edge")
        save(picture.crop((left - 8, top - 8, right + 8, foot + 8)), RENDERS / f"provider-{site}.webp")


if __name__ == "__main__":
    main()
