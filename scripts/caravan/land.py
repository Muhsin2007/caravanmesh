"""The table, the desert, the mountains, the road and the railway."""
import math

from mathutils import Vector

import atlas
from shape import Shape

RADIUS = 10.0
CITIES = {"tashkent": (5.6, 3.2), "samarkand": (-1.0, 0.7), "bukhara": (-6.0, -3.0)}
SIZES = {"tashkent": 1.15, "samarkand": 1.25, "bukhara": 1.3}
ROAD = [(6.7, 0.5), (5.1, -0.3), (3.0, -1.9), (-0.9, -2.2), (-2.9, -3.3), (-3.8, -5.0), (-5.9, -5.7)]
RAIL = [(8.2, 1.2), (8.2, -1.0), (6.5, -4.3), (3.0, -6.9), (-1.4, -7.8), (-4.8, -7.2)]
PEAKS = [(-3.9, 6.6, 2.5, 3.0), (0.9, 6.9, 2.3, 3.0), (-1.5, 7.4, 1.5, 2.2), (4.5, 7.4, 1.35, 2.2), (2.7, 7.6, 1.1, 1.9), (-6.3, 5.4, 1.0, 2.0)]


def smooth(low, high, value):
    t = min(max((value - low) / (high - low), 0), 1)
    return t * t * (3 - 2 * t)


def path(points, steps=14):
    """A smooth line through the points."""
    line = [Vector(p) for p in points]
    line = [2 * line[0] - line[1], *line, 2 * line[-1] - line[-2]]
    out = []
    for a, b, c, d in zip(line, line[1:], line[2:], line[3:]):
        for i in range(steps):
            t = i / steps
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    return [*out, line[-2]]


