"""
Bangladeshi battery auto-rickshaw (easybike) — professional Blender build script.

Run headless:
    blender --background --python build_auto_rickshaw_blender.py

Outputs (next to this file):
    auto_rickshaw.blend          editable project (named hierarchy + pivots)
    auto_rickshaw.glb            LOD0 game export  (~16k tris)
    auto_rickshaw_lod1.glb       LOD1 decimated    (~8k tris)

Conventions
-----------
- Units: metres. Origin at ground centre of the vehicle.
- Blender forward = +Y  ->  glTF export (Y-up) maps it to -Z (game forward).
- Empty hierarchy mirrors the in-game rig names exactly:
  AutoRickshaw_Root > BodyPivot > Front_Wheel_Pivot > Front_Wheel (spin),
  Rear_Left_Wheel / Rear_Right_Wheel (spin), Steering_Handlebar, Dashboard...
- Materials are named for the game's customization system:
  BodyPaint, RoofPaint, FringeTrim, Chrome, LEDStrip, BrakeLight,
  IndicatorLeft/Right, HeadlightLens, ReverseLight, RearArt, TireRubber...
  If rear_art.png exists beside this script it is used for the RearArt panel;
  otherwise the panel uses the base colour (the game regenerates its own
  Bengali rickshaw-art canvas texture at runtime and assigns it by name).

Requires Blender 4.x (API used: bpy.ops.mesh primitives, Principled BSDF
sockets by name with fallbacks, glTF exporter). No add-ons needed.
"""

import bpy
import math
import os
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))


# --------------------------------------------------------------------------- #
# Scene setup
# --------------------------------------------------------------------------- #
def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for collection in (bpy.data.meshes, bpy.data.materials, bpy.data.curves):
        for item in list(collection):
            collection.remove(item)


clear_scene()
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.length_unit = "METERS"


# --------------------------------------------------------------------------- #
# Materials (PBR Principled, named for game customization)
# --------------------------------------------------------------------------- #
def make_mat(name, color, roughness=0.6, metallic=0.0, emission=None, emission_strength=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]

    def set_input(socket_names, value):
        for socket_name in socket_names:
            if socket_name in bsdf.inputs:
                bsdf.inputs[socket_name].default_value = value
                return

    r, g, b = color
    set_input(["Base Color"], (r, g, b, 1.0))
    set_input(["Roughness"], roughness)
    set_input(["Metallic"], metallic)
    set_input(["Alpha"], alpha)
    if emission is not None:
        set_input(["Emission Color", "Emission"], (*emission, 1.0))
        set_input(["Emission Strength"], emission_strength)
    if alpha < 1.0:
        mat.blend_method = "BLEND"
    return mat


