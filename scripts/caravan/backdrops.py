"""Wide pictures for the backgrounds of the sites. Run inside Blender with the model open: `backdrops.paint(folder)`.

The model stands in a second, temporary scene with a desert up to the horizon, far mountains, a sky and clouds.
That scene is removed at the end and the windows get their light back, so the model stays as it was.
"""
import math
import random

import bmesh
import bpy
from mathutils import Vector, noise

from land import rim, smooth
from shape import linear
from stage import look

NAME = "cm_backdrops"
# mood: (sky from the horizon up, sun energy, colour, height, side, light of the sky, windows, lamps, stars, glow)
MOODS = {
    "dawn": (("FFE3BF", "F6C89A", "A9C4CB", "4C8AA6", "1D4F86"), 3.6, "FFC58A", 74, -62, 0.85, 0.5, 1.6, 0, "FFD7A0"),
    "day": (("F3EFE0", "CFE5E6", "8FC6D0", "4B9CB6", "256F9E"), 3.4, "FFEBCB", 48, -42, 0.95, 0.4, 1.0, 0, "FFFFFF"),
    "high": (("F4F1E6", "BFDDE2", "6DB2CA", "2E7DAE", "17508A"), 3.1, "FFE6C4", 52, -46, 0.8, 0.4, 1.0, 0, "CFE9EC"),
    "evening": (("FFD3A0", "F0B88C", "93ADB8", "2F6590", "12357A"), 2.4, "FFB070", 76, 58, 0.62, 1.4, 3.0, 0.25, "FFC078"),
    "gold": (("FFD09A", "E6A78C", "6479A6", "1F4C90", "12357A"), 3.6, "FFB877", 76, -56, 0.85, 1.3, 2.8, 0.3, "FFC98C"),
    "night": (("5B87A8", "2F5F8F", "173F7C", "0D2A62", "081B45"), 1.35, "A9C8FF", 50, -48, 0.55, 1.7, 5.0, 1.0, "5B87A8"),
}
CITY = ("road", "rail", "samarkand", "windows_samarkand", "tashkent", "windows_tashkent", "bukhara", "windows_bukhara", "lantern", "base")
NORTH = tuple(n for n in CITY if "bukhara" not in n)  # Samarkand without the tower in front of it
CARAVAN, TRAIN = ("driver", "camel_1", "camel_2", "camel_3"), ("car_1", "car_2", "car_3")
# picture: (mood, objects, looks at, distance, height angle, side angle, lens, shift, size)
VIEWS = {
    "registan-night": ("night", (*NORTH, "guide"), (-1.0, 0.6, 1.5), 12.5, 6, 3, 34, (-0.2, 0.12), (2400, 1000)),
    "caravan-dawn": ("dawn", ("road", "base", *CARAVAN), (4.7, -0.9, 0.9), 8.5, 5, -24, 38, (-0.17, 0.07), (2400, 900)),
    "hero": ("gold", (*CITY, "guide", *CARAVAN), (0.2, 0.4, 1.3), 14.5, 6, 11, 31, (0, 0.07), (2400, 1350)),
    "hero-tall": ("gold", (*NORTH, "guide"), (-1.0, 0.6, 1.4), 15, 6, 6, 40, (0.02, 0.02), (1080, 1600)),
    "tile-airlink": ("high", ("clouds", "plane"), (-5.0, 2.6, 5.3), 7.5, 2, 24, 60, (0, 0.03), (900, 1200)),
    "tile-staylocal": ("evening", CITY, (-6.0, -3.4, 1.3), 8.4, 7, -10, 44, (0, 0.05), (900, 1200)),
    "tile-movearound": ("day", ("road", "rail", "base", *TRAIN), (4.6, -6.0, 0.8), 6.5, 8, -40, 42, (0, 0.05), (900, 1200)),
    "tile-experiences": ("dawn", (*NORTH, "guide"), (-1.9, -0.6, 1.0), 5.6, 4, -14, 42, (0, 0.05), (900, 1200)),
    "tashkent": ("day", CITY, (5.5, 3.3, 2.2), 12.5, 9, 10, 44, (0, 0.02), (900, 1200)),
    "samarkand": ("dawn", (*NORTH, "guide"), (-1.0, 0.7, 1.5), 12, 8, 14, 46, (0, 0.1), (900, 1200)),
    "bukhara": ("evening", CITY, (-6.1, -3.1, 2.2), 11.5, 7, -8, 44, (0, 0.02), (900, 1200)),
    "airlink": ("high", ("clouds", "plane"), (-5.0, 2.6, 5.3), 6.6, -5, 10, 36, (-0.2, -0.02), (2400, 1100)),
    "staylocal": ("evening", CITY, (-6.1, -3.1, 1.9), 11, 5, -4, 32, (-0.2, 0.06), (2400, 1100)),
    "movearound": ("day", ("road", "rail", "base", *TRAIN), (4.6, -6.0, 0.8), 7.5, 6, -14, 32, (-0.2, 0.05), (2400, 1100)),
    "experiences": ("dawn", (*NORTH, "guide"), (-1.4, 0.3, 1.5), 9.5, 5, -8, 32, (-0.2, 0.1), (2400, 1100)),
}


