"""Everything that moves or is held: the caravan, the train, the plane, the lanterns, the guide."""
import math

import bpy
from mathutils import Matrix

from land import RAIL_LINE, ROAD_LINE, along, ground
from shape import Shape

CARAVAN, STEP = 0.29, 0.085  # the driver's place on the road and the gap, as shares of its length
TRAIN, GAP = 0.46, 0.098


def head(shape, z, hat):
    here = shape.at(z=z)
    here.turned([(0.03, -0.04), (0.035, 0), (0.062, 0.035), (0.066, 0.075), (0.045, 0.12), (0.02, 0.13)], "skin", 8)
    for y in (-0.024, 0.024):
        here.box(0.012, 0.012, 0.016, "black", x=0.061, y=y, z=0.045)
    if hat == "turban":
        here.turned([(0.07, 0.065), (0.092, 0.085), (0.092, 0.115), (0.06, 0.15), (0.02, 0.165)], "linen", 9)
        here.at(z=0.15).turned([(0.025, 0), (0.02, 0.035), (0.004, 0.045)], "turquoise", 6)
    else:  # a four-sided skullcap
        here.turned([(0.069, 0.07), (0.071, 0.1), (0.055, 0.14)], "cobalt", 8, "band", 3)
        here.turned([(0.056, 0.139), (0.004, 0.158)], "cobalt", 4)


def robe(shape, coat, sash):
    """A quilted coat with a belt. The person looks along +X."""
    for y in (-0.045, 0.045):
        shape.box(0.1, 0.055, 0.04, "wood", x=0.02, y=y)
    shape.turned([(0.13, 0.03), (0.122, 0.12), (0.09, 0.24)], coat, 10, ends=False)
    shape.turned([(0.093, 0.235), (0.093, 0.265)], sash, 10, ends=False)
    shape.turned([(0.09, 0.265), (0.105, 0.36), (0.085, 0.41), (0.035, 0.435)], coat, 10)
    shape.block([(0.09, -0.012, 0.05), (0.135, -0.012, 0.05), (0.135, 0.012, 0.05), (0.09, 0.012, 0.05)],
                [(0.07, -0.012, 0.4), (0.106, -0.012, 0.36), (0.106, 0.012, 0.36), (0.07, 0.012, 0.4)], "linen", False)


def arm(shape, side, elbow, hand, coat):
    shape.limb((0, side * 0.085, 0.385), elbow, 0.042, 0.036, coat)
    shape.limb(elbow, hand, 0.036, 0.034, coat)
    shape.limb(hand, [h + (h - e) * 0.25 for h, e in zip(hand, elbow)], 0.022, 0.018, "skin", 5)


def driver(shape):
    robe(shape, "cobalt", "gold")
    head(shape, 0.46, "turban")
    arm(shape, 1, (-0.03, 0.14, 0.29), (-0.11, 0.12, 0.24), "cobalt")
    arm(shape, -1, (0.05, -0.14, 0.29), (0.15, -0.13, 0.3), "cobalt")
    shape.limb((0.17, -0.13, 0), (0.17, -0.13, 0.56), 0.013, 0.011, "wood", 5)


