"""Materials and the class that gathers simple solids into one mesh with texture positions."""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

import atlas

CHAMFER = 0.022  # one width of cut edges for the whole model
GLOW = "FFC861"
SPECIAL = ("road", "lamp", "windows_tashkent", "windows_samarkand", "windows_bukhara")


def linear(code):
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in atlas.rgb(code)] + [1.0]


def picture():
    """The texture as an image inside the .blend file."""
    old = bpy.data.images.get("atlas")
    if old:
        bpy.data.images.remove(old)
    pixels = atlas.draw()[::-1].astype("float32") / 255
    made = bpy.data.images.new("atlas", atlas.SIZE, atlas.SIZE)
    full = np.ones((atlas.SIZE, atlas.SIZE, 4), "float32")
    full[..., :3] = pixels
    made.pixels.foreach_set(full.ravel())
    made.update()
    made.pack()
    return made


def materials():
    image = picture()
    for name in ("model", *SPECIAL):
        made = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        nodes, links = made.node_tree.nodes, made.node_tree.links
        nodes.clear()
        shader, out = nodes.new("ShaderNodeBsdfPrincipled"), nodes.new("ShaderNodeOutputMaterial")
        links.new(shader.outputs[0], out.inputs[0])
        shader.inputs["Roughness"].default_value = 0.8
        shader.inputs["Specular IOR Level"].default_value = 0.3
        made.use_backface_culling = True
        if name == "road":
            shader.inputs["Base Color"].default_value = linear("F1DDB0")
            shader.inputs["Emission Color"].default_value = linear("FFE2A0")
            shader.inputs["Emission Strength"].default_value = 0
            continue
        colors = nodes.new("ShaderNodeTexImage")
        colors.image = image
        if name == "model":
            shade, both = nodes.new("ShaderNodeVertexColor"), nodes.new("ShaderNodeMix")
            shade.layer_name = "shade"
            both.data_type, both.blend_type = "RGBA", "MULTIPLY"
            both.inputs[0].default_value = 1
            links.new(colors.outputs[0], both.inputs[6])
            links.new(shade.outputs[0], both.inputs[7])
            links.new(both.outputs[2], shader.inputs["Base Color"])
        else:
            shader.inputs["Base Color"].default_value = linear("25345C")
            links.new(colors.outputs[0], shader.inputs["Emission Color"])
            shader.inputs["Emission Strength"].default_value = 1