def blend(first, second, share):
    return tuple(a + (b - a) * share for a, b in zip(linear(first), linear(second)))


def tinted(name):
    """A plain material: the colour comes from the faces, the distance fades into the horizon."""
    made = bpy.data.materials.new(name)
    nodes, links = made.node_tree.nodes, made.node_tree.links
    nodes.clear()
    new = lambda kind: nodes.new(f"ShaderNode{kind}")
    color, body, haze, mix, out = new("VertexColor"), new("BsdfPrincipled"), new("Emission"), new("MixShader"), new("OutputMaterial")
    color.layer_name, haze.name = "tone", "haze"
    body.inputs["Roughness"].default_value = 0.9
    body.inputs["Specular IOR Level"].default_value = 0.1
    eye, thin, power, less = new("CameraData"), new("Math"), new("Math"), new("Math")
    thin.operation, power.operation, less.operation = "MULTIPLY", "EXPONENT", "SUBTRACT"
    thin.inputs[1].default_value, less.inputs[0].default_value = -0.0062, 1
    links.new(eye.outputs["View Distance"], thin.inputs[0])
    links.new(thin.outputs[0], power.inputs[0])
    links.new(power.outputs[0], less.inputs[1])
    links.new(less.outputs[0], mix.inputs[0])
    links.new(color.outputs[0], body.inputs["Base Color"])
    links.new(body.outputs[0], mix.inputs[1])
    links.new(haze.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], out.inputs[0])
    return made


def mesh(name, verts, faces, tones, material, home):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    layer = data.color_attributes.new("tone", "FLOAT_COLOR", "CORNER")
    for face, tone in zip(data.polygons, tones):
        for corner in face.loop_indices:
            layer.data[corner].color = tone
    data.materials.append(material)
    thing = bpy.data.objects.new(name, data)
    home.objects.link(thing)
    return thing


def height(x, y):
    """Sand near the model, long dunes behind it, mountains in the north."""
    far = math.hypot(x, y)
    north, start = y / max(far, 1), smooth(0.945, 0.99, far / rim(math.atan2(y, x))) * 0.32  # hides the rim of the table
    wave = 0.5 + 0.5 * math.sin(0.33 * x - 0.52 * y + 2.2 * noise.noise(Vector((x * 0.05, y * 0.05, 3))))
    crest = wave ** 2.2 * (0.6 + noise.noise(Vector((x * 0.09, y * 0.09, 7))))
    dune = max(crest, 0) * smooth(11, 30, far) * (0.35 + 2.1 * smooth(-0.35, 0.35, north))
    rise = smooth(52, 100, far) * smooth(0.05, 0.4, north)
    if not rise:
        return start + dune, 0
    ridge = noise.ridged_multi_fractal(Vector((x * 0.021 + 4, y * 0.021, 0.5)), 0.95, 2.1, 5, 0.95, 2)
    return start + dune * (1 - rise) + rise * (3 + 9.5 * ridge), rise


def desert(material, home):
    spokes, radii, r = 220, [9.4, 9.6, 9.8], 10.0
    while r < 175:
        radii.append(r)
        r *= 1.043 if r < 40 else 1.028
    verts, rock = [], []
    for n, r in enumerate(radii):
        for i in range(spokes):
            angle = 2 * math.pi * (i + 0.5 * (n % 2)) / spokes
            out = rim(angle) / 10 * r if r < 14 else r
            x, y = out * math.cos(angle), out * math.sin(angle)
            z, stone = height(x, y)
            verts.append((x, y, z if n else -0.05))
            rock.append(stone)
    faces, tones = [], []
    sand, dark, stone, snow = (Vector(linear(c)[:3]) for c in ("E3C389", "CFA668", "6C8DA3", "FFFFFF"))
    for n in range(len(radii) - 1):
        for i in range(spokes):
            j, a, b = (i + 1) % spokes, n * spokes, (n + 1) * spokes
            both = [[a + i, b + i, b + j], [a + i, b + j, a + j]] if n % 2 else [[a + i, b + i, a + j], [a + j, b + i, b + j]]
            for face in both:
                p, q, s = (Vector(verts[k]) for k in face)
                steep = (q - p).cross(s - p).normalized().z
                share = min(sum(rock[k] for k in face) / 3 * 1.6, 1)
                tone = sand.lerp(dark, min((1 - steep) * 5, 1)).lerp(stone, share)
                middle = (p.z + q.z + s.z) / 3
                tone = tone.lerp(snow, share * smooth(11.5, 15.5, middle + 3 * noise.noise((p + q) * 0.13)))
                faces.append(face)
                tones.append((*tone, 1))
    return mesh("cm_far_desert", verts, faces, tones, material, home)


