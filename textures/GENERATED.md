# Generated visualization textures

Created using the built-in image generation tool on September 16, 2026. These are AI-generated assets, separate from the CC0 source textures listed in CREDITS.md. Runtime files are resized to 1024 × 1024 WebP; foliage alpha is preserved. No network requests are needed to use them.

## meadow-v2.webp

Prompt: Generate a seamless tileable photorealistic PBR base color texture for a professional architectural bridge visualization: temperate Canadian roadside meadow ground, tightly interwoven short olive and sage green grass, subtle dry straw blades and occasional tiny earthy patches. Orthographic straight down photograph of a 3 metre square area. Flat diffuse overcast light, NO cast shadows, NO directional lighting, NO vignette, NO perspective, NO border, NO text, NO distinct large plants or objects. Natural restrained desaturated greens, fine photographic detail, uniform density and brightness at all edges for tiling. 1024 by 1024 square image. This is a production surface texture, not an illustration.

## foliage-v2.webp

Prompt: Production game/architectural visualization foliage texture. A single irregular airy cluster of small realistic Canadian deciduous leaves and slender branching twigs, viewed front-on. Photographic realism, natural muted olive and forest green summer leaves, subtle variation and visible fine veins. Cluster fills central 85 percent of square image with ragged outer silhouette and MANY small transparent gaps between leaves. Actual transparent background alpha everywhere outside leaves and twigs and in gaps, no white background, no ground, no tree trunk, no pot, no shadow, no text. Flat soft overcast illumination, no baked directional lighting. 1024 square. Intended to be mapped on crossed 3D foliage cards to replace cartoon blob tree canopies.

## fill-v2.webp

Prompt: Seamless tileable photorealistic PBR base color texture of compacted civil engineering embankment fill: sandy taupe brown granular earth, dense fine crushed stone, occasional small angular grey aggregate, subtle compressed horizontal strata with no large distinctive patterns. Square orthographic close photograph representing 2 metres of exposed compacted fill. Flat neutral diffuse lighting, no directional shadows, no perspective, no border, no text, no grass. Realistic restrained brown-grey soil colors not orange. Uniform edges and illumination, production architectural visualization texture, 1024 square.

## Application

- Meadow repeats every 3 metres; fill repeats every 2 metres.
- Foliage uses intersecting leaf cards, alpha-tested shadows and a subtle light contribution to suggest leaf scattering.
- Image-derived bump is a visual approximation, not a measured height or normal map.

## 4K material set

`steel_4k.webp`, `concrete_4k.webp` and `asphalt_4k.webp` were 4096 × 4096 WebP diffuse maps generated for the 0.4.0 presentation pass. In 0.4.1 the concrete map was replaced by Poly Haven's rough-concrete PBR maps. The steel and concrete maps are kept as historical assets; the asphalt map was replaced in 0.12.0.

## water-waves.webp (2026-09-26)

Tileable 512 x 512 river normal map generated procedurally with NumPy (random-phase directional wave spectrum, spectral gradients, seed 11). Original work for BridgeSketch 3D, no third-party source.

## timber-color.webp · timber-normal.webp (2026-12-26)

Procedural, generated with NumPy + SciPy (no external source image): 8 sawn softwood boards of 250 mm × 4 m, cut from a solid model of a log (growth rings around a pith, bent around knots), with drying checks, fibres and grey weathering; seamless along the boards. Original work for BridgeSketch 3D.

## concrete-dark.webp · concrete-dark-normal.webp (2026-12-30)

Procedural, generated with NumPy from this project's own `concrete_4k.webp`: darker and more contrasted tone, board-formed relief, voids and stains. The water streaks are drawn by the shader (`modules/materials.mjs`), so they follow the member and not the tile.

## Surfaces made in Blender (2026-12-30, 0.12.0)

Modelled or shaded by script in Blender 5.2, seen from straight above by an orthographic camera and saved as colour and OpenGL normal maps; every tile repeats without a seam. Original work for BridgeSketch 3D, no third-party source.

- `concrete.webp`, `concrete-normal.webp`, `concrete-rough.webp`: smooth cast concrete with small air voids, 2.4 m wide.
- `weathering-steel.webp`: rust patina, 2.4 m wide, sampled in world metres by the steel shader.
- `asphalt.webp`, `asphalt-normal.webp`: packed aggregate, 1.5 m wide.
- `riprap.webp`, `riprap-normal.webp`: angular stones dropped on a plane by the physics engine, 2 m wide.
- `ground.webp`: short grass, straw and soil, 2.5 m wide.
- `leaf-spruce.webp`: one spruce branch modelled needle by needle, with alpha.
- `leaf-oak.webp`, `leaf-ash.webp`, `leaf-aspen.webp` (0.13.0): twigs modelled leaf by leaf, with alpha.
- The bank boulders (`modules/boulders.mjs`) were sculpted the same way, 150 triangles each.
