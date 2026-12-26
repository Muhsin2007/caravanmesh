"""Samarkand: the three madrasas of the Registan, the most detailed part of the model."""
import atlas
from land import CITIES, SIZES
from shape import Shape

LIGHT = "windows_samarkand"


def tree(shape, x, y, size=1.0, tall=True):
    here = shape.at(x, y, turn=x * 90, size=size)
    here.turned([(0.05, 0), (0.035, 0.3)], "wood", 5, ends=False)
    if tall:
        here.turned([(0.03, 0.16), (0.16, 0.36), (0.17, 0.62), (0.1, 0.95), (0.01, 1.28)], "tree", 7)
    else:
        here.turned([(0.05, 0.24), (0.25, 0.4), (0.27, 0.58), (0.14, 0.76), (0.02, 0.82)], "leaf", 7)


def minaret(shape, x, y, high, radius=0.145):
    here = shape.at(x, y)
    here.box(radius * 2.5, radius * 2.5, 0.14, "clay")
    edge = lambda z: radius * (1 - 0.3 * z / high)
    marks = [0.14, high * 0.24, high * 0.34, high * 0.6, high * 0.7, high * 0.9, high]
    for i, (a, b) in enumerate(zip(marks, marks[1:])):
        thick = 1.05 if i % 2 else 1
        here.turned([(edge(a) * thick, a), (edge(b) * thick, b)], "clay", 12, ("bricks", "band")[i % 2], 4, ends=False)
    top = edge(high)
    here.turned([(top, high), (top * 1.3, high + 0.06), (top * 1.62, high + 0.13), (top * 1.62, high + 0.19), (top * 1.05, high + 0.19)], "clay", 12)
    here.turned([(top * 0.8, high + 0.19), (top * 0.8, high + 0.33)], "cobalt", 12, "drum", 2, ends=False)
    here.dome(top * 0.92, 0.24, "turquoise", high + 0.33, ribs=8)
    here.finial(high + 0.57, 0.6)


def gate(shape, light, wide, high, front, back, lit, door="wood"):
    """A portal with a deep niche. It faces -Y."""
    share_wide, share_high = atlas.PORTAL_DOOR
    line = atlas.arch_line(wide * share_wide, high * share_high)
    outline = [(-wide / 2, 0), (-wide / 2, high), (wide / 2, high), (wide / 2, 0), *line]
    face = list(range(len(outline)))[::-1]
    shape.add([(x, front, z) for x, z in outline], [face], "clay",
              [[atlas.on_tile("portal", outline[k][0] / wide + 0.5, outline[k][1] / high) for k in face]])
    for side in (-1, 1):
        x = side * wide / 2
        corners = [(x, front, 0), (x, back, 0), (x, back, high), (x, front, high)]
        shape.panel(corners if side > 0 else [corners[k] for k in (1, 0, 3, 2)], "girih", 1, 2)
    shape.panel([(wide / 2, back, 0), (-wide / 2, back, 0), (-wide / 2, back, high), (wide / 2, back, high)], "girih", 2, 3)
    shape.box(wide * 1.05, back - front + 0.07, 0.07, "cobalt", y=(front + back) / 2, z=high)
    shape.box(wide * 0.98, back - front, 0.03, "turquoise", y=(front + back) / 2, z=high + 0.07)
    # The vault narrows in two steps, like honeycomb work.
    deep, steps = min(back - front - 0.05, 0.3), ((0, 1), (0.45, 0.86), (0.45, 0.8), (1, 0.62))
    n = len(line)
    verts = [(x * k, front + deep * d, z * (0.45 + 0.55 * k) if z else 0) for d, k in steps for x, z in line]
    faces, paints = [], []
    for ring in range(3):
        for i in range(n - 1):
            a = ring * n + i
            faces.append([a, a + 1, a + n + 1, a + n])
            paints.append(("linen", "turquoise", "sky")[ring] if i % 2 or ring else "clay")
    faces.append(list(range(3 * n, 4 * n)))
    shape.add(verts, faces, [*paints, "cobalt"])
    inner = wide * share_wide * 0.62
    y, tall = front + deep, high * share_high * (0.45 + 0.55 * 0.62)
    shape.arch(inner * 0.6, tall * 0.5, door, y=y, deep=0.05)
    light.arch(inner * 0.44, tall * 0.3, lit, y=y, z=tall * 0.58, deep=0.05)