def clouds(material, home):
    """Heaps of cut stones: a sea of clouds below the plane."""
    chance, form = random.Random(7), bmesh.new()
    bmesh.ops.create_icosphere(form, subdivisions=2, radius=1)
    points, sides = [v.co.copy() for v in form.verts], [[v.index for v in f.verts] for f in form.faces]
    form.free()
    verts, faces, tones = [], [], []
    for _ in range(120):
        y = chance.uniform(-2, 1) if chance.random() < 0.4 else chance.uniform(1, 78)
        x, size = chance.uniform(-1, 1) * (26 + max(y, 0) * 0.9), chance.uniform(1.3, 3.0) * (1 + max(y, 0) / 60)
        low = chance.uniform(-2.6, -0.2) + max(y, 0) * 0.05
        for _ in range(chance.randint(5, 9)):
            big = size * chance.uniform(0.45, 1.0)
            place = Vector((x + chance.uniform(-1.9, 1.9) * size, y + chance.uniform(-0.8, 0.8) * size, low + chance.uniform(-0.2, 0.55) * size))
            start = len(verts)
            verts += [place + Vector((p.x * 1.25, p.y, p.z * 0.58)) * big * (1 + 0.12 * noise.noise(p * 2 + place)) for p in points]
            faces += [[start + v for v in side] for side in sides]
            tones += [(*linear("FFFDF8")[:3], 1)] * len(sides)
    return mesh("cm_far_clouds", verts, faces, tones, material, home)


def heaven():
    """The colour by the height above the horizon, a glow around the sun, and stars."""
    world = bpy.data.worlds.new(NAME)
    nodes, links = world.node_tree.nodes, world.node_tree.links
    nodes.clear()

    def new(kind, name=None, **settings):
        node = nodes.new(f"ShaderNode{kind}")
        node.name = name or node.name
        for key, value in settings.items():
            setattr(node, key, value)
        return node

    def between(low, high, name=None):
        node = new("MapRange", name)
        node.inputs["From Min"].default_value, node.inputs["From Max"].default_value = low, high
        return node

    place, split, ramp = new("TexCoord"), new("SeparateXYZ"), new("ValToRGB", "ramp")
    for spot in (0.09, 0.2, 0.4):
        ramp.color_ramp.elements.new(spot)
    for element, spot in zip(ramp.color_ramp.elements, (0.0, 0.07, 0.2, 0.42, 0.85)):
        element.position = spot
    toward, warm, glow = new("VectorMath", "sun", operation="DOT_PRODUCT"), between(0.8, 1, "warm"), new("Mix", "glow", data_type="RGBA")
    warm.interpolation_type = "SMOOTHSTEP"
    cells, dot, high = new("TexVoronoi"), between(0.085, 0.02), between(0.08, 0.4)
    cells.inputs["Scale"].default_value = 85
    star, stars = new("Math", operation="MULTIPLY"), new("Math", "stars", operation="MULTIPLY")
    both = new("Mix", data_type="RGBA", blend_type="ADD")
    both.inputs[7].default_value = (0.8, 0.88, 1, 1)
    seen, light, shown, choose, out = new("LightPath"), new("Background", "light"), new("Background"), new("MixShader"), new("OutputWorld")
    for start, end in (
        (place.outputs["Generated"], split.inputs[0]), (split.outputs["Z"], ramp.inputs[0]),
        (place.outputs["Generated"], toward.inputs[0]), (toward.outputs["Value"], warm.inputs["Value"]),
        (warm.outputs[0], glow.inputs[0]), (ramp.outputs[0], glow.inputs[6]),
        (place.outputs["Generated"], cells.inputs["Vector"]), (cells.outputs["Distance"], dot.inputs["Value"]),
        (split.outputs["Z"], high.inputs["Value"]), (dot.outputs[0], star.inputs[0]), (high.outputs[0], star.inputs[1]),
        (star.outputs[0], stars.inputs[0]), (stars.outputs[0], both.inputs[0]), (glow.outputs[2], both.inputs[6]),
        (both.outputs[2], light.inputs[0]), (both.outputs[2], shown.inputs[0]), (seen.outputs["Is Camera Ray"], choose.inputs[0]),
        (light.outputs[0], choose.inputs[1]), (shown.outputs[0], choose.inputs[2]), (choose.outputs[0], out.inputs[0]),
    ):
        links.new(start, end)
    return world


