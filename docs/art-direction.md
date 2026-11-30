# AFTERTIDE — visual direction

## Chosen direction

**Sunwashed coastal diorama (study A).** A luminous teal ocean, mint shallows, cream foam and warm sandstone. Restrained coral accents belong to the board and beach objects. Original meshes, shader fields, and SVG marks make one visual family.

The three studies were rendered in the running game at fixed simulation tick 420, with the same scene, 57-degree camera, default zoom, and 1786×854 browser viewport. They are checked into `docs/qa/captures/`.

| Study | Actual capture | Review |
| --- | --- | --- |
| A — luminous tropical | `study-a-before.jpg` | Selected: strongest water/foam hierarchy and the clearest invitation into the scene. |
| B — deep jade/indigo | `study-b-before.jpg` | More somber; the deep sea dominated the calm coastal atmosphere. |
| C — soft coastal light | `study-c-before.jpg` | Sand warmed pleasantly, but the ocean lost contrast and read as a muted field. |

These are internal art decisions, not user approval or invented quality scores. Dusk and moonlight are adaptations of the selected look, not mixed styles.

## Palette

| Role | Sunwashed |
| --- | --- |
| Deep water | `#14677a` |
| Coastal water | `#289c9c` |
| Shallows | `#83d2b5` |
| Foam | `#f5f2cd` |
| Sand | `#e7d5a1` |
| Stone | `#aa946b` |
| Grass | `#75976a` |
| Leaves | `#3f765b` |

Versioned palette, coast outline, pixel density, seed and camera defaults live in `src/render/art-direction.ts`.

## Construction rules

- The water is a displaced world surface. Foam uses the same moving crest, phase, and breaking field as the surfer.
- The smooth shoulder, steeper face, breaking pocket, and dissolved foam have distinct value ranges.
- Shallow detail follows the reef and coast. Ocean highlights form coherent clusters rather than equally distributed sparkles.
- The shoreline is authored as an asymmetric headland. Plants, rock shelves, and beach details form clusters.
- A dark rider silhouette, skin, board, contact shadow, and localized spray must remain individually readable.
- Pixels belong to the world raster. Interface text stays at native display resolution. No bloom, blur, or heavy grading hides the underlying geometry.
- The opening view stays composed; play follows the surfer with modest look-ahead. Portrait screens keep the rider clear of the title and touch controls.

## Provenance

The coast, palms, shrubs, rocks, surfer, longboard, birds, wave shader, typography layout, SVG icons, and synthesized audio were authored for this rebuild. There are no stock illustrations, external audio tracks, or generated still images masquerading as gameplay. Review images are actual browser captures. Video evidence, when available, is captured directly from the running WebGL canvas.
