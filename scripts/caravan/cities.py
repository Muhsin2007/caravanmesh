"""Tashkent and Bukhara."""
import math

from land import CITIES, SIZES
from registan import gate, tree
from shape import Shape


def house(city, light, x, y, turn, wide, high, floors):
    here, lit, name = city.at(x, y, turn=turn), light.at(x, y, turn=turn), "windows_tashkent"
    here.box(wide, 0.6, high, "clay")
    here.box(wide + 0.1, 0.7, 0.05, "roof", z=high)
    here.box(wide - 0.06, 0.54, 0.05, "brick", z=high + 0.05)
    here.box(wide + 0.02, 0.62, 0.07, "stone")
    step = high / floors
    for floor in range(floors):
        for k in (-1, 0, 1):
            if floor == 0 and k == 0:
                here.box(0.15, 0.04, step * 0.66, "deep", y=-0.31)
                continue
            z = floor * step + step * 0.34
            here.box(0.17, 0.03, 0.25, "linen", x=k * wide * 0.3, y=-0.31, z=z - 0.025)
            lit.panel([(k * wide * 0.3 + a * 0.06, -0.34, z + b) for a, b in ((-1, 0), (1, 0), (1, 0.2), (-1, 0.2))], "lattice", paint=name)
        if floor:
            here.box(wide * 0.9, 0.14, 0.03, "wood", y=-0.36, z=floor * step)
            here.box(wide * 0.9, 0.02, 0.02, "wood", y=-0.42, z=floor * step + 0.12)
            for k in range(6):
                here.box(0.018, 0.018, 0.12, "wood", x=(k - 2.5) * wide * 0.17, y=-0.42, z=floor * step + 0.02)


def chorsu(city, light):
    city.turned([(1.5, 0), (1.5, 0.05), (1.44, 0.05)], "stone", 24)
    city.turned([(1.33, 0.05), (1.33, 0.42)], "clay", 24, ends=False)
    city.turned([(1.35, 0.36), (1.35, 0.46)], "cobalt", 24, "band", 26, ends=False)
    city.turned([(1.33, 0.46), (1.46, 0.5), (1.46, 0.55), (1.3, 0.56)], "linen", 24)
    line = [(1.3, 0.56), (1.27, 0.72), (1.17, 0.93), (0.98, 1.14), (0.7, 1.33), (0.42, 1.44)]
    city.turned(line, "turquoise", 32, "scales", 6, ends=False)
    for i in range(16):  # ribs of the dome
        rib = city.at(turn=22.5 * i)
        for (a, b), (c, d) in zip(line, line[1:]):
            rib.block([(a - 0.02, -0.025, b), (a + 0.03, -0.025, b), (a + 0.03, 0.025, b), (a - 0.02, 0.025, b)],
                      [(c - 0.02, -0.02, d + 0.01), (c + 0.03, -0.02, d + 0.01), (c + 0.03, 0.02, d + 0.01), (c - 0.02, 0.02, d + 0.01)], "deep", False)
    city.turned([(0.44, 1.42), (0.44, 1.5), (0.4, 1.5)], "linen", 16)
    city.turned([(0.36, 1.5), (0.36, 1.62)], "cobalt", 16, "drum", 5, ends=False)
    city.turned([(0.42, 1.62), (0.4, 1.66), (0.2, 1.78), (0.03, 1.84)], "turquoise", 16)
    city.finial(1.84, 0.9)
    for i in range(16):
        spot = city.at(turn=22.5 * i)
        if i % 4:
            spot.window(light.at(turn=22.5 * i), 0.17, 0.22, "windows_tashkent", "cobalt", y=-1.325, z=0.09)
        else:
            porch = city.at(turn=22.5 * i).at(0, -1.36)
            porch.box(0.5, 0.26, 0.5, "clay")
            porch.box(0.56, 0.32, 0.05, "cobalt", z=0.5)
            porch.arch(0.32, 0.42, "turquoise", y=-0.13)
            porch.arch(0.24, 0.34, "dark", y=-0.14, deep=0.07)


def tower(city, light, x, y):
    here = city.at(x, y)
    here.turned([(0.5, 0), (0.5, 0.06), (0.42, 0.06)], "stone", 12)
    for i in range(3):
        a = math.radians(120 * i + 30)
        here.limb((0.72 * math.cos(a), 0.72 * math.sin(a), 0), (0.08 * math.cos(a), 0.08 * math.sin(a), 1.75), 0.075, 0.045, "glaze", 6)
        here.limb((0.4 * math.cos(a), 0.4 * math.sin(a), 0.85), (0, 0, 0.85), 0.03, 0.03, "steel", 5)
        here.box(0.2, 0.2, 0.07, "stone", x=0.72 * math.cos(a), y=0.72 * math.sin(a))
    here.turned([(0.15, 0.06), (0.12, 1.9)], "glaze", 10, ends=False)
    here.turned([(0.12, 1.86), (0.3, 1.97), (0.36, 2.04)], "steel", 14, ends=False)
    here.turned([(0.36, 2.04), (0.36, 2.2)], "cobalt", 14, "band", 7, ends=False)
    here.turned([(0.39, 2.2), (0.39, 2.24), (0.2, 2.34), (0.12, 2.38)], "cobalt", 14)
    here.turned([(0.1, 2.38), (0.075, 2.78)], "glaze", 8, ends=False)
    here.turned([(0.08, 2.78), (0.17, 2.84), (0.17, 2.92), (0.07, 2.98)], "turquoise", 10)
    marks = [2.98, 3.3, 3.55, 3.8, 4.05, 4.4]
    for i, (a, b) in enumerate(zip(marks, marks[1:])):
        here.turned([(0.06 - 0.011 * i, a), (0.049 - 0.011 * i, b)], ("glaze", "cobalt")[i % 2], 6)


