"""Writes the model for the site as one plain .glb file, without packed geometry."""
import os

import bpy


def write(scene, target):
    """The windows go out lit; the site turns them off through `emissiveIntensity`."""
    glow = {"lamp": 1, "windows_tashkent": 1, "windows_samarkand": 1, "windows_bukhara": 1}
    for name, strength in glow.items():
        shader = next(n for n in bpy.data.materials[name].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        shader.inputs["Emission Strength"].default_value = strength
    chosen = set(scene.collection.children["model"].objects)
    for thing in bpy.context.view_layer.objects:
        thing.select_set(thing in chosen)
    os.makedirs(os.path.dirname(target), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=target, export_format="GLB", use_selection=True, use_active_scene=True, export_yup=True,
        export_normals=False, export_tangents=False, export_texcoords=True, export_materials="EXPORT",
        export_vertex_color="MATERIAL", export_image_format="AUTO", export_extras=True, export_animations=False,
        export_cameras=False, export_lights=False, export_skins=False, export_morph=False,
        export_draco_mesh_compression_enable=False)
    for thing in chosen:
        thing.select_set(False)
    return os.path.getsize(target)
