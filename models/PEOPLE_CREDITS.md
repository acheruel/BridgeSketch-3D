# Pedestrians and cyclists (0.13.0)

`people/`: five pedestrians and two cyclists.

- Bodies, skin, hair, clothes and shoes: [MakeHuman](http://www.makehumancommunity.org/) base mesh and system assets, CC0. Dressed, posed and simplified in Blender for this project.
- Walking and pedalling cycles, road bicycle, city bicycle and helmets: made in Blender for this project.

`people.bin` holds the geometry and one cycle of bone matrices per person, described by `people.json`; `modules/people.mjs` documents the layout. In the alpha channel of the textures, 0 is cut out, 0.5 is drawn as is and 1 takes the colour of the clothes or of the bicycle.