def station(city, light, x, y, turn):
    here, lit = city.at(x, y, turn=turn), light.at(x, y, turn=turn)
    here.box(1.3, 0.8, 0.05, "stone", y=-0.04)
    here.box(1.18, 0.56, 0.5, "linen")
    here.frieze(1.19, 0.57, 0.39, 0.48, "band", period=0.1)
    here.box(1.26, 0.64, 0.05, "cobalt", z=0.5)
    here.box(0.44, 0.64, 0.74, "linen", y=-0.02)
    here.box(0.5, 0.7, 0.05, "cobalt", y=-0.02, z=0.74)
    here.at(0, -0.02).turned([(0.17, 0.79), (0.17, 0.87)], "cobalt", 12, "drum", 3, ends=False)
    here.at(0, -0.02).dome(0.18, 0.22, "turquoise", 0.87, ribs=8)
    here.window(lit, 0.2, 0.4, "windows_tashkent", "cobalt", y=-0.34, z=0.05)
    for k in (-0.5, -0.32, 0.32, 0.5):
        here.window(lit, 0.1, 0.25, "windows_tashkent", "turquoise", x=k, y=-0.28, z=0.07)


def tashkent(home):
    x, y = CITIES["tashkent"]
    city, light = (Shape().at(x, y, size=SIZES["tashkent"]) for _ in range(2))
    chorsu(city, light)
    tower(city, light, -1.75, 1.45)
    for plan in ((-1.9, -0.45, 8, 0.78, 0.8, 2), (-1.35, -1.35, -6, 0.8, 0.46, 1), (1.6, 1.15, 0, 0.8, 1.15, 3), (0.5, 1.8, 5, 0.75, 0.84, 2)):
        house(city, light, *plan)
    station(city, light, 1.95, -1.0, -6)
    for i, spot in enumerate(((-0.62, -1.72), (0.5, -1.72), (2.35, 0.45), (-2.55, -0.9))):
        tree(city, *spot, 0.72, i != 1)
    return city.build("tashkent", home, (x, y, 0)), light.build("windows_tashkent", home, (x, y, 0))


def kalyan(city, light, x, y):
    here, name = city.at(x, y), "windows_bukhara"
    here.turned([(0.52, 0), (0.52, 0.12), (0.45, 0.16)], "stone", 16)
    edge = lambda z: 0.41 - 0.05 * z
    marks = [0.16, 0.42, 0.56, 0.86, 1.0, 1.3, 1.44, 1.74, 1.88, 2.14, 2.26, 2.42, 2.6, 2.72]
    for i, (a, b) in enumerate(zip(marks, marks[1:])):
        if i % 2:
            here.turned([(edge(a) * 1.05, a), (edge(b) * 1.05, b)], "clay", 16, "bricks", 8, ends=False)
        else:
            blue = i == 10
            here.turned([(edge(a), a), (edge(b), b)], "mud", 16, "band" if blue else None, 8, ends=False)
    here.turned([(0.27, 2.72), (0.33, 2.8), (0.36, 2.82), (0.42, 2.92), (0.44, 2.98)], "brick", 16)
    here.turned([(0.38, 2.98), (0.38, 3.34)], "clay", 16, ends=False)
    for i in range(8):
        here.at(turn=45 * i).window(light.at(x, y, turn=45 * i), 0.13, 0.24, name, "brick", y=-0.365, z=3.03)
    here.turned([(0.38, 3.34), (0.46, 3.42), (0.48, 3.5), (0.42, 3.52)], "brick", 16, ends=False)
    here.turned([(0.42, 3.52), (0.3, 3.62), (0.12, 3.72)], "clay", 16)
    here.turned([(0.09, 3.7), (0.08, 3.86), (0.02, 3.96)], "brick", 8)


