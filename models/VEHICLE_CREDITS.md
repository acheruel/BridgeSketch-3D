# Vehicle models

Since 0.12.0 the cars, trucks and buses are textured models derived from the free 3D models of
[mint.gg](https://mint.gg/free-3d-models), released under
[Creative Commons Zero (CC0 1.0)](https://creativecommons.org/publicdomain/zero/1.0/):

| Body | Source model |
|---|---|
| `sedan` | blue-sedan-car |
| `hatchback` | lime-green-hatchback-car |
| `suv`, `suv2` | blue-crossover-suv, white-suv |
| `pickup`, `pickup2` | pickup-with-canopy-shell, black-electric-pickup-truck |
| `wagon` | gray-station-wagon |
| `minivan` | orange-minivan |
| `van` | white-delivery-van |
| `truck` | refrigerated-truck |
| `tractor`, `trailer` | semi-truck-tractor, semi-box-trailer |
| `bus` | yellow-school-bus |

They were reworked for BridgeSketch 3D in Blender and Python: scaled to real dimensions, smoothed, reduced to about
7 000 to 10 000 triangles each, with windows, lamps, door joints and fictitious plates redrawn, paint separated so that it can take
any colour, and textures baked again (`models/vehicles/`). No brand is intended or represented.

The procedural vehicles of 0.6.6 (`modules/car-models.mjs`, MIT like the rest of the app) are used while these files
load, or if they cannot be loaded. The cyclists are procedural (`modules/vehicles.mjs`).

Versions 0.5 to 0.6.5 used Car Kit 3.1 by Kenney (CC0 1.0, https://kenney.nl/assets/car-kit). Kenney's City Kits are
still used for the urban setting (see SCENE_CREDITS.md); their licence is retained in KENNEY-LICENSE.txt.

All files are served with the app. There are no external asset requests at runtime.
