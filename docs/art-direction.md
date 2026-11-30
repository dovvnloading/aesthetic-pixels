# AFTERTIDE — game presentation

## Direction

A small, handcrafted surf island. The default view is the playable world: a sculpted coastline, warm timber buildings, clustered vegetation, shallow reefs and an approaching swell. The surfer and wave must read clearly in the foreground while the beach remains part of the composition.

The previous editorial title screen has been replaced. The opening camera is the gameplay camera; a compact shore menu is available only when the player chooses to rest.

## World

- A lower orthographic camera reveals the height of sandstone terraces, roofs, vegetation and the wave face.
- A surf hut, awning, board racks and timber jetty form one coherent beach settlement.
- Foliage is grouped into distinct canopies and groves, with a path and beach furnishings establishing scale.
- Deep water is quieter than the mint shallows. Reef channels, moving foam and the crest provide structure without evenly distributed visual noise.
- The board follows the exact sampled wave surface. The body balances against gravity, with feet anchored to the deck and knees accommodating its angle.
- World pixels use an integer render scale. UI text remains at native resolution.

## Interface

The everyday HUD has three controls: Drift, Sound and Menu. Lighting, photo mode, settings and the surf guide live in the game menu. Status text describes the actual surf state; one contextual prompt supplies the relevant input.

Fredoka provides the compact game title and headings; Nunito provides readable labels. Warm paper surfaces, teal/olive ink, simple drawn icons and shallow physical button shadows form one consistent set. There is no oversized promotional hero or decorative marketing footer.

## Provenance

Geometry, animation, shaders, SVG icons and procedural audio are authored for this project. Fredoka and Nunito are bundled via Fontsource, with their SIL Open Font License notices in `public/fonts/`. The original AGPL project remains preserved in `prototype/`.

Earlier images in `docs/qa/captures/` document the previous visual iteration. They are historical comparisons, not approval of the current direction.
