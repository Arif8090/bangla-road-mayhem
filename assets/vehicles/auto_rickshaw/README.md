# Professional Battery Auto-Rickshaw Model

## Deliverables in this folder

| File | What |
|---|---|
| `auto_rickshaw.glb` | LOD0 game model (16,020 tris, PBR, named pivots/materials) |
| `auto_rickshaw_lod1.glb` | LOD1 decimated (8,212 tris) — used on Low graphics preset |
| `build_auto_rickshaw_blender.py` | Full Blender 4.x build script (editable source) |
| `auto_rickshaw.blend` | Generated when Blender is available: `blender --background --python build_auto_rickshaw_blender.py` |

Runtime copies also live in `public/assets/vehicles/auto_rickshaw/` (served at
`/assets/vehicles/auto_rickshaw/…`). Keep the two in sync when exporting.

## How the GLB was produced here

No Blender binary is installable in this environment (Termux repos have broken
deps for `blender4`/`blender5`), and the Blender Forge Bharat generator only
produces a 552-tri closed-box placeholder (rejected: wrong open-cabin BD
silhouette, no pivots). So the shipped GLB is exported from the exact same
procedural rig the game builds in Three.js (`src/vehicle/AutoRickshawModel.ts`)
using the in-game dev hook:

```js
// browser console while the game runs:
await window.__mamarExportRickshaw('high'); // -> auto_rickshaw.glb  (LOD0)
await window.__mamarExportRickshaw('low');  // -> auto_rickshaw_lod1.glb
```

The hook uses `GLTFExporter` and uploads to `scripts/dev-save-server.py`
(needed because the in-app WebView swallows blob downloads). The bpy script
recreates the same vehicle natively in Blender (named empties, bevels,
profiles, torus tyres with tread blocks, PBR materials) and writes the
`.blend` + both GLBs; run it on any Blender 4.x machine to regenerate or
to hand-tune the model in Blender proper.

## Hierarchy & pivots (contract with the game)

```
AutoRickshaw_Root
└── BodyPivot                     (suspension pitch/roll/bounce)
    ├── Chassis / Front_Body / Rear_Body / RoofGroup
    │     Roof_Classic | Roof_Curved | Roof_VIP | Roof_Canopy   (toggle by customization)
    ├── Windshield
    ├── Front_Wheel_Pivot         (steer, rotY) > Front_Wheel (spin, rotX)
    ├── Rear_Left_Wheel / Rear_Right_Wheel (spin, rotX)
    ├── Steering_Handlebar
    ├── Dashboard > Speedo_Needle, BatteryLED_0..4
    ├── Driver_Torso / Passenger_Seats / Battery_Compartment
    └── Brake_Light_*, Indicator_*, Headlight_Lens, Reverse_Light, Rear_Art_Panel
```

Forward = −Z (glTF), ground y=0, width normalized to 1.52 m on load.
Collision/physics remain the game's analytical solver + Rapier proxies —
the render mesh is never used for physics.

## Material names used for customization

`BodyPaint` (clearcoat physical, wear roughness map), `RoofPaint`,
`FringeTrim`, `Chrome`, `LEDStrip`, `BrakeLight`, `IndicatorLeft/Right`,
`HeadlightLens`, `ReverseLight`, `RearArt` (map swapped at runtime with the
selected sticker + number plate), `Underglow`.

## Verified

- GLB parsed: pivots present, 16,020 / 8,212 tris, named materials.
- In-game: GLB loads (`[AutoRickshaw] GLB model loaded`), customization
  colours/roof styles apply, wheels spin + front steers (fork 0.46 rad at
  full lock), brake/reverse/indicator lights animate, dashboard needle and
  battery LEDs are live, seated passenger visible through the rear opening.
- Fallback: if the GLB 404s (e.g. assets not deployed), the identical
  procedural model is used — zero feature loss.