MAT = {
    "BodyPaint": make_mat("BodyPaint", (0.85, 0.55, 0.02), 0.38, 0.18),
    "RoofPaint": make_mat("RoofPaint", (0.02, 0.35, 0.14), 0.6, 0.1),
    "FringeTrim": make_mat("FringeTrim", (1.0, 0.2, 0.62), 0.65),
    "Chrome": make_mat("Chrome", (0.85, 0.88, 0.9), 0.18, 0.95),
    "DarkMetal": make_mat("DarkMetal", (0.09, 0.1, 0.11), 0.5, 0.55),
    "Steel": make_mat("Steel", (0.55, 0.58, 0.6), 0.42, 0.8),
    "Glass": make_mat("Glass", (0.55, 0.8, 0.95), 0.08, 0.1, alpha=0.4),
    "TireRubber": make_mat("TireRubber", (0.05, 0.05, 0.055), 0.95),
    "RimMetal": make_mat("RimMetal", (0.75, 0.78, 0.8), 0.3, 0.85),
    "SeatFabric": make_mat("SeatFabric", (0.03, 0.42, 0.38), 0.88),
    "SeatVinyl": make_mat("SeatVinyl", (0.02, 0.22, 0.2), 0.8),
    "FloorDark": make_mat("FloorDark", (0.08, 0.08, 0.085), 0.96),
    "Dashboard": make_mat("Dashboard", (0.11, 0.12, 0.13), 0.6, 0.2),
    "BatteryBox": make_mat("BatteryBox", (0.06, 0.16, 0.3), 0.5, 0.3),
    "Copper": make_mat("Copper", (0.65, 0.38, 0.18), 0.35, 0.9),
    "CableRed": make_mat("CableRed", (0.7, 0.08, 0.08), 0.55),
    "CableBlack": make_mat("CableBlack", (0.05, 0.05, 0.06), 0.55),
    "LEDStrip": make_mat("LEDStrip", (1.0, 0.25, 0.65), 0.4, 0.0, emission=(1.0, 0.25, 0.65), emission_strength=2.0),
    "BrakeLight": make_mat("BrakeLight", (0.5, 0.03, 0.03), 0.35, 0.0, emission=(0.6, 0.03, 0.03), emission_strength=0.4),
    "IndicatorLeft": make_mat("IndicatorLeft", (0.55, 0.32, 0.0), 0.35, 0.0, emission=(0.7, 0.4, 0.0), emission_strength=0.4),
    "IndicatorRight": make_mat("IndicatorRight", (0.55, 0.32, 0.0), 0.35, 0.0, emission=(0.7, 0.4, 0.0), emission_strength=0.4),
    "HeadlightLens": make_mat("HeadlightLens", (1.0, 0.95, 0.7), 0.25, 0.0, emission=(1.0, 0.93, 0.65), emission_strength=2.5),
    "ReverseLight": make_mat("ReverseLight", (0.35, 0.35, 0.32), 0.35),
    "RearArt": make_mat("RearArt", (0.02, 0.35, 0.2), 0.5),
    "MirrorGlass": make_mat("MirrorGlass", (0.8, 0.88, 0.92), 0.08, 0.95),
    "DriverSkin": make_mat("DriverSkin", (0.55, 0.35, 0.2), 0.8),
    "DriverShirt": make_mat("DriverShirt", (0.08, 0.25, 0.8), 0.85),
    "DriverLungi": make_mat("DriverLungi", (0.5, 0.2, 0.06), 0.9),
    "DriverHair": make_mat("DriverHair", (0.05, 0.04, 0.04), 0.92),
}

# Rear art texture if a PNG sits beside this script (optional).
rear_png = os.path.join(HERE, "rear_art.png")
if os.path.exists(rear_png):
    img = bpy.data.images.load(rear_png)
    nodes = MAT["RearArt"].node_tree.nodes
    bsdf = nodes["Principled BSDF"]
    tex_node = nodes.new("ShaderNodeTexImage")
    tex_node.image = img
    MAT["RearArt"].node_tree.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])


# --------------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------------- #
def link(obj, parent=None):
    if parent is not None:
        obj.parent = parent
    return obj


def bevel(obj, width=0.02, segments=2):
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    return obj


def box(name, dims, loc, mat, parent=None, rot=(0, 0, 0), bev=0.0):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if mat:
        obj.data.materials.append(mat)
    if bev > 0:
        bevel(obj, bev)
    return link(obj, parent)


def cyl(name, radius, depth, loc, mat, parent=None, rot=(0, 0, 0), verts=20):
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, vertices=verts, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if mat:
        obj.data.materials.append(mat)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return link(obj, parent)


def sphere(name, radius, loc, mat, parent=None):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=radius, location=loc, segments=16, ring_count=12)
    obj = bpy.context.active_object
    obj.name = name
    if mat:
        obj.data.materials.append(mat)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return link(obj, parent)


def tube_between(name, p1, p2, radius, mat, parent=None, verts=10):
    p1, p2 = Vector(p1), Vector(p2)
    mid = (p1 + p2) / 2
    length = (p2 - p1).length
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=length, vertices=verts, location=mid)
    obj = bpy.context.active_object
    obj.name = name
    direction = (p2 - p1).normalized()
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(direction)
    if mat:
        obj.data.materials.append(mat)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return link(obj, parent)


def empty(name, loc, parent=None):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "PLAIN_AXES"
    obj.empty_display_size = 0.15
    obj.location = loc
    bpy.context.collection.objects.link(obj)
    return link(obj, parent)