def camel(shape):
    """A two-humped camel with a carpet and packs. It looks along +X."""
    shape.tube([(-0.34, 0.45, 0.04, 0.05), (-0.28, 0.44, 0.105, 0.11), (-0.12, 0.42, 0.13, 0.125), (0.08, 0.42, 0.13, 0.13),
                (0.22, 0.44, 0.105, 0.125), (0.3, 0.46, 0.05, 0.07)], "camel", 10)
    shape.tube([(0.2, 0.43, 0.07, 0.09), (0.32, 0.42, 0.062, 0.078), (0.41, 0.5, 0.05, 0.062), (0.44, 0.64, 0.042, 0.052), (0.45, 0.77, 0.042, 0.05)], "camel", 8)
    shape.tube([(0.3, 0.355, 0.03, 0.03), (0.4, 0.43, 0.032, 0.035), (0.462, 0.55, 0.025, 0.03), (0.475, 0.65, 0.012, 0.012)], "fur", 6)
    shape.tube([(0.4, 0.8, 0.035, 0.04), (0.46, 0.815, 0.052, 0.054), (0.54, 0.79, 0.042, 0.042), (0.62, 0.765, 0.036, 0.034), (0.645, 0.755, 0.022, 0.02)], "camel", 8)
    for y in (-0.04, 0.04):
        shape.limb((0.42, y, 0.84), (0.4, y * 1.5, 0.895), 0.018, 0.005, "fur", 4)
        shape.box(0.016, 0.012, 0.016, "black", x=0.508, y=y * 1.2, z=0.808)
    for x in (-0.17, 0.12):  # humps
        shape.at(x, 0, 0.5).turned([(0.1, 0), (0.092, 0.07), (0.06, 0.14), (0.022, 0.175)], "camel", 9)
        shape.at(x, 0, 0.585).turned([(0.07, 0), (0.055, 0.06), (0.018, 0.1)], "fur", 7)
    shape.limb((-0.335, 0, 0.46), (-0.38, 0, 0.27), 0.016, 0.01, "camel", 5)
    shape.limb((-0.378, 0, 0.28), (-0.385, 0, 0.2), 0.02, 0.006, "fur", 5)
    for x, swing in ((-0.23, 0.045), (0.2, -0.035)):
        for side in (-1, 1):
            foot = x + swing * side
            shape.limb((x, side * 0.075, 0.42), ((x + foot) / 2 + 0.01, side * 0.08, 0.2), 0.06, 0.032, "camel", 7)
            shape.limb(((x + foot) / 2 + 0.01, side * 0.08, 0.21), (foot, side * 0.08, 0.03), 0.03, 0.022, "camel", 6)
            shape.at(foot + 0.012, side * 0.08).turned([(0.038, 0), (0.036, 0.022), (0.02, 0.04)], "fur", 7)
    # The carpet lies between the humps and hangs on both sides.
    x, w = -0.035, 0.105
    shape.panel([(x + w, -0.09, 0.552), (x + w, 0.09, 0.552), (x - w, 0.09, 0.552), (x - w, -0.09, 0.552)], "carpet")
    for side in (-1, 1):
        a, top, low = side * w, side * 0.09, side * 0.152
        shape.panel([(x + a, low, 0.3), (x - a, low, 0.3), (x - a, top, 0.552), (x + a, top, 0.552)], "carpet")
        shape.box(0.2, 0.08, 0.13, "linen", x=x, y=side * 0.195, z=0.36)
        shape.box(0.05, 0.088, 0.136, "cobalt", x=x, y=side * 0.196, z=0.357)
    shape.at(x, 0, 0.552).limb((0, -0.1, 0.05), (0, 0.1, 0.05), 0.045, 0.045, "gold", 8)


def car(shape, nose):
    """One coach. Its section is lofted along X; the nose looks along `nose`, 0 in the middle coach."""
    outline = [(-0.17, 0.09), (0.17, 0.09), (0.19, 0.17), (0.185, 0.27), (0.17, 0.36), (0.13, 0.44), (0.06, 0.475), (-0.06, 0.475),
               (-0.13, 0.44), (-0.17, 0.36), (-0.185, 0.27), (-0.19, 0.17)]
    paint = ["dark", "cobalt", "turquoise", "black", "glaze", "glaze", "glaze", "glaze", "glaze", "black", "turquoise", "cobalt"]
    way = nose or 1
    stations = [(-0.5, 1, 1), (0.5, 1, 1)]
    if nose:
        stations += [(0.68, 0.97, 0.95), (0.84, 0.84, 0.8), (0.97, 0.6, 0.56), (1.02, 0.4, 0.4)]
    rings = [[(way * x, way * y * wide, 0.09 + (z - 0.09) * tall) for y, z in outline] for x, wide, tall in stations]
    shape.loft(rings, paint)
    for k in range(5):  # posts between the windows
        for side in (-1, 1):
            x = way * (-0.42 + 0.21 * k)
            shape.block([(x - 0.02, side * 0.186 - 0.004, 0.265), (x + 0.02, side * 0.186 - 0.004, 0.265), (x + 0.02, side * 0.186 + 0.004, 0.265), (x - 0.02, side * 0.186 + 0.004, 0.265)],
                        [(x - 0.02, side * 0.172 - 0.004, 0.362), (x + 0.02, side * 0.172 - 0.004, 0.362), (x + 0.02, side * 0.172 + 0.004, 0.362), (x - 0.02, side * 0.172 + 0.004, 0.362)], "glaze", False)
    if nose:  # the windscreen and the lights
        shape.block([(way * a, b, c) for a, b, c in ((0.68, -0.1, 0.42), (0.87, -0.08, 0.34), (0.87, 0.08, 0.34), (0.68, 0.1, 0.42))[::way]],
                    [(way * a, b, c) for a, b, c in ((0.69, -0.09, 0.468), (0.865, -0.07, 0.396), (0.865, 0.07, 0.396), (0.69, 0.09, 0.468))[::way]], "black", False)
        for y in (-0.075, 0.075):
            shape.box(0.035, 0.045, 0.03, "gold", x=way * 0.995, y=y, z=0.165)
    else:
        shape.box(0.4, 0.16, 0.05, "stone", z=0.465)
    for x in (-0.33, 0.33):  # bogies
        shape.box(0.26, 0.26, 0.06, "dark", x=way * x, z=0.05)
        for a in (-0.08, 0.08):
            for y in (-0.14, 0.14):
                shape.at(way * x + a, y - 0.015, 0.045).limb((0, 0, 0), (0, 0.03, 0), 0.045, 0.045, "steel", 8)
    if nose != 1:
        shape.box(0.09, 0.24, 0.28, "black", x=0.535 if nose == 0 else 0.5, z=0.13)
    if nose != -1:
        shape.box(0.09, 0.24, 0.28, "black", x=-0.535, z=0.13)


