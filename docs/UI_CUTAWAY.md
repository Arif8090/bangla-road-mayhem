# UI Refresh via Cutaway 3D Studio

Generated with the Cutaway 3D Studio MCP (`extension_cutaway-3d-studio`):

- `cutaway3d_list_presets` / `cutaway3d_status` — inventoried the studio
  (film.json-driven, Web3D + Blender engines, calm_cinematic pacing).
- `cutaway3d_plan_film` — calm 18 s plan: wide square-on cutaway →
  smootherstep build-up → naming outlines/arrows → loop-back to Frame 0.
- Authored `assets/ui-cutaway/film.json` on the preset schema (strata road
  section, layered rickshaw build-up, drop/extrude animations, driver +
  3 boarding passengers, battery/seat teaching outlines, Bengali captions),
  validated clean via `cutaway3d_validate_blueprint` + `engine/cli.py validate`,
  and previewed with `engine/cli.py preview` →
  `assets/ui-cutaway/preview/player.html` (Web3D, runs in browser;
  verified stills at t=4s/11s/16.5s with `window.renderAt(t)`).

## Design tokens extracted → applied in `src/ui/styles.css`

| Cutaway token | UI application |
|---|---|
| Layered strata section (asphalt/brick/clay bands) | Gold→teal→pink strata strips on modal cards, garage sheet and interaction dialog |
| Calm smootherstep camera (48–72f glides, zero overshoot) | `--ease-calm: cubic-bezier(0.65,0,0.35,1)` on all transitions; card/dialog/toast entrances use it |
| 54–60f velvety loop-back, breathing drift | Menu children stagger fade-up; CTA `cutBreathe` 2.6 s calm glow pulse |
| Teaching outlines / gold arrows | Gold ring accents: minimap halo, active chips, dialog crown gradient |
| Deep section depth + soft shadows | Glass panels: inset top highlight + inner bottom shade + deep soft outer shadow (HUD buttons, cards, dialog) |
| Square-on vertical composition | HUD hierarchy kept; gradient button faces (gas/brake/nitro/steer) with inset highlights |
| Caption A_bold | Brand/HUD display shadows preserved; micro-labels unchanged |

CSS-only change: no HTML/JS/handlers/layout sizes were altered, so controls,
multi-touch, passenger/charging dialogs and saves behave exactly as before.
`prefers-reduced-motion` disables the new animations.

Verified live: refreshed menu, gameplay HUD (gradient pedals, glass chips,
gold-ring minimap) and pause card strata strip; zero console errors.
