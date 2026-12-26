"""The one texture of the model, 1024 x 1024, drawn by code: plain colours and tile patterns.

Pure numpy. Positions are in pixels from the top left corner, as in a picture.
"""
import math

import numpy as np

SIZE, FINE = 1024, 2

COLORS = {
    "cobalt": "12357A", "turquoise": "1FA3A3", "glaze": "EAF3F2", "sand": "D9B679", "clay": "E6CFA2",
    "brick": "C08A55", "mud": "CFA46C", "dark": "1D2A47", "wood": "6E4A2F", "steel": "7F8CA3",
    "tree": "3E7F6B", "leaf": "6BA36F", "camel": "B07A45", "fur": "8A5A30", "skin": "C98F63",
    "gold": "D8A23C", "deep": "147C80", "sky": "2C5AA8", "roof": "B9774A", "stone": "BBA98A",
    "ballast": "A98A63", "linen": "F6EBD2", "shade": "9C8259", "black": "23262F",
}
# Strips repeat along the whole width: name -> (top, height, period).
STRIPS = {"rim": (0, 128, 128), "bricks": (128, 64, 64), "band": (192, 64, 64), "drum": (256, 64, 64),
          "scales": (704, 128, 128)}
# Pictures are used once per face: name -> (left, top, width, height).
TILES = {"portal": (0, 320, 232, 384), "paving": (256, 320, 256, 256), "lattice": (512, 320, 128, 128),
         "carpet": (640, 320, 128, 128), "girih": (768, 320, 256, 256), "land": (256, 576, 512, 128)}
SWATCH_TOP, SWATCH_WIDE, SWATCH_HIGH = 832, 64, 96


def rgb(code):
    return np.array([int(code[i:i + 2], 16) / 255 for i in (0, 2, 4)])


def mix(a, b, share):
    return rgb(a) * (1 - share) + rgb(b) * share


def arch_line(wide, high):
    """A pointed arch from the right foot over the top to the left foot."""
    w, spring = wide / 2, high * 0.6
    bow = [(w * math.cos(t) ** 0.8, spring + (high - spring) * math.sin(t) ** 0.95) for t in (0.0, 0.4, 0.8, 1.15)]
    return [(w, 0), *bow, (0, high), *[(-a, b) for a, b in reversed(bow)], (-w, 0)]


def swatch(name, share):
    """The place of a plain colour. The share goes from the dark foot (0) to the light top (1)."""
    column, row = list(COLORS).index(name) % 16, list(COLORS).index(name) // 16
    y = SWATCH_TOP + row * SWATCH_HIGH + 10 + (1 - share) * (SWATCH_HIGH - 20)
    return (column + 0.5) * SWATCH_WIDE / SIZE, 1 - y / SIZE


def on_strip(name, turns, share):
    top, high, period = STRIPS[name]
    return turns * period / SIZE, 1 - (top + 2 + (1 - share) * (high - 4)) / SIZE


def on_tile(name, a, b):
    left, top, wide, high = TILES[name]
    return (left + 2 + a * (wide - 4)) / SIZE, 1 - (top + 2 + (1 - b) * (high - 4)) / SIZE


class Canvas:
    def __init__(self):
        self.px = np.zeros((SIZE * FINE, SIZE * FINE, 3))

    def rect(self, x, y, wide, high, color):
        x, y, wide, high = (round(v * FINE) for v in (x, y, wide, high))
        self.px[max(y, 0):y + high, max(x, 0):x + wide] = rgb(color) if isinstance(color, str) else color

    def fill(self, points, color, clip=(0, 0, SIZE, SIZE)):
        p = np.array(points) * FINE
        low = np.maximum(np.floor(p.min(0)).astype(int), np.array(clip[:2]) * FINE)
        top = np.minimum(np.ceil(p.max(0)).astype(int), np.array(clip[2:]) * FINE)
        if (top <= low).any():
            return
        yy, xx = np.mgrid[low[1]:top[1], low[0]:top[0]] + 0.5
        inside = np.zeros(xx.shape, bool)
        for (ax, ay), (bx, by) in zip(p, np.roll(p, -1, 0)):
            if ay != by:
                inside ^= ((ay > yy) != (by > yy)) & (xx < (bx - ax) * (yy - ay) / (by - ay) + ax)
        self.px[low[1]:top[1], low[0]:top[0]][inside] = rgb(color)

    def star(self, x, y, size, color, turn=0.0, clip=(0, 0, SIZE, SIZE)):
        """An eight-pointed star, the main figure of girih."""
        points = [(size * (1 if i % 2 == 0 else 0.765) * math.cos(turn + i * math.pi / 8),
                   size * (1 if i % 2 == 0 else 0.765) * math.sin(turn + i * math.pi / 8)) for i in range(16)]
        self.fill([(x + a, y + b) for a, b in points], color, clip)

    def diamond(self, x, y, wide, high, color, clip=(0, 0, SIZE, SIZE)):
        self.fill([(x - wide, y), (x, y - high), (x + wide, y), (x, y + high)], color, clip)