def glowing(name):
    return next(n for n in bpy.data.materials[name].node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Emission Strength"]


def tune(scene, sun, ground, mood):
    sky, energy, color, up, side, light, windows, lamps, stars, warm = MOODS[mood]
    sun.data.energy, sun.data.color = energy, linear(color)[:3]
    sun.rotation_euler = (math.radians(up), 0, math.radians(side))
    nodes = scene.world.node_tree.nodes
    for element, code in zip(nodes["ramp"].color_ramp.elements, sky):
        element.color = linear(code)
    nodes["light"].inputs[1].default_value = light
    nodes["warm"].inputs["From Min"].default_value = 0.84 if mood == "gold" else 0.8
    nodes["glow"].inputs[7].default_value = linear(warm)
    toward = sun.rotation_euler.to_matrix() @ Vector((0, 0, 1))
    toward.y = abs(toward.y) + 0.5  # the glow is behind the picture, not behind the camera
    toward.z = -0.12 if mood == "gold" else toward.z
    nodes["sun"].inputs[1].default_value = toward.normalized()
    nodes["stars"].inputs[1].default_value = stars
    ground.node_tree.nodes["haze"].inputs[0].default_value = blend(sky[0], sky[2], 0.45)
    for city in ("tashkent", "samarkand", "bukhara"):
        glowing(f"windows_{city}").default_value = windows
    glowing("lamp").default_value = lamps


def paint(folder, names=None, share=1.0, samples=0):
    """`samples` above zero draws with Cycles: slower, with light that bounces between the walls."""
    real = bpy.data.scenes["CaravanMesh"]
    model = real.collection.children["model"].objects
    before = {name: glowing(name).default_value for name in ("lamp", "windows_tashkent", "windows_samarkand", "windows_bukhara")}
    scene = bpy.data.scenes.new(NAME)
    scene.render.engine, scene.view_settings.view_transform = "CYCLES" if samples else real.render.engine, "Standard"
    if samples:
        scene.cycles.samples, scene.cycles.use_denoising = samples, True
    scene.world, home, render, linked = heaven(), scene.collection, scene.render, []

    def put(name, data, spot=(0, 0, 0)):
        thing = bpy.data.objects.new(name, data)
        thing.location = spot
        home.objects.link(thing)
        return thing

    sun, eye = put("cm_far_sun", bpy.data.lights.new("cm_far_sun", "SUN")), put("cm_far_eye", bpy.data.cameras.new("cm_far_eye"))
    sun.data.angle, eye.data.clip_end, scene.camera = math.radians(2), 400, eye
    ground = tinted("cm_far_ground")
    sand, heap = desert(ground, home), clouds(ground, home)
    lamps = [put("cm_far_lamp", bpy.data.lights.new("cm_far_lamp", "POINT"), spot) for spot in ((6.5, -2.45, 0.8), (1.5, -1.5, 0.8), (-7.3, -5.1, 0.8))]
    for lamp in lamps:
        lamp.data.color, lamp.data.shadow_soft_size = linear("FFB55E")[:3], 0.15
    render.resolution_percentage = round(100 * share)
    render.image_settings.file_format = "PNG"
    try:
        for name in names or VIEWS:
            mood, objects, aim, far, up, side, lens, shift, size = VIEWS[name]
            for thing in linked:
                home.objects.unlink(thing)
            linked = [model[n] for n in objects if n != "clouds"]
            for thing in linked:
                home.objects.link(thing)
            heap.hide_render, sand.hide_render = "clouds" not in objects, "clouds" in objects
            render.film_transparent = not objects  # the mountains alone: the page draws the sky
            render.image_settings.color_mode = "RGB" if objects else "RGBA"
            tune(scene, sun, ground, mood)
            for lamp in lamps:
                lamp.data.energy = {"night": 38, "evening": 26}.get(mood, 0) if "lantern" in objects else 0
            look(eye, aim, far, up, side)
            eye.data.lens, eye.data.shift_x, eye.data.shift_y = lens, *shift
            render.resolution_x, render.resolution_y = size
            render.filepath = f"{folder}/back-{name}.png"
            bpy.ops.render.render(write_still=True, scene=scene.name)
    finally:
        for thing in linked:
            home.objects.unlink(thing)
        for name, value in before.items():
            glowing(name).default_value = value
        kinds, world = {"MESH": bpy.data.meshes, "CAMERA": bpy.data.cameras, "LIGHT": bpy.data.lights}, scene.world
        for thing in list(home.objects):
            data, kind = thing.data, kinds[thing.type]
            bpy.data.objects.remove(thing)
            kind.remove(data)
        bpy.data.scenes.remove(scene)
        bpy.data.worlds.remove(world)
        bpy.data.materials.remove(ground)
