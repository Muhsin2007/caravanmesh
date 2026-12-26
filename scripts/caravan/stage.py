"""Shading of the corners, light, cameras and pictures."""
import math

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from land import CITIES
from shape import linear

MOVING = ("driver", "camel_", "car_", "plane")
# name: (looks at, distance, height angle, side angle, shift, picture size)
VIEWS = {
    "hero": ((0, 0, 0.6), 47, 25, 4, (-0.15, 0.0), (1920, 900)),
    "phone": ((0, 0, 0.8), 33, 30, 4, (0, 0), (780, 620)),
    "trip": ((0, -0.2, 0.6), 34, 42, 4, (0, 0), (980, 1000)),
    "tashkent": ((5.5, 2.9, 1.5), 16, 22, 12, (0, 0), (980, 800)),
    "samarkand": ((-1.0, 0.5, 1.0), 16, 24, 4, (0, 0), (980, 800)),
    "bukhara": ((-5.9, -3.1, 1.4), 15, 22, -6, (0, 0), (980, 800)),
}


def shade(objects, rays=28, reach=1.6, floor=0.5):
    """Darkens the corners: each vertex looks around and counts what is near. Kept as vertex colours."""
    solid = [o for o in objects if o.type == "MESH"]
    still = [o for o in solid if not o.name.startswith(MOVING)]

    def tree(things):
        verts, faces = [], []
        for thing in things:
            start = len(verts)
            verts += [thing.matrix_world @ v.co for v in thing.data.vertices]
            faces += [[start + i for i in p.vertices] for p in thing.data.polygons]
        return BVHTree.FromPolygons(verts, faces)

    golden = math.pi * (3 - math.sqrt(5))
    around = []
    for i in range(rays):  # denser near the normal
        up = math.sqrt((i + 0.5) / rays)
        side = math.sqrt(1 - up * up)
        around.append(Vector((side * math.cos(i * golden), side * math.sin(i * golden), up)))
    world, done = tree(still), set()
    for thing in solid:
        mesh = thing.data
        if mesh.name in done:
            continue
        done.add(mesh.name)
        if "model" not in mesh.materials:  # the road and the windows have no shading
            continue
        near = tree([thing]) if thing not in still else world
        turn = thing.matrix_world.to_3x3()
        values = np.ones((len(mesh.vertices), 4), "float32")
        for v in mesh.vertices:
            normal = (turn @ v.normal).normalized()
            spin = normal.to_track_quat("Z", "Y").to_matrix()
            start, dark = thing.matrix_world @ v.co + normal * 0.012, 0
            for ray in around:
                far = near.ray_cast(start, spin @ ray, reach)[3]
                if far is not None:
                    dark += (1 - far / reach) ** 1.5
            values[v.index, :3] = max(1 - dark / rays, floor)
        layer = mesh.color_attributes.get("shade") or mesh.color_attributes.new("shade", "BYTE_COLOR", "POINT")
        layer.data.foreach_set("color", values.ravel())
        mesh.color_attributes.active_color = layer


def cameras(home):
    for name, (aim, far, up, side, shift, _) in VIEWS.items():
        data = bpy.data.cameras.new(f"camera_{name}")
        data.shift_x, data.shift_y = shift
        eye = bpy.data.objects.new(f"camera_{name}", data)
        look(eye, aim, far, up, side)
        home.objects.link(eye)


def look(eye, aim, far, up, side):
    a, b = math.radians(up), math.radians(side)
    step = Vector((math.sin(b) * math.cos(a), -math.cos(b) * math.cos(a), math.sin(a)))
    eye.location = Vector(aim) + step * far
    eye.rotation_euler = step.to_track_quat("Z", "Y").to_euler()


def lights(home):
    for name, up, side, soft in (("sun", 48, -38, 5), ("fill", 60, 130, 40)):
        light = bpy.data.objects.new(name, bpy.data.lights.new(name, "SUN"))
        light.rotation_euler = (math.radians(up), 0, math.radians(side))
        light.data.angle = math.radians(soft)
        home.objects.link(light)


def mood(scene, name):
    """"day" is a ready plan. "dusk" is the empty page: the windows are dark, only the lanterns glow."""
    day = name == "day"
    for light, on, off in (("sun", (2.7, (1.0, 0.92, 0.79)), (1.5, (0.62, 0.7, 1.0))), ("fill", (0.35, (0.75, 0.88, 1.0)), (0.55, (1.0, 0.66, 0.42)))):
        lamp = scene.objects[light].data
        lamp.energy, lamp.color = on if day else off
    sky = scene.world.node_tree.nodes["Background"].inputs
    sky["Color"].default_value = linear("DDEBEE" if day else "3A5A98")
    sky["Strength"].default_value = 0.75 if day else 0.6
    glow = {"lamp": 1.0 if day else 1.5, **{f"windows_{city}": 0.9 if day else 0.0 for city in CITIES}}
    for material, strength in glow.items():
        shader = next(n for n in bpy.data.materials[material].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        shader.inputs["Emission Strength"].default_value = strength


def shoot(scene, view, target, share=1.0, size=None):
    render = scene.render
    render.resolution_x, render.resolution_y = size or VIEWS[view][5]
    render.resolution_percentage = round(100 * share)
    render.film_transparent = True
    render.image_settings.file_format, render.image_settings.color_mode = "PNG", "RGBA"
    render.filepath = target
    scene.camera = scene.objects[f"camera_{view}"]
    bpy.ops.render.render(write_still=True, scene=scene.name)


# site: (objects in the picture, lens in mm, distance, height angle, side angle, picture size)
PORTRAITS = {
    "airlink": (("plane",), 112, 8.2, 20, 40, (1200, 760)),
    "staylocal": (("lantern_portrait",), 98, 6.4, 4, 24, (1200, 900)),
    "movearound": (("car_1", "car_2", "car_3"), 104, 13.5, 17, -28, (1200, 760)),
    "experiences": (("guide",), 98, 4.4, 9, 6, (900, 1000)),
}


def portraits(scene, folder):
    """The objects of the four providers, each alone on a clear background."""
    from shape import Shape
    from travellers import string
    model, eye = scene.collection.children["model"], scene.objects["camera_phone"]
    before = eye.matrix_world.copy()
    one = Shape()
    string(one)
    extra = one.build("lantern_portrait", model)
    bpy.context.view_layer.update()
    shade([extra])
    for site, (names, lens, far, up, side, size) in PORTRAITS.items():
        for thing in model.objects:
            thing.hide_render = thing.name not in names
        spots = [scene.objects[n].matrix_world @ Vector(c) for n in names for c in scene.objects[n].bound_box]
        middle = sum(spots, Vector()) / len(spots)
        look(eye, middle, far, up, side)
        eye.data.lens = lens
        shoot(scene, "phone", f"{folder}/provider-{site}.png", 1, size)
    for thing in model.objects:
        thing.hide_render = False
    mesh = extra.data
    bpy.data.objects.remove(extra)
    bpy.data.meshes.remove(mesh)
    eye.matrix_world, eye.data.lens = before, 50