def wing(shape, light, start, stop, high):
    """Two floors of cells between the portal and the corner."""
    wide, middle = stop - start, (start + stop) / 2
    shape.box(wide, 0.86, high, "clay", x=middle, y=0.27)
    shape.frieze(wide + 0.012, 0.872, high - 0.15, high - 0.03, "band", middle, 0.27, 0.13)
    shape.box(wide + 0.03, 0.9, 0.05, "linen", x=middle, y=0.27, z=high)
    count = max(round(wide / 0.26), 1)
    for level in (0.05, 0.5):
        for i in range(count):
            x = start + (i + 0.5) * wide / count
            shape.window(light, 0.12, 0.23, LIGHT, "sky" if level < 0.3 else "turquoise", x, -0.17, 0.02 + (high - 0.12) * level)
        shape.box(wide, 0.03, 0.02, "linen", x=middle, y=-0.175, z=(high - 0.12) * level)


def madrasa(shape, light, wide, high, domes, tower):
    portal, low = wide * 0.46, high * 0.52
    gate(shape, light, portal, high, -0.32, 0.24, LIGHT)
    for side in (-1, 1):
        wing(shape, light, *sorted((side * portal / 2, side * wide / 2)), low)
        minaret(shape, side * (wide / 2 + 0.13), -0.1, tower)
    for x, radius, ribs in domes:
        here = shape.at(x, 0.42, low + 0.05)
        here.turned([(radius * 1.05, 0), (radius * 1.05, 0.08)], "clay", 16)
        here.turned([(radius * 0.88, 0.08), (radius * 0.88, 0.34)], "cobalt", 20, "drum", 4, ends=False)
        here.turned([(radius * 0.9, 0.34), (radius * 0.99, 0.38), (radius * 0.99, 0.4)], "glaze", 20)
        here.dome(radius, radius * 1.42, "turquoise", 0.4, ribs=ribs)
        here.finial(0.4 + radius * 1.42, 1.1)


def samarkand(home):
    x, y = CITIES["samarkand"]
    city, light = (Shape().at(x, y, size=SIZES["samarkand"]) for _ in range(2))
    city.box(4.5, 2.3, 0.035, "stone", y=-0.45)
    city.box(4.36, 2.16, 0.035, "linen", y=-0.45, z=0.035)
    city.panel([(-2.1, -1.45, 0.074), (2.1, -1.45, 0.074), (2.1, 0.65, 0.074), (-2.1, 0.65, 0.074)], "paving", 6, 3)
    parts = ((0, 1.0, 0, 2.5, 1.85, ((-0.82, 0.42, 16),), 1.7), (-2.15, -0.1, 52, 2.1, 1.7, ((0.72, 0.3, 14), (-0.72, 0.3, 14)), 1.95),
             (2.15, -0.1, -52, 2.1, 1.7, ((-0.72, 0.34, 14), (0.72, 0.34, 14)), 1.95))
    for px, py, turn, wide, high, domes, tower in parts:
        madrasa(city.at(px, py, turn=turn), light.at(px, py, turn=turn), wide, high, domes, tower)
    for i, (tx, ty) in enumerate(((-3.3, 0.9), (3.3, 0.9), (-1.55, 1.75), (1.55, 1.75))):
        tree(city, tx, ty, 0.95, i % 2 == 0)
    return city.build("samarkand", home, (x, y, 0)), light.build("windows_samarkand", home, (x, y, 0))