def prism_from_profile(name, outline_yf, width, mat, parent):
    """Extrude a (forward-Y, height-Z) outline across X. outline = [(y, z), ...]."""
    n = len(outline_yf)
    verts = []
    for (y, z) in outline_yf:
        verts.append((-width / 2, y, z))
    for (y, z) in outline_yf:
        verts.append((width / 2, y, z))
    faces = []
    faces.append(tuple(reversed(range(n))))          # left cap
    faces.append(tuple(range(n, 2 * n)))              # right cap
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    mesh = bpy.data.meshes.new(name + "Mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if mat:
        mesh.materials.append(mat)
    return link(obj, parent)


def curved_panel(name, radius, height, arc, segments, mat, parent):
    """Curved vertical panel (windshield): arc around Z through forward -Y face."""
    verts, faces = [], []
    steps = segments
    for row, zz in enumerate((-height / 2, height / 2)):
        for i in range(steps + 1):
            a = math.pi + (-arc / 2) + arc * (i / steps)
            verts.append((radius * math.sin(a), radius * math.cos(a), zz))
    cols = steps + 1
    for i in range(steps):
        faces.append((i, i + 1, cols + i + 1, cols + i))
    mesh = bpy.data.meshes.new(name + "Mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if mat:
        mesh.materials.append(mat)
    for poly in mesh.polygons:
        poly.use_smooth = True
    return link(obj, parent)


# --------------------------------------------------------------------------- #
# Hierarchy
# --------------------------------------------------------------------------- #
root = empty("AutoRickshaw_Root", (0, 0, 0))
body = empty("BodyPivot", (0, 0, 0), root)

# All Blender coords below use +Y = vehicle forward, Z = up.
# (Game space forward -Z is produced by the glTF Y-up export.)

# --- Chassis ---
chassis = empty("Chassis", (0, 0, 0), body)
for sx in (-0.5, 0.5):
    box("FrameRail", (0.09, 2.7, 0.13), (sx, -0.02, 0.36), MAT["DarkMetal"], chassis)
for cy in (-1.05, 0.0, 1.05):  # cy here is Blender Y (forward)
    box("CrossMember", (1.08, 0.12, 0.09), (0, cy, 0.36), MAT["DarkMetal"], chassis)
box("Floorboard", (1.44, 2.66, 0.06), (0, -0.04, 0.31), MAT["FloorDark"], chassis)
box("CenterTunnel", (0.3, 1.3, 0.13), (0, 0.15, 0.4), MAT["DarkMetal"], chassis)

# --- Rear body with wheel arch (profile: forward Y, height Z) ---
rear_outline = [(0.62, 0.42), (0.62, 0.98), (-1.38, 1.0), (-1.38, 0.42)]
# wheel arch over rear axle (Blender Y=-0.92 for game z=+0.92 -> forward +Y is nose,
# rear axle sits at Y=-0.92): arc points from (-1.36,0.42) over (-0.92,0.86) to (-0.48,0.42)
for i in range(1, 8):
    a = math.pi - (math.pi * i / 8)
    rear_outline.append((-0.92 + 0.44 * math.cos(a), 0.42 + 0.44 * math.sin(a)))
rear_outline.append((0.62, 0.42))
rear = prism_from_profile("Rear_Body", rear_outline, 1.34, MAT["BodyPaint"], body)
bev = bevel(rear, 0.04)

# --- Front cowl profile ---
front_outline = [
    (0.68, 0.55), (0.68, 0.92), (0.8, 1.12), (1.1, 1.17), (1.42, 1.02),
    (1.6, 0.74), (1.62, 0.5), (1.62, 0.38), (0.78, 0.38),
]
front = prism_from_profile("Front_Body", front_outline, 1.12, MAT["BodyPaint"], body)
bevel(front, 0.05)

# Bumpers, plates, entry steps, side rails.
box("Front_Bumper", (1.34, 0.13, 0.15), (0, 1.68, 0.44), MAT["Chrome"], body, bev=0.04)
box("Rear_Bumper", (1.56, 0.13, 0.11), (0, -1.46, 0.42), MAT["Chrome"], body, bev=0.04)
for sx in (-1, 1):
    box("Entry_Step", (0.36, 0.66, 0.05), (sx * 0.84, -0.42, 0.3), MAT["FloorDark"], body)
    box("Side_Trim", (0.05, 1.9, 0.07), (sx * 0.72, -0.35, 0.95), MAT["Chrome"], body)
    tube_between("Side_Rail", (sx * 0.72, 0.05, 1.02), (sx * 0.72, -1.28, 1.02), 0.026, MAT["Chrome"], body)

# Rear art panel + lights.
art = box("Rear_Art_Panel", (1.42, 0.04, 0.64), (0, -1.4, 0.87), MAT["RearArt"], body)
box("Rear_Canopy_Drop", (1.54, 0.08, 0.4), (0, -1.3, 1.92), MAT["RoofPaint"], body, bev=0.03)
for sx in (-1, 1):
    box("Brake_Light", (0.26, 0.06, 0.13), (sx * 0.52, -1.42, 0.64), MAT["BrakeLight"], body)
    box("Indicator_Rear", (0.13, 0.06, 0.13), (sx * 0.7, -1.42, 0.64), MAT["IndicatorLeft" if sx < 0 else "IndicatorRight"], body)
box("Reverse_Light", (0.2, 0.05, 0.1), (0, -1.42, 0.64), MAT["ReverseLight"], body)

# Headlight + front indicators.
cyl("Headlight_Housing", 0.115, 0.13, (0, 1.6, 0.94), MAT["Chrome"], body, rot=(math.radians(90), 0, 0))
cyl("Headlight_Lens", 0.098, 0.03, (0, 1.67, 0.94), MAT["HeadlightLens"], body, rot=(math.radians(90), 0, 0))
for sx in (-1, 1):
    cyl("Indicator_Front", 0.045, 0.07, (sx * 0.52, 1.56, 0.94), MAT["IndicatorLeft" if sx < 0 else "IndicatorRight"], body, rot=(math.radians(90), 0, 0))

# --- Windshield ---
ws_group = empty("Windshield", (0, -0.65, 1.52), body)
glass = curved_panel("Windshield_Glass", 1.5, 0.74, 0.88, 18, MAT["Glass"], ws_group)
glass.location = (0, 0, 0)
ws_group.rotation_euler = (math.radians(-9), 0, 0)

# --- Cabin pillars ---
for sx in (-1, 1):
    tube_between("Pillar_Front", (sx * 0.68, 0.62, 0.98), (sx * 0.7, 0.8, 1.96), 0.032, MAT["Chrome"], body)
    tube_between("Pillar_Mid", (sx * 0.72, -0.35, 1.0), (sx * 0.72, -0.35, 1.95), 0.03, MAT["DarkMetal"], body)
    tube_between("Pillar_Rear", (sx * 0.72, -1.28, 1.0), (sx * 0.72, -1.28, 1.95), 0.032, MAT["Chrome"], body)

# --- Roof variants (toggle visibility in-engine) ---
roof_group = empty("RoofGroup", (0, 0, 0), body)


def arc_roof(name, rise, parent):
    outline = []
    for i in range(9):
        x = -0.84 + (1.68 * i / 8)
        outline.append((x, rise * (1 - (x / 0.84) ** 2)))
    outline += [(0.84, -0.07), (0, rise - 0.07), (-0.84, -0.07)]
    # extrude across Z (length) using profile in X/Z is handled by prism helper variant:
    n = len(outline)
    verts = [(x, -1.1, z + 1.92) for (x, z) in outline] + [(x, 1.1, z + 1.92) for (x, z) in outline]
    faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    mesh = bpy.data.meshes.new(name + "Mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    mesh.materials.append(MAT["RoofPaint"])
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.location = (0, -0.25, 0)
    return obj


arc_roof("Roof_Classic", 0.09, roof_group)
arc_roof("Roof_Curved", 0.17, roof_group)
vip = empty("Roof_VIP", (0, 0, 0), roof_group)
box("Roof_VIP_Slab", (1.66, 2.24, 0.14), (0, -0.25, 2.0), MAT["RoofPaint"], vip, bev=0.04)
for i in range(5):
    cyl("Rack_Bar", 0.022, 1.4, (-0.56 + i * 0.28, -0.45, 2.16), MAT["Chrome"], vip, rot=(0, 0, math.radians(90)))
canopy = empty("Roof_Canopy", (0, 0, 0), roof_group)
box("Roof_Canopy_Base", (1.68, 2.26, 0.12), (0, -0.25, 1.98), MAT["RoofPaint"], canopy, bev=0.04)
box("Roof_Canopy_Ridge", (1.4, 2.0, 0.13), (0, -0.25, 2.1), MAT["FringeTrim"], canopy, bev=0.04)
for name in ("Roof_Curved",):
    if name in roof_group.children:
        roof_group.children[name].hide_viewport = True
vip.hide_viewport = True
canopy.hide_viewport = True

trim = empty("Roof_Trim", (0, 0, 0), roof_group)
box("Fringe_Rear", (1.68, 0.07, 0.09), (0, -1.37, 1.9), MAT["FringeTrim"], trim)
for sx in (-1, 1):
    box("Fringe_Side", (0.07, 2.2, 0.09), (sx * 0.83, -0.25, 1.9), MAT["FringeTrim"], trim)
for i in range(18):
    bpy.ops.mesh.primitive_cone_add(radius1=0.045, radius2=0.0, depth=0.18, vertices=6,
                                    location=(-0.78 + i * 0.092, -1.38, 1.78), rotation=(math.radians(180), 0, 0))
    tassel = bpy.context.active_object
    tassel.name = "Tassel"
    tassel.data.materials.append(MAT["FringeTrim"])
    tassel.parent = trim
box("LED_Bar_Rear", (1.5, 0.07, 0.06), (0, -1.37, 1.48), MAT["LEDStrip"], trim)
box("LED_Bar_Top", (1.52, 0.07, 0.055), (0, -1.36, 2.04), MAT["LEDStrip"], trim)


# --------------------------------------------------------------------------- #
# Wheels (torus tyre + instanced-look tread blocks + rim/spokes)
# --------------------------------------------------------------------------- #
def make_wheel(name, radius, width, parent_pivot):
    spin = empty(name, (0, 0, 0), parent_pivot)
    tube = width * 0.46
    bpy.ops.mesh.primitive_torus_add(major_radius=radius - tube, minor_radius=tube,
                                     major_segments=26, minor_segments=12, location=(0, 0, 0))
    tire = bpy.context.active_object
    tire.name = name + "_Tire"
    tire.rotation_euler = (0, math.radians(90), 0)
    tire.data.materials.append(MAT["TireRubber"])
    tire.parent = spin
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    # Tread blocks merged into the spin group (kept as child meshes).
    tread_objs = []
    for i in range(22):
        a = (i / 22) * math.tau
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, math.sin(a) * radius, math.cos(a) * radius),
                                        rotation=(a + math.radians(90), math.radians(18 if i % 2 else -18), 0))
        t = bpy.context.active_object
        t.name = "Tread"
        t.dimensions = (width * 0.94, 0.11, 0.05)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        t.data.materials.append(MAT["TireRubber"])
        t.parent = spin
        tread_objs.append(t)
    # Rim, hub, spokes (one accent spoke so rotation reads clearly).
    cyl(name + "_Rim", radius * 0.6, width * 0.66, (0, 0, 0), MAT["RimMetal"], spin, rot=(0, 0, math.radians(90)))
    cyl(name + "_Hub", radius * 0.2, width * 1.15, (0, 0, 0), MAT["Steel"], spin, rot=(0, 0, math.radians(90)))
    for i in range(3):
        sp = box("Spoke", (width * 0.5, radius * 1.05, 0.055), (0, 0, 0),
                 MAT["FringeTrim"] if i == 0 else MAT["RimMetal"], spin)
        sp.rotation_euler = (i * math.pi / 3, 0, 0)
    sphere(name + "_Hubcap", radius * 0.16, (width * 0.55, 0, 0), MAT["Chrome"], spin)
    return spin


front_pivot = empty("Front_Wheel_Pivot", (0, 1.24, 0.34), body)
front_wheel = make_wheel("Front_Wheel", 0.32, 0.15, front_pivot)
# Fork blades (in pivot space: axle at origin, head up/back).
for sx in (-1, 1):
    tube_between("Fork_Lower", (sx * 0.11, 0, 0), (sx * 0.1, -0.1, 0.34), 0.028, MAT["Chrome"], front_pivot)
    tube_between("Fork_Upper", (sx * 0.1, -0.1, 0.3), (sx * 0.08, -0.24, 0.68), 0.036, MAT["DarkMetal"], front_pivot)
# Front mudguard: partial torus over the wheel.
bpy.ops.mesh.primitive_torus_add(major_radius=0.4, minor_radius=0.08, major_segments=18, minor_segments=8,
                                 location=(0, 0, 0), rotation=(0, math.radians(90), 0))
guard = bpy.context.active_object
guard.name = "Front_Mudguard"
guard.scale = (1.5, 1, 1)
guard.rotation_euler = (math.radians(-28), math.radians(90), 0)
guard.data.materials.append(MAT["BodyPaint"])
guard.parent = front_pivot

rear_left = empty("Rear_Left_Wheel", (-0.78, -0.92, 0.34), body)
make_wheel("Rear_Left", 0.34, 0.2, rear_left)
rear_right = empty("Rear_Right_Wheel", (0.78, -0.92, 0.34), body)
make_wheel("Rear_Right", 0.34, 0.2, rear_right)
# Axle + motor + fins.
cyl("Rear_Axle", 0.045, 1.56, (0, -0.92, 0.34), MAT["Steel"], body, rot=(0, 0, math.radians(90)))
cyl("Motor_Housing", 0.17, 0.48, (0, -0.92, 0.34), MAT["DarkMetal"], body, rot=(0, 0, math.radians(90)))
for fx in (-0.14, 0, 0.14):
    bpy.ops.mesh.primitive_torus_add(major_radius=0.185, minor_radius=0.02, major_segments=16, minor_segments=6,
                                     location=(fx, -0.92, 0.34), rotation=(0, math.radians(90), 0))
    fin = bpy.context.active_object
    fin.name = "Motor_Fin"
    fin.data.materials.append(MAT["Steel"])
    fin.parent = body

# --------------------------------------------------------------------------- #
# Steering, dashboard, driver, seats, battery
# --------------------------------------------------------------------------- #
tube_between("Steering_Column", (0, 1.0, 0.96), (0, 0.72, 1.14), 0.035, MAT["DarkMetal"], body)
handlebar = empty("Steering_Handlebar", (0, 0.72, 1.14), body)
cyl("Handlebar_Bar", 0.026, 0.68, (0, 0, 0), MAT["Chrome"], handlebar, rot=(0, 0, math.radians(90)))
for sx in (-1, 1):
    cyl("Grip", 0.032, 0.17, (sx * 0.37, -0.07, -0.01), MAT["DarkMetal"], handlebar, rot=(math.radians(90), 0, 0))
    tube_between("Mirror_Stalk", (sx * 0.3, 0, 0.02), (sx * 0.44, 0.04, 0.24), 0.014, MAT["Chrome"], handlebar)
    box("Mirror", (0.19, 0.03, 0.12), (sx * 0.46, 0.05, 0.27), MAT["MirrorGlass"], handlebar)
    box("Switch_Pod", (0.07, 0.06, 0.05), (sx * 0.2, -0.03, -0.02), MAT["DarkMetal"], handlebar)

dash = empty("Dashboard", (0, 0.66, 1.1), body)
dash.rotation_euler = (math.radians(18), 0, 0)
box("Dash_Panel", (1.16, 0.26, 0.3), (0, 0, 0), MAT["Dashboard"], dash, bev=0.05)
cyl("Speedo_Pod", 0.105, 0.07, (-0.3, -0.14, 0.03), MAT["Chrome"], dash, rot=(math.radians(90), 0, 0))
needle = empty("Speedo_Needle", (-0.3, -0.185, 0.03), dash)
box("Needle", (0.014, 0.005, 0.075), (0, 0, 0.035), MAT["CableRed"], needle)
cyl("Battery_Gauge_Pod", 0.085, 0.07, (0.28, -0.14, 0.03), MAT["Chrome"], dash, rot=(math.radians(90), 0, 0))
for i in range(5):
    led_mat = make_mat(f"BatteryLED_{i}", (0.1, 0.9, 0.3), 0.4, 0.0, emission=(0.2, 1.0, 0.4), emission_strength=1.5)
    sphere(f"BatteryLED_{i}", 0.017, (0.16 + i * 0.05, -0.135, -0.09), led_mat, dash)

box("Driver_Seat", (0.56, 0.48, 0.15), (0, 0.18, 0.72), MAT["SeatFabric"], body, bev=0.05)
box("Driver_Backrest", (0.54, 0.12, 0.42), (0, -0.06, 0.98), MAT["SeatVinyl"], body, rot=(math.radians(-8), 0, 0), bev=0.05)
box("Passenger_Bench", (1.36, 0.58, 0.16), (0, -0.95, 0.72), MAT["SeatFabric"], body, bev=0.06)
box("Passenger_Backrest", (1.36, 0.15, 0.5), (0, -1.24, 1.0), MAT["SeatVinyl"], body, rot=(math.radians(7), 0, 0), bev=0.06)

battery = empty("Battery_Compartment", (0, 0.18, 0.5), body)
box("Battery_Box", (0.62, 0.48, 0.34), (0, 0, 0), MAT["BatteryBox"], battery, bev=0.03)
box("Battery_Lid", (0.66, 0.52, 0.05), (0, 0, 0.19), MAT["DarkMetal"], battery)
cyl("Terminal_Pos", 0.028, 0.06, (-0.18, 0.12, 0.24), MAT["Copper"], battery)
cyl("Terminal_Neg", 0.028, 0.06, (0.18, 0.12, 0.24), MAT["DarkMetal"], battery)
bpy.ops.mesh.primitive_torus_add(major_radius=0.22, minor_radius=0.022, major_segments=14, minor_segments=6,
                                 location=(-0.18, 0.1, 0.3), rotation=(0.5, 0.3, 1.2))
cable = bpy.context.active_object
cable.name = "Battery_Cable"
cable.data.materials.append(MAT["CableRed"])
cable.parent = battery

driver = empty("Driver_Torso", (0, 0.2, 0.98), body)
box("Driver_Torso_Mesh", (0.44, 0.28, 0.52), (0, 0, 0.26), MAT["DriverShirt"], driver, bev=0.07)
box("Driver_Gamcha", (0.47, 0.32, 0.1), (0, 0, 0.5), MAT["CableRed"], driver)
sphere("Driver_Head", 0.16, (0, 0, 0.69), MAT["DriverSkin"], driver)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.165, segments=12, ring_count=8, location=(0, -0.01, 0.71))
hair = bpy.context.active_object
hair.name = "Driver_Hair"
hair.data.materials.append(MAT["DriverHair"])
hair.parent = driver
for sx in (-1, 1):
    tube_between("Driver_Arm_Upper", (sx * 0.24, 0, 0.42), (sx * 0.3, -0.2, 0.2), 0.062, MAT["DriverShirt"], driver)
    tube_between("Driver_Arm_Fore", (sx * 0.3, -0.2, 0.2), (sx * 0.34, -0.46, 0.16), 0.05, MAT["DriverSkin"], driver)
    box("Driver_Thigh", (0.15, 0.44, 0.15), (sx * 0.12, -0.36, 0.76), MAT["DriverLungi"], body, rot=(math.radians(-10), 0, 0))
    box("Driver_Shin", (0.13, 0.13, 0.42), (sx * 0.13, -0.56, 0.5), MAT["DriverSkin"], body)

