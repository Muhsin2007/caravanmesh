"""Builds the CaravanMesh model in Blender 5.3. Run it inside Blender, then call `build()`.

The scene is a tabletop model on an eight-sided stand: X looks east, Y looks north, Z up.
The parts are in the folder `caravan`; the size limits and the export are in `caravan/export.py`.
"""
import importlib
import os
import sys

import bpy

SCENE = "CaravanMesh"
PARTS = ("atlas", "shape", "land", "registan", "cities", "travellers", "stage", "export")


def load(folder):
    """Reads the parts again on every run and leaves no cache next to them."""
    sys.dont_write_bytecode = True
    if folder not in sys.path:
        sys.path.insert(0, folder)
    for name in PARTS:
        sys.modules.pop(name, None)
    return {name: importlib.import_module(name) for name in PARTS}


def clear():
    """Gives our own scene, empty. Nothing outside it is touched."""
    old = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
    kinds = {"MESH": bpy.data.meshes, "CAMERA": bpy.data.cameras, "LIGHT": bpy.data.lights}
    for thing in list(old.collection.all_objects):
        kind, data = kinds.get(thing.type), thing.data
        bpy.data.objects.remove(thing)
        if data and not data.users:
            kind.remove(data)
    for part in list(old.collection.children_recursive):
        bpy.data.collections.remove(part)
    return old


def build(project, shaded=True):
    part = load(os.path.join(project, "scripts", "caravan"))
    scene = clear()
    part["shape"].materials()
    model, stage = bpy.data.collections.new("model"), bpy.data.collections.new("stage")
    scene.collection.children.link(model)
    scene.collection.children.link(stage)
    part["land"].base(model)
    part["land"].ways(model)
    part["registan"].samarkand(model)
    part["cities"].tashkent(model)
    part["cities"].bukhara(model)
    part["travellers"].travellers(model)
    part["stage"].cameras(stage)
    part["stage"].lights(stage)
    scene.world = bpy.data.worlds.get("cm_sky") or bpy.data.worlds.new("cm_sky")
    scene.view_settings.view_transform = "Standard"
    bpy.context.window.scene = scene
    bpy.context.view_layer.update()
    if shaded:
        part["stage"].shade(model.objects)
    part["stage"].mood(scene, "day")
    return scene, part
