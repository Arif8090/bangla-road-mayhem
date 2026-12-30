# Vehicle Physics (v3 upgrade)

`src/vehicle/VehiclePhysics.ts` — SI units everywhere (m, m/s, kg, N, s).
HUD converts to km/h for display. Config in `VEHICLE_PARAMS`.

## Architecture

- **Fixed timestep 1/120 s** with an accumulator inside `VehiclePhysics.step()`,
  independent of render FPS (max 16 sub-steps/frame, accumulator clamped).
- **Interpolation**: physics stores previous pose per frame; `renderPos` /
  `renderYaw` are alpha-interpolated and drive the mesh + camera target.
  Physics remains authoritative for collisions, traffic, passengers, minimap.
- Rapier3D still steps static chunk colliders; gameplay collision resolution
  is the analytical circle-vs-AABB solver (now with impact velocity measured
  along the contact normal + restitution/friction scrub).

## Longitudinal model

```
m·dv/dt = F_motor − F_brake·sign(v) − F_roll − F_drag − F_slope
F_drag  = ½·ρ·Cd·A·v²            (ρ=1.225, Cd=0.58, A=1.9 m²)
F_roll  = Crr·m·g·cosθ           (Crr 0.012 road / 0.032 off-road)
F_slope = m·g·sinθ               (θ from ground samples ±1.2 m ahead/behind;
                                  height discontinuities >1.2 m — flyover
                                  crossings — are treated as flat, θ clamped ±0.28)
```

- **Motor**: torque-force cap (≈1500 N + level scaling) at low speed blending
  to power limit `P/v` (5.2 kW + 0.9 kW/level), so acceleration falls off
  smoothly with speed. Nitro = smooth ×1.55 power / ×1.7 torque factor.
  Battery derating: power factor 0.22 at empty → 0.65 at 10% → 1.0 at 25%+.
- **Braking**: progressive force up to grip limit (μ·m·g·0.92, ≈7.9 m/s²);
  never crosses zero within the braking branch. Holding brake at crawl
  engages reverse (updated control scheme unchanged), reverse torque ×0.45,
  reverse cap 7.5 m/s.
- **Static hold**: at standstill with no input, resistance below the static
  threshold holds the vehicle (no creep on grades/coast-down).

Measured on the test road: 0→6.7 m/s (2 s) → 9.9 (4 s) → 11.9 (6 s);
coast-off decays ≈0.35 m/s² at 11 m/s (drag+rolling, matches theory);
braking from 10.4 m/s stops in ~7 m before reverse engages.

## Steering (bicycle model, 3-wheeler aware)

- Wheelbase L = 2.16 m (front axle z=−1.24 → rear axle z=+0.92, per the model).
- δmax(v) = 0.16 + 0.46·e^(−v/6.5) rad (35° at crawl → ~12° at 13 m/s).
- δ approaches target at ≤3.2 rad/s (less at speed); releases return smoothly.
- `yawRate = v·tan(δ)/L`, grip-capped: `|v·yawRate| ≤ μ·g`
  (μ=0.85 road / 0.55 off-road) — saturated turns understeer instead of spinning.
- Measured at 12.8 m/s, full left: δ=12.5°, yaw 24°/s, lat. accel 5.4 m/s²
  (grip-limited once off the carriageway). Steering at standstill produces
  no yaw (v in the formula), as a real three-wheeler behaves.

## Suspension & road contact

Spring-damper on the body visual: `a = −120·x − 13·ẋ + ground-rate excitation
+ off-road roughness`, clamped ±55 mm. Pitch follows sampled grade; body roll
follows lateral acceleration; squat/dive follow longitudinal acceleration.
`pos.y` itself still tracks ground height (bridges/flyovers included).

## Battery ↔ motor coupling

`BatterySystem` drains by energy: `Δ% = P_motor·Δt / (capacityWh·3600)·100`,
capacity 420 Wh ×(1+0.18/level), `P_motor` from physics (force×speed +
accessory). Full-power driving drains ~0.3%/s, idle ~0.009%/s (measured
29× ratio). Charging sessions (add-on) remain the only way back up.

## Ground artifact fix (root cause)

The pink/purple rectangle was the **LED underglow plane**: a 2.1×3.2 m
`MeshBasicMaterial` rectangle in the kit colour (default pink #ff3fa4) at
42% opacity under the vehicle — hard rectangular edges, no gradient.
Removed entirely. Replacement: a **radial-gradient contact-shadow blob**
(2.7×3.7 m, alpha 0.62 centre → 0 at edges, `depthWrite:false`) on the rig
root, so it tracks road elevation incl. flyovers. The GLB loader also strips
any legacy `Underglow`/`ContactShadow` meshes from loaded GLBs (single
wrapper-owned shadow, no z-fighting duplicates). Real shadow mapping
(directional light) was never the cause and is untouched. Pixel check on the
region below the vehicle: no pink rectangle; only the vehicle's own pink
trim colours remain.

## Debug

`` ` `` opens the debug panel: speed, accel, δ, yaw rate, all four forces,
grip %, suspension mm, fixed-step label, physics/traffic ms. The
**ফিজিক্স ওভারলে** toggle shows wheel contact points, centre-of-mass,
velocity arrow and the collision boundary box.