# Nitro flames (named; game toggles visibility).
for sx, label in ((-1, "NitroFlame_L"), (1, "NitroFlame_R")):
    bpy.ops.mesh.primitive_cone_add(radius1=0.16, radius2=0.0, depth=1.05, vertices=8,
                                    location=(sx * 0.42, -1.95, 0.34), rotation=(math.radians(-90), 0, 0))
    flame = bpy.context.active_object
    flame.name = label
    flame.hide_viewport = True
    flame.data.materials.append(MAT["LEDStrip"])
    flame.parent = body

# --------------------------------------------------------------------------- #
# Save + export LOD0, then decimate and export LOD1
# --------------------------------------------------------------------------- #
blend_path = os.path.join(HERE, "auto_rickshaw.blend")
bpy.ops.wm.save_as_mainfile(filepath=blend_path)
print(f"Saved {blend_path}")


def export_glb(filename):
    path = os.path.join(HERE, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_animations=False,
    )
    print(f"Exported {path}")
    return path


def triangle_count():
    total = 0
    for obj in bpy.data.objects:
        if obj.type == "MESH":
            total += len(obj.data.polygons)
    return total


export_glb("auto_rickshaw.glb")
print(f"LOD0 triangles (approx): {triangle_count()}")

# Decimate everything for LOD1 (keeps silhouette; pivots are empties, unaffected).
for obj in list(bpy.data.objects):
    if obj.type != "MESH":
        continue
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    mod = obj.modifiers.new(name="Decimate_LOD1", type="DECIMATE")
    mod.ratio = 0.45
    try:
        bpy.ops.object.modifier_apply(modifier=mod.name)
    except Exception as exc:  # noqa: BLE001
        print(f"decimate skipped for {obj.name}: {exc}")
    obj.select_set(False)

export_glb("auto_rickshaw_lod1.glb")
print(f"LOD1 triangles (approx): {triangle_count()}")
print("Done. Reopen auto_rickshaw.blend for the editable LOD0 source.")