def across(line, i):
    """The unit vector to the left of the line at a point."""
    ahead = (line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized()
    return Vector((-ahead.y, ahead.x))


def along(line, share):
    """The place and the direction at a share of the length."""
    left = share * sum((b - a).length for a, b in zip(line, line[1:]))
    for a, b in zip(line, line[1:]):
        ahead = b - a
        if left <= ahead.length:
            break
        left -= ahead.length
    return a + ahead.normalized() * min(left, ahead.length), math.degrees(math.atan2(ahead.y, ahead.x))


ROAD_LINE, RAIL_LINE = path(ROAD), path(RAIL)


def rim(angle):
    """The distance from the middle to the side of the octagon."""
    part = (angle + math.pi / 8) % (math.pi / 4) - math.pi / 8
    return RADIUS * math.cos(math.pi / 8) / math.cos(part)


def mountains(x, y):
    best = 0
    for px, py, high, wide in PEAKS:
        far = math.hypot(x - px, y - py) / wide
        if far < 1:
            turn = math.atan2(y - py, x - px)
            ridge = 1 + 0.2 * math.sin(5 * turn + px) * min(far * 2.2, 1) + 0.09 * math.sin(11 * turn + 2 * px) * far
            best = max(best, high * (1 - far) ** 1.25 * ridge)
    return best


def dunes(x, y):
    """Crescents: a long slope on the side of the wind, a short one behind the crest."""
    wave = (0.27 * x - 0.36 * y + 0.13 * math.sin(0.9 * x + 0.5 * y)) % 1
    slope = wave / 0.7 if wave < 0.7 else (1 - wave) / 0.3
    return 0.62 * slope ** 1.4 * max(0.25 + 0.75 * math.sin(0.62 * x + 1.7) * math.sin(0.5 * y + 0.6), 0)


def heights(x, y):
    """The height of the ground, and how much of it is rock."""
    here = Vector((x, y))
    far = here.length / rim(math.atan2(y, x))
    flat = min(smooth(2.7, 3.9, (here - Vector(c)).length) for c in CITIES.values())
    track = min(smooth(0.4, 1.25, min((here - p).length for p in line)) for line in (ROAD_LINE, RAIL_LINE))
    edge = 1 - smooth(0.88, 0.975, far)
    rock = mountains(x, y) * edge * smooth(2.2, 3.4, min((here - Vector(c)).length for c in CITIES.values()))
    sand = dunes(x, y) * track * flat * edge
    return max(sand, rock), min(rock / 0.35, 1)


def ground(x, y):
    return heights(x, y)[0]


def base(home):
    shape, turn = Shape(), math.pi / 8
    steps = [(10.35, -1.62), (10.85, -1.62), (10.95, -1.54), (10.95, -1.34), (10.8, -1.24), (10.5, -1.2)]
    shape.turned(steps, "cobalt", 8, ends="both", phase=turn)
    shape.turned([(10.5, -1.2), (10.42, -1.14), (10.42, -1.1)], "gold", 8, ends=False, phase=turn)
    shape.turned([(10.42, -1.1), (10.42, -0.2)], "glaze", 8, "rim", 72, ends=False, phase=turn)
    shape.turned([(10.42, -0.2), (10.5, -0.15), (10.5, -0.11)], "gold", 8, ends=False, phase=turn)
    shape.turned([(10.5, -0.11), (10.62, -0.04), (10.62, 0.1), (10.52, 0.18), (10.12, 0.18), (10.02, 0.1), (10.0, -0.1)], "cobalt", 8, ends=False, phase=turn)
    rings, spokes = 44, 128
    verts, tint = [(0, 0, ground(0, 0))], [heights(0, 0)]
    for ring in range(1, rings + 1):
        for i in range(spokes):
            angle = 2 * math.pi * (i + 0.5 * (ring % 2)) / spokes
            r = rim(angle) * 1.003 * ring / rings
            x, y = r * math.cos(angle), r * math.sin(angle)
            z, rock = heights(x, y)
            z *= 1 + rock * 0.16 * math.sin(ring * 12.99 + i * 78.23)  # broken stone
            verts.append((x, y, z))
            tint.append((z, rock))
    faces = [[0, 1 + i, 1 + (i + 1) % spokes] for i in range(spokes)]
    for ring in range(1, rings):
        for i in range(spokes):
            j, inner, outer = (i + 1) % spokes, 1 + (ring - 1) * spokes, 1 + ring * spokes
            if ring % 2:
                faces += [[inner + i, outer + i, outer + j], [inner + i, outer + j, inner + j]]
            else:
                faces += [[inner + i, outer + i, inner + j], [inner + j, outer + i, outer + j]]
    uvs = [[atlas.on_tile("land", 0.05 + 0.9 * tint[k][1], min(0.02 + tint[k][0] / 2.6, 1)) for k in face] for face in faces]
    shape.add(verts, faces, "sand", uvs)
    for i in range(46):  # saxaul bushes and stones
        angle, far = i * 2.399963, 0.93 * math.sqrt((i + 6) / 52)
        x, y = rim(angle) * far * math.cos(angle), rim(angle) * far * math.sin(angle)
        z, rock = heights(x, y)
        clear = min(min((Vector((x, y)) - p).length for p in line) for line in (ROAD_LINE, RAIL_LINE))
        if rock > 0.05 or clear < 0.6 or min((Vector((x, y)) - Vector(c)).length for c in CITIES.values()) < 3.3:
            continue
        spot = shape.at(x, y, z - 0.03, i * 50, 0.7 + 0.5 * ((i * 7) % 5) / 5)
        if i % 3:
            for k in range(5):
                a = k * 1.257
                spot.limb((0, 0, 0), (0.17 * math.cos(a), 0.17 * math.sin(a), 0.2 + 0.05 * (k % 2)), 0.05, 0.008, "leaf", 4)
        else:
            spot.turned([(0.16, 0), (0.18, 0.07), (0.09, 0.15), (0.03, 0.17)], "stone", 6)
    return shape.build("base", home)


def ribbon(shape, line, wide, paint, lift, foot=0.06):
    """A flat strip along a line. The texture runs along it, one turn for each unit of length."""
    verts, uvs, way = [], [], 0
    for i, p in enumerate(line):
        side = across(line, i)
        way += (p - line[i - 1]).length if i else 0
        for k in (wide / 2 + foot * 0.6, wide / 2, -wide / 2, -wide / 2 - foot * 0.6):
            q = p + side * k
            low = abs(k) > wide / 2
            verts.append((q.x, q.y, ground(q.x, q.y) + (-0.03 if low else lift)))
            uvs.append((way, k / wide + 0.5))
    faces = [[4 * i + k, 4 * i + k + 1, 4 * i + k + 5, 4 * i + k + 4] for i in range(len(line) - 1) for k in range(3)]
    shape.add(verts, faces, paint, [[uvs[k] for k in face] for face in faces] if paint == "road" else None)


def points(line, lift):
    """The path for the site, in the axes of glTF: X to the right, Y up, Z to the viewer."""
    return [round(v, 3) for p in line for v in (p.x, ground(p.x, p.y) + lift, -p.y)]


def ways(home):
    road, rail = Shape(), Shape()
    ribbon(road, ROAD_LINE, 0.5, "road", 0.05)
    ribbon(rail, RAIL_LINE, 0.62, "ballast", 0.045)
    for shift in (-0.15, 0.15):
        ribbon(rail, [p + across(RAIL_LINE, i) * shift for i, p in enumerate(RAIL_LINE)], 0.035, "steel", 0.125, 0.01)
    count = 84
    for i in range(count):
        place, turn = along(RAIL_LINE, (i + 0.5) / count)
        rail.at(*place, ground(*place) + 0.045, turn).box(0.09, 0.5, 0.045, "wood")
    for share, side in ((0.0, 1), (1.0, -1)):
        place, turn = along(RAIL_LINE, share)
        stop = rail.at(*place, 0.05, turn)
        stop.box(0.1, 0.46, 0.1, "cobalt", z=0.16)
        for y in (-0.15, 0.15):
            stop.box(0.07, 0.07, 0.2, "steel", y=y)
    road, rail = road.build("road", home), rail.build("rail", home)
    road["path"], rail["path"] = points(ROAD_LINE, 0.05), points(RAIL_LINE, 0.13)
    return road, rail