class Shape:
    """`at` gives the same mesh with another origin; `build` turns it into an object."""

    def __init__(self, matrix=None, store=None):
        self.matrix = matrix or Matrix.Identity(4)
        self.store = store or {"verts": [], "faces": [], "uvs": [], "mats": [], "names": []}

    def at(self, x=0, y=0, z=0, turn=0, size=1, tilt=0):
        move = (Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(turn), 4, "Z")
                @ Matrix.Rotation(math.radians(tilt), 4, "Y") @ Matrix.Scale(size, 4))
        return Shape(self.matrix @ move, self.store)

    def add(self, verts, faces, paint, uvs=None):
        """`paint` is a plain colour, one name for each face, or a special material with `uvs`."""
        store, start = self.store, len(self.store["verts"])
        low = min(v[2] for v in verts)
        tall = max(max(v[2] for v in verts) - low, 1e-6)
        for i, face in enumerate(faces):
            name = paint if isinstance(paint, str) else paint[i]
            mat = name if name in SPECIAL else "model"
            if mat not in store["names"]:
                store["names"].append(mat)
            store["mats"].append(store["names"].index(mat))
            store["faces"].append([start + k for k in face])
            if uvs:
                store["uvs"] += uvs[i]
            elif mat != "model":  # one lit point of the lattice
                store["uvs"] += [atlas.on_tile("lattice", 0.125, 0.836)] * len(face)
            else:
                store["uvs"] += [atlas.swatch(name, (verts[k][2] - low) / tall) for k in face]
        store["verts"] += [self.matrix @ Vector(v) for v in verts]

    def solid(self, verts, faces, paint):
        """A closed solid with cut edges."""
        work = bmesh.new()
        dots = [work.verts.new(v) for v in verts]
        for face in faces:
            work.faces.new([dots[i] for i in face])
        bmesh.ops.recalc_face_normals(work, faces=work.faces)
        sharp = [e for e in work.edges if e.calc_face_angle(0) > 0.6]
        bmesh.ops.bevel(work, geom=sharp, offset=CHAMFER / self.matrix.median_scale, segments=1, affect="EDGES", clamp_overlap=True)
        work.verts.index_update()
        self.add([tuple(v.co) for v in work.verts], [[v.index for v in f.verts] for f in work.faces], paint)
        work.free()

    def block(self, low, high, paint, cut=True):
        """A solid between two four-sided outlines, the first one below."""
        faces = [[3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]
        (self.solid if cut else self.add)([*low, *high], faces, paint)

    def box(self, wide, deep, high, paint, x=0, y=0, z=0):
        ends = [[(x + a * wide / 2, y + b * deep / 2, z + c * high) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for c in (0, 1)]
        self.block(*ends, paint, min(wide, deep, high) * self.matrix.median_scale > 4 * CHAMFER)

    def turned(self, profile, paint, sides=10, strip=None, repeats=8, ends=True, phase=0.0):
        """A solid of revolution from a list of (radius, height). With `strip` its side carries a pattern."""
        angles = [phase + 2 * math.pi * i / sides for i in range(sides)]
        verts = [(r * math.cos(a), r * math.sin(a), z) for r, z in profile for a in angles]
        faces, uvs = [], []
        low, tall = profile[0][1], (profile[-1][1] - profile[0][1]) or 1
        for k in range(len(profile) - 1):
            for i in range(sides):
                j = (i + 1) % sides
                faces.append([k * sides + i, k * sides + j, (k + 1) * sides + j, (k + 1) * sides + i])
                if strip:
                    a, b = (profile[k][1] - low) / tall, (profile[k + 1][1] - low) / tall
                    uvs.append([atlas.on_strip(strip, (i + s) / sides * repeats, t) for s, t in ((0, a), (1, a), (1, b), (0, b))])
        self.add(verts, faces, paint, uvs or None)
        for ring, (radius, _) in ((0, profile[0]), (len(profile) - 1, profile[-1])):
            if ends and radius > 0.012 and (ring or ends == "both"):
                outline = verts[ring * sides:(ring + 1) * sides]
                self.add(outline, [list(range(sides))[:: 1 if ring else -1]], paint)

    def dome(self, radius, high, paint, z=0, ribs=0, sides=16, strip=None, repeats=8):
        """An onion dome; with ribs, like the domes of Samarkand."""
        line = [(0.96, 0), (1.05, 0.14), (1.06, 0.3), (0.98, 0.5), (0.8, 0.68), (0.53, 0.84), (0.24, 0.95), (0.02, 1.0)]
        if not ribs:
            self.at(z=z).turned([(r * radius, h * high) for r, h in line], paint, sides, strip, repeats)
            return
        sides = ribs * 2
        verts = [(r * radius * k * math.cos(math.pi * i / ribs), r * radius * k * math.sin(math.pi * i / ribs), z + h * high)
                 for r, h in line for i in range(sides) for k in ((1.03, 0.92)[i % 2],)]
        faces = [[k * sides + i, k * sides + (i + 1) % sides, (k + 1) * sides + (i + 1) % sides, (k + 1) * sides + i]
                 for k in range(len(line) - 1) for i in range(sides)]
        uvs = [[atlas.swatch(paint, 0.2 + 0.6 * h if n % sides % 2 else 0.85 + 0.15 * h) for n in face
                for h in (line[n // sides][1],)] for face in faces]
        self.add(verts, faces, paint, uvs)

    def finial(self, z, size=1.0):
        self.at(z=z, size=size).turned([(0.02, -0.04), (0.02, 0.03), (0.05, 0.07), (0.05, 0.1), (0.015, 0.14), (0.004, 0.26)], "gold", 6)

    def arch(self, wide, high, paint, x=0, y=0, z=0, deep=0.05):
        """A pointed panel that stands on z and faces -Y."""
        line, n = atlas.arch_line(wide, high), len(atlas.arch_line(wide, high))
        verts = [(x + a, y + side * deep / 2, z + b) for side in (-1, 1) for a, b in line]
        faces = [list(range(n)), *[[i, i + n, i + 1 + n, i + 1] for i in range(n - 1)]]
        uvs = None
        if paint in SPECIAL:
            uvs = [[atlas.on_tile("lattice", (verts[k][0] - x) / wide + 0.5, (verts[k][2] - z) / high) for k in face] for face in faces]
        self.add(verts, faces, paint, uvs)

    def window(self, light, wide, high, paint, frame="turquoise", x=0, y=0, z=0):
        """A lit pane in a frame. The pane goes to the mesh of windows."""
        self.arch(wide * 1.42, high * 1.2, frame, x, y, z - high * 0.06, 0.04)
        light.arch(wide, high, paint, x, y, z, 0.07)

    def panel(self, corners, tile, across=1, up=1, paint="clay"):
        """A flat face with a picture, repeated by cutting it into parts. The corners go counterclockwise."""
        a, b, c, d = (Vector(p) for p in corners)
        spot = lambda s, t: (a.lerp(b, s)).lerp(d.lerp(c, s), t)
        for i in range(across):
            for k in range(up):
                part = [spot((i + s) / across, (k + t) / up) for s, t in ((0, 0), (1, 0), (1, 1), (0, 1))]
                self.add(part, [[0, 1, 2, 3]], paint, [[atlas.on_tile(tile, s, t) for s, t in ((0, 0), (1, 0), (1, 1), (0, 1))]])

    def frieze(self, wide, deep, low, high, strip, x=0, y=0, period=0.3):
        """A patterned band around a box."""
        ring = [(x - wide / 2, y - deep / 2), (x + wide / 2, y - deep / 2), (x + wide / 2, y + deep / 2), (x - wide / 2, y + deep / 2)]
        for i, long in enumerate((wide, deep, wide, deep)):
            a, b = ring[i], ring[(i + 1) % 4]
            n = max(round(long / period), 1)
            self.add([(*a, low), (*b, low), (*b, high), (*a, high)], [[0, 1, 2, 3]], "clay",
                     [[atlas.on_strip(strip, s * n, t) for s, t in ((0, 0), (1, 0), (1, 1), (0, 1))]])

    def loft(self, rings, paint):
        """A skin over outlines with the same number of points. `paint` may name a colour for each side."""
        n = len(rings[0])
        faces = [[k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i] for k in range(len(rings) - 1) for i in range(n)]
        plain = isinstance(paint, str)
        paints = [paint if plain else paint[i] for _ in range(len(rings) - 1) for i in range(n)]
        faces += [list(range(n))[::-1], [(len(rings) - 1) * n + i for i in range(n)]]
        ends = paint if plain else paint[0]
        self.add([p for ring in rings for p in ring], faces, [*paints, ends, ends])

    def tube(self, stations, paint, sides=8):
        """A body along a line in the XZ plane. Stations are (x, z, half width, half height)."""
        rings = []
        for i, (x, z, wide, tall) in enumerate(stations):
            a, b = stations[max(i - 1, 0)], stations[min(i + 1, len(stations) - 1)]
            ahead = Vector((b[0] - a[0], b[1] - a[1])).normalized()
            turns = [2 * math.pi * (k + 0.5) / sides for k in range(sides)]
            rings.append([(x - ahead.y * tall * math.sin(t), wide * math.cos(t), z + ahead.x * tall * math.sin(t)) for t in turns])
        self.loft(rings, paint)

    def limb(self, start, end, first, last, paint, sides=6):
        """A straight round bar between two points."""
        start, way = Vector(start), Vector(end) - Vector(start)
        there = Matrix.Translation(start) @ way.to_track_quat("Z", "Y").to_matrix().to_4x4()
        Shape(self.matrix @ there, self.store).turned([(first, 0), (last, way.length)], paint, sides, ends="both")

    def build(self, name, home, origin=(0, 0, 0)):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([v - Vector(origin) for v in self.store["verts"]], [], self.store["faces"])
        for mat in self.store["names"]:
            mesh.materials.append(bpy.data.materials[mat])
        mesh.polygons.foreach_set("material_index", self.store["mats"])
        layer = mesh.uv_layers.new(name="uv")
        layer.uv.foreach_set("vector", [v for uv in self.store["uvs"] for v in uv])
        made = bpy.data.objects.new(name, mesh)
        made.location = origin
        home.objects.link(made)
        return made