def wing(shape, root, tip, thick, paint):
    """A tapering plate between two outlines."""
    faces = [[3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]
    shape.solid([*root, *tip], faces, paint)


def plane(shape):
    """Looks along +X."""
    shape.tube([(-1.12, 0.1, 0.02, 0.025), (-0.9, 0.07, 0.07, 0.075), (-0.55, 0.02, 0.145, 0.15), (-0.2, 0, 0.175, 0.18), (0.6, 0, 0.175, 0.18),
                (0.82, -0.01, 0.15, 0.155), (0.98, -0.03, 0.1, 0.1), (1.07, -0.045, 0.04, 0.04)], "glaze", 14)
    for side in (-1, 1):
        flat = lambda x, y, z, long, thick: [(x - long / 2, y, z), (x, y, z - thick / 2), (x + long / 2, y, z), (x, y, z + thick / 2)]
        wing(shape, flat(0.12, side * 0.1, -0.07, 0.62, 0.07), flat(-0.4, side * 1.2, 0.06, 0.2, 0.03), 0, "turquoise")
        wing(shape, flat(-0.4, side * 1.18, 0.055, 0.2, 0.03), flat(-0.5, side * 1.25, 0.22, 0.1, 0.02), 0, "cobalt")
        wing(shape, flat(-0.86, side * 0.03, 0.09, 0.3, 0.05), flat(-1.08, side * 0.47, 0.15, 0.13, 0.02), 0, "cobalt")
        shape.tube([(-0.02, -0.17, 0.05, 0.05), (0.1, -0.175, 0.075, 0.075), (0.26, -0.175, 0.078, 0.078), (0.31, -0.175, 0.066, 0.066)], "cobalt", 10)
        engine = shape.at(0, side * 0.45, 0)
        engine.tube([(-0.12, -0.13, 0.03, 0.03), (0.0, -0.13, 0.075, 0.075), (0.18, -0.13, 0.082, 0.082), (0.22, -0.13, 0.066, 0.066)], "cobalt", 10)
        engine.tube([(0.218, -0.13, 0.055, 0.055), (0.223, -0.13, 0.05, 0.05)], "black", 10)
        for k in range(11):  # cabin windows
            shape.box(0.045, 0.012, 0.05, "deep", x=-0.42 + 0.1 * k, y=side * 0.172, z=0.025)
        shape.box(0.1, 0.02, 0.05, "black", x=0.86, y=side * 0.112, z=0.045)
    edge = lambda x, z, long: [(x - long / 2, 0, z), (x, -0.025, z), (x + long / 2, 0, z), (x, 0.025, z)]
    wing(shape, edge(-0.84, 0.08, 0.38), edge(-1.08, 0.56, 0.17), 0, "cobalt")
    shape.block([(0.79, -0.075, 0.09), (0.92, -0.06, 0.06), (0.92, 0.06, 0.06), (0.79, 0.075, 0.09)],
                [(0.8, -0.06, 0.158), (0.915, -0.048, 0.112), (0.915, 0.048, 0.112), (0.8, 0.06, 0.158)], "black", False)


def lamp(shape, size=1.0):
    """A glazed lantern that hangs from its ring at z = 0."""
    here = shape.at(size=size)
    here.turned([(0.012, 0.02), (0.012, -0.06)][::-1], "gold", 5)
    here.turned([(0.115, -0.13), (0.07, -0.085), (0.02, -0.05)], "cobalt", 8, ends="both")
    here.turned([(0.06, -0.34), (0.098, -0.28), (0.098, -0.2), (0.075, -0.13)], "lamp", 8)
    for i in range(8):
        a = math.pi * i / 4
        spot = lambda r, z: (r * math.cos(a), r * math.sin(a), z)
        here.limb(spot(0.103, -0.285), spot(0.103, -0.195), 0.01, 0.01, "gold", 4)
        here.limb(spot(0.103, -0.195), spot(0.08, -0.125), 0.01, 0.01, "gold", 4)
    here.turned([(0.02, -0.4), (0.05, -0.37), (0.075, -0.345), (0.075, -0.325)], "cobalt", 8, ends="both")


def string(row):
    """A string of three lanterns under a small roof."""
    for side in (-0.8, 0.8):
        row.box(0.2, 0.2, 0.06, "stone", x=side)
        row.box(0.075, 0.075, 1.1, "wood", x=side)
        ends = [[(x + a * 0.03, b * 0.03, z) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for x, z in ((side, 0.82), (side * 0.72, 1.02))]
        row.block(*ends, "wood", False)
    row.box(1.84, 0.1, 0.07, "wood", z=1.06)
    row.box(1.9, 0.2, 0.04, "cobalt", z=1.13)
    for k in (-0.44, 0, 0.44):
        lamp(row.at(k, 0, 1.05, 22.5), 1.3)


def lanterns(home):
    """One string by the hotels of each city, in one object."""
    strings = Shape()
    for x, y, turn in ((6.5, -2.1, 10), (1.5, -1.15, 4), (-7.3, -4.75, -10)):
        string(strings.at(x, y, ground(x, y), turn))
    return strings.build("lantern", home)


def guide(home):
    spot = (-2.1, -0.75, 0.09)
    here = Shape().at(*spot, -115, 1.7)
    robe(here, "turquoise", "cobalt")
    head(here, 0.46, "cap")
    arm(here, 1, (0.02, 0.15, 0.3), (0.1, 0.19, 0.37), "turquoise")
    arm(here, -1, (0.05, -0.14, 0.3), (0.15, -0.13, 0.36), "turquoise")
    here.limb((0.165, -0.13, 0), (0.165, -0.13, 0.74), 0.014, 0.012, "wood", 6)
    here.limb((0.15, -0.13, 0.72), (0.3, -0.13, 0.72), 0.012, 0.01, "wood", 5)
    lamp(here.at(0.28, -0.13, 0.7), 0.72)
    return here.build("guide", home, spot)


def group(name, home, parts):
    """The parts stand in the axes of the scene, so the site can move each one along the path."""
    head_ = bpy.data.objects.new(name, None)
    head_.empty_display_size = 0.3
    home.objects.link(head_)
    for part in parts:
        part.parent = head_
    return head_


def place(thing, line, share, lift):
    spot, turn = along(line, share)
    thing.location = (*spot, ground(*spot) + lift)
    thing.rotation_euler = (0, 0, math.radians(turn))


def twin(first, name, home):
    made = bpy.data.objects.new(name, first.data)
    home.objects.link(made)
    return made


def travellers(home):
    leader, beast = Shape().at(size=1.5), Shape().at(size=1.5)
    driver(leader)
    camel(beast)
    walkers = [leader.build("driver", home), beast.build("camel_1", home)]
    walkers += [twin(walkers[1], f"camel_{i}", home) for i in (2, 3)]
    for i, walker in enumerate(walkers):
        place(walker, ROAD_LINE, CARAVAN - STEP * i, 0.05)
    group("caravan", home, walkers)["shares"] = [round(CARAVAN - STEP * i, 3) for i in range(4)]

    cars = []
    for i, nose in enumerate((1, 0, -1)):
        coach = Shape().at(size=1.35)
        car(coach, nose)
        cars.append(coach.build(f"car_{i + 1}", home))
        place(cars[-1], RAIL_LINE, TRAIN + GAP * (1 - i), 0.12)
    group("train", home, cars)["shares"] = [round(TRAIN + GAP * (1 - i), 3) for i in range(3)]

    air = Shape()
    plane(air)
    flying = air.build("plane", home)
    flying.matrix_world = Matrix.Translation((-5.0, 2.6, 5.3)) @ Matrix.Rotation(math.radians(200), 4, "Z") @ Matrix.Rotation(math.radians(-8), 4, "Y")
    lanterns(home)
    guide(home)