def strips(c):
    top, high, step = STRIPS["rim"]
    c.rect(0, top, SIZE, high, "12357A")
    clip = (0, top + 14, SIZE, top + high - 14)
    for i in range(-1, 9):
        x, y = (i + 0.5) * step, top + high / 2
        for size, color in ((66, "EAF3F2"), (60, "1FA3A3"), (43, "EAF3F2"), (38, "12357A"), (21, "EAF3F2"), (15, "D8A23C")):
            c.star(x, y, size, color, 0, clip)
        for size, color in ((25, "EAF3F2"), (20, "2C5AA8"), (9, "EAF3F2")):
            for side in (-1, 1):
                c.star(x + step / 2, y + side * high * 0.4, size, color, math.pi / 8, clip)
        for wide, tall, color in ((15, 27, "EAF3F2"), (11, 21, "1FA3A3")):
            c.diamond(x + step / 2, y, wide, tall, color, clip)
    for y in (top + 8, top + high - 14):
        c.rect(0, y, SIZE, 6, "EAF3F2")

    top, high, step = STRIPS["bricks"]
    c.rect(0, top, SIZE, high, "D3A772")
    for i in range(-1, 17):
        for size, color in ((30, "A87443"), (23, "DDB583"), (14, "A87443"), (7, "E6CFA2")):
            c.diamond((i + 0.5) * step, top + 32, size, size, color, (0, top, SIZE, top + high))
        for side in (0, 1):
            c.diamond(i * step, top + side * high, 11, 11, "A87443", (0, top, SIZE, top + high))
    for y in range(top, top + high, 8):
        c.px[y * FINE:y * FINE + 1] *= 0.86

    top, high, step = STRIPS["band"]
    c.rect(0, top, SIZE, high, "12357A")
    clip = (0, top + 9, SIZE, top + high - 9)
    for i in range(-1, 17):
        for size, color in ((27, "EAF3F2"), (22, "1FA3A3"), (12, "EAF3F2"), (7, "12357A")):
            c.star((i + 0.5) * step, top + 32, size, color, 0, clip)
        c.diamond(i * step, top + 32, 7, 12, "D8A23C", clip)
    for y in (top + 4, top + high - 8):
        c.rect(0, y, SIZE, 4, "1FA3A3")

    top, high, step = STRIPS["drum"]
    c.rect(0, top, SIZE, high, "12357A")
    for i in range(-1, 33):
        x = (i + 0.5) * step / 2
        for wide, tall, color in ((24, 46, "EAF3F2"), (19, 42, "1FA3A3"), (11, 32, "12357A")):
            c.fill([(x + a, top + high - 9 - b) for a, b in arch_line(wide, tall)], color)
        c.diamond(x, top + 38, 3, 7, "EAF3F2")
    for y in (top, top + high - 7):
        c.rect(0, y, SIZE, 7, "2C5AA8")

    top, high, step = STRIPS["scales"]
    c.rect(0, top, SIZE, high, "1C9496")
    clip = (0, top, SIZE, top + high)
    for row in range(5):
        for i in range(-1, 33):
            x, y = (i + 0.5 * (row % 2)) * 32, top + row * 32
            for size, color in ((15, "8FD0CB"), (12, "1FA3A3" if (i + row) % 2 else "27B0AC"), (5, "147C80")):
                c.diamond(x, y, size, size * 1.05, color, clip)


def portal(c):
    """The face of a madrasa portal. The opening of the arch is cut out in the model."""
    left, top, wide, high = TILES["portal"]
    right, foot, middle = left + wide, top + high, left + wide / 2
    c.rect(left, top, wide, high, "12357A")
    for i in range(17):
        y = top + 13 + i * 22.4
        for x in (left + 13, right - 13):
            c.star(x, y, 10, "EAF3F2"), c.star(x, y, 7, "1FA3A3"), c.star(x, y, 3.2, "D8A23C")
    for i in range(1, 9):
        for size, color in ((10, "EAF3F2"), (7, "1FA3A3"), (3.2, "D8A23C")):
            c.star(left + 13 + i * 22.9, top + 13, size, color)
    c.rect(left + 26, top + 26, wide - 52, high - 26, "EAF3F2")
    c.rect(left + 29, top + 29, wide - 58, high - 29, "E6CFA2")
    c.rect(left + 37, top + 37, wide - 74, high - 37, "1FA3A3")
    c.rect(left + 40, top + 40, wide - 80, high - 40, "12357A")
    field = (left + 40, top + 40, right - 40, foot)
    for row in range(15):
        for i in range(-4, 5):
            x, y = middle + (i + 0.5 * (row % 2)) * 25, top + 51 + row * 21.6
            for size, color in ((9.5, "2C5AA8"), (6.5, "1FA3A3"), (3, "EAF3F2")):
                c.star(x, y, size, color, 0, field)
    for grow, color in ((1.2, "EAF3F2"), (1.15, "1FA3A3"), (1.06, "D8A23C"), (1.03, "E6CFA2")):
        line = arch_line(PORTAL_DOOR[0] * wide * grow, PORTAL_DOOR[1] * high * (1 + (grow - 1) * 0.55))
        c.fill([(middle + a, foot - b) for a, b in line], color)