def ark(city, light, x, y, turn):
    here, lit, name = city.at(x, y, turn=turn), light.at(x, y, turn=turn), "windows_bukhara"
    wide, deep, high = 1.12, 0.72, 1.05
    low = [(-wide, -deep), (wide, -deep), (wide, deep), (-wide, deep)]
    here.block([(a, b, 0) for a, b in low], [(a * 0.9, b * 0.86, high) for a, b in low], "mud")
    lean = lambda z: 1 - 0.14 * z / high
    for k in (-0.92, -0.66, 0.66, 0.92):  # round buttresses
        here.at(k * 0.98, -deep * 0.95).turned([(0.17, 0), (0.12, high * 0.9), (0.06, high)], "mud", 8)
    for k in (-0.45, 0.45):
        for x_ in (-1, 1):
            here.at(x_ * wide * 0.95, k).turned([(0.17, 0), (0.12, high * 0.9), (0.06, high)], "mud", 8)
    for i in range(9):  # battlements
        for side in (-1, 1):
            here.box(0.13, 0.09, 0.13, "mud", x=(i - 4) * 0.225, y=side * deep * 0.83, z=high - 0.01)
    for i in range(5):
        for side in (-1, 1):
            here.box(0.09, 0.13, 0.13, "mud", x=side * wide * 0.87, y=(i - 2) * 0.24, z=high - 0.01)
    for level in (0.45, 0.72):  # beam ends
        for k in (-0.79, 0.79):
            here.limb((k, -deep * lean(level * high) + 0.05, level * high), (k, -deep * lean(level * high) - 0.09, level * high), 0.022, 0.022, "wood", 5)
    for side in (-1, 1):  # gate towers
        spot = here.at(side * 0.36, -0.78)
        spot.turned([(0.2, 0), (0.155, 1.16)], "mud", 12, ends=False)
        spot.turned([(0.17, 1.08), (0.17, 1.16)], "cobalt", 12, "band", 4, ends=False)
        spot.turned([(0.155, 1.16), (0.2, 1.21), (0.2, 1.3), (0.14, 1.31)], "clay", 12)
        spot.turned([(0.13, 1.31), (0.1, 1.38), (0.02, 1.45)], "brick", 10)
    here.box(0.5, 0.16, 0.98, "clay", y=-0.72)
    here.box(0.54, 0.24, 0.05, "wood", y=-0.76, z=0.98)
    here.arch(0.34, 0.56, "turquoise", y=-0.8)
    here.arch(0.25, 0.47, "wood", y=-0.81, deep=0.07)
    for k in (-0.13, 0, 0.13):
        here.window(lit, 0.065, 0.16, name, "wood", x=k, y=-0.8, z=0.7)
    for k in (-0.79, 0.79):
        here.window(lit, 0.11, 0.22, name, "brick", x=k, y=-0.655, z=0.3)
    here.block([(-0.2, -1.12, 0), (0.2, -1.12, 0), (0.2, -0.78, 0), (-0.2, -0.78, 0)],
               [(-0.2, -1.1, 0.01), (0.2, -1.1, 0.01), (0.2, -0.78, 0.06), (-0.2, -0.78, 0.06)], "stone", False)


def market(city, light, x, y, turn):
    here, lit, name = city.at(x, y, turn=turn), light.at(x, y, turn=turn), "windows_bukhara"
    here.box(1.64, 1.14, 0.05, "stone")
    here.box(1.5, 1.0, 0.44, "clay", z=0.03)
    here.frieze(1.512, 1.012, 0.36, 0.46, "band", period=0.115)
    here.box(1.56, 1.06, 0.04, "linen", z=0.47)
    gate(here.at(0, -0.5), lit.at(0, -0.5), 0.5, 0.64, -0.06, 0.2, name)
    here.turned([(0.44, 0.51), (0.44, 0.7)], "clay", 16)
    for i in range(8):
        here.at(turn=45 * i + 22.5).window(lit.at(turn=45 * i + 22.5), 0.09, 0.12, name, "cobalt", y=-0.425, z=0.55)
    here.turned([(0.46, 0.7), (0.47, 0.73), (0.43, 0.74)], "glaze", 16)
    here.dome(0.42, 0.46, "turquoise", 0.74, ribs=14)
    here.finial(1.2, 0.9)
    for a in (-0.56, 0.56):
        for b in (-0.27, 0.3):
            spot = here.at(a, b)
            spot.turned([(0.2, 0.51), (0.2, 0.58)], "cobalt", 12, "drum", 4, ends=False)
            spot.dome(0.205, 0.22, "turquoise", 0.58, ribs=8)
            spot.finial(0.8, 0.5)
    for k in (-0.5, 0.5):
        here.window(lit, 0.19, 0.27, name, "turquoise", x=k, y=-0.51, z=0.06)


def bukhara(home):
    x, y = CITIES["bukhara"]
    city, light = (Shape().at(x, y, size=SIZES["bukhara"]) for _ in range(2))
    kalyan(city, light, 0.75, 0.75)
    ark(city, light, -1.05, 0.55, 14)
    market(city, light, 0.75, -0.9, -6)
    for i, spot in enumerate(((-1.98, -0.55), (-0.3, -0.4), (1.85, 0.2))):
        tree(city, *spot, 0.78, i != 1)
    return city.build("bukhara", home, (x, y, 0)), light.build("windows_bukhara", home, (x, y, 0))