PORTAL_DOOR = (0.5, 0.72)  # the opening, as shares of the width and the height of the portal


def tiles(c):
    x0, y0, wide, _ = TILES["paving"]
    c.rect(x0, y0, wide, wide, "D9C49B")
    half = wide / 2
    clip = (x0, y0, x0 + wide, y0 + wide)
    for x in (0, half, wide):
        for y in (0, half, wide):
            middle = x == half and y == half
            for size, color in ((66, "B99E72"), (61, "EBDCBB"), (34, "1FA3A3" if middle else "B99E72"), (29, "F2E8D0")):
                c.star(x0 + x, y0 + y, size, color, math.pi / 8, clip)
    for k in range(9):
        c.px[(y0 + k * 32) * FINE - 1:(y0 + k * 32) * FINE + 1, x0 * FINE:(x0 + wide) * FINE] *= 0.9
        c.px[y0 * FINE:(y0 + wide) * FINE, (x0 + k * 32) * FINE - 1:(x0 + k * 32) * FINE + 1] *= 0.9

    x0, y0, wide, _ = TILES["lattice"]  # the light behind a panjara, on black
    clip = (x0, y0, x0 + wide, y0 + wide)
    c.rect(x0, y0, wide, wide, "3A2208")
    for row in range(-1, 8):
        for i in range(-1, 6):
            c.diamond(x0 + (i + 0.5 * (row % 2)) * 32, y0 + row * 21, 13.5, 18, "FFC861", clip)

    x0, y0, wide, _ = TILES["carpet"]
    c.rect(x0, y0, wide, wide, "12357A")
    c.rect(x0 + 8, y0 + 8, wide - 16, wide - 16, "EAF3F2")
    c.rect(x0 + 12, y0 + 12, wide - 24, wide - 24, "1FA3A3")
    for k in range(5):
        for size, color in ((12, "EAF3F2"), (8, "12357A")):
            c.diamond(x0 + 64, y0 + 20 + k * 22, size * 2.4, size, color, (x0 + 12, y0 + 12, x0 + 116, y0 + 116))
        for side in (24, 104):
            c.diamond(x0 + side, y0 + 20 + k * 22, 7, 9, "D8A23C")

    x0, y0, wide, _ = TILES["girih"]
    clip = (x0, y0, x0 + wide, y0 + wide)
    c.rect(x0, y0, wide, wide, "12357A")
    for row in range(5):
        for i in range(5):
            for size, color in ((33, "EAF3F2"), (29, "1FA3A3"), (20, "EAF3F2"), (17, "12357A"), (8, "D8A23C")):
                c.star(x0 + i * 64, y0 + row * 64, size, color, 0, clip)
            for size, color in ((15, "EAF3F2"), (11, "2C5AA8")):
                c.star(x0 + (i + 0.5) * 64, y0 + (row + 0.5) * 64, size, color, 0, clip)


def land(c):
    """Desert on the left, mountains on the right, height from the bottom up."""
    x0, y0, wide, high = TILES["land"]
    for y in range(high * FINE):
        up = 1 - y / (high * FINE)
        desert = mix("CFA768", "EBCF97", min(up * 5, 1))
        rock = mix("9FB39B", "6D9CA3", min(up / 0.3, 1)) if up < 0.3 else mix("6D9CA3", "7FAFB8", (up - 0.3) / 0.7)
        if up > 0.68:
            rock = rgb("F2F7F6")
        share = np.linspace(0, 1, wide * FINE)[:, None]
        share = np.clip((share - 0.25) / 0.5, 0, 1)
        c.px[y0 * FINE + y, x0 * FINE:(x0 + wide) * FINE] = desert * (1 - share) + rock * share


def swatches(c):
    for i, code in enumerate(COLORS.values()):
        x, y = (i % 16) * SWATCH_WIDE, SWATCH_TOP + (i // 16) * SWATCH_HIGH
        for k in range(SWATCH_HIGH):
            light = 1.05 - 0.2 * k / SWATCH_HIGH
            c.rect(x, y + k, SWATCH_WIDE, 1, np.clip(rgb(code) * light, 0, 1))


def draw():
    """The texture as an array of bytes, first row on top."""
    c = Canvas()
    strips(c), tiles(c), portal(c), land(c), swatches(c)
    small = c.px.reshape(SIZE, FINE, SIZE, FINE, 3).mean((1, 3))
    return (np.clip(small, 0, 1) * 255 + 0.5).astype(np.uint8)
