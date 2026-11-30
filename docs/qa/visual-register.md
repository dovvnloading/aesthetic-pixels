# Plover Point verification

## Gameplay captures

The screenshots and recordings below come from the running WebGL game. The source and captures ship together in this revision.

| Scene | Capture |
| --- | --- |
| Shore | [Desktop](plover-point/shore.jpg) · [Portrait](plover-point/portrait-shore.jpg) |
| Seated lineup | [Desktop](plover-point/lineup.jpg) · [Portrait](plover-point/portrait-lineup.jpg) |
| Paddle | [Prone pose](plover-point/paddle.jpg) |
| Matched ride | [Daylight](plover-point/day.jpg) · [Sunset](plover-point/dusk.jpg) · [Moonlight](plover-point/moon.jpg) |
| Seat contact | [Gameplay comparison and inspection cameras](plover-point/seated-contact.jpg) |
| Ankle deformation | [Before and after](plover-point/ankle-comparison.jpg) and [tracked close-ups through a full ride](plover-point/ankle-motion.mp4) |
| Return to the lineup at 00:12 | [Matched frame](plover-point/hip-comparison.jpg) and [the transition at half speed](plover-point/hip-motion.mp4) |
| Chest and gluteal skinning | [Imported skin weights](plover-point/body-weights.jpg) and [textured motion through a ride and a breathing cycle](plover-point/body-motion.mp4) |
| Moving contacts | [Board and rider close-ups](plover-point/board-contact.jpg) |
| Character animation | [14-second close-up with stereo game audio](plover-point/surfer-motion.mp4), cropped from a 2048 � 1152 gameplay recording. |
| Complete rides | [Right-hand break](plover-point/right-ride.webm) · [Left-hand break](plover-point/left-ride.webm) |
| Previous build | [Island renderer](captures/game-redesign-ride.jpg) |

## Visual corrections

| Observation | Change | Check |
| --- | --- | --- |
| The seated illustration ended at the shorts and read as a missing lower body. | Replaced the illustrated rider with a full-body skinned model. The far leg extends along the deck. The near knee bends so both feet read against the board in either break direction. | Fixed tick 0 at 1440 × 900 and 390 × 844. Recovery at the end of both recordings. |
| A portrait control hint covered the seated rider and the menu extended beyond the edge. | Moved the hint below the board and session state above it. Condensed the lighting control during play. | Inspected portrait lineup capture with touch controls visible. |
| Texture projection produced stretched vertical marks on steep faces. | Limited projected refraction and added world-space painted surface detail. The lip geometry follows the reef's changing crest. | Compared the initial and revised daylight ride, then reviewed the moving sequence. |
| The board covered parts of the standing rider's feet. | The board follows the simulated heading, pitch and bank. The leg rig places each foot on the deck through the standing and carving poses. | Inspected both planted feet during mid-ride. |

The seated surfer rests one calf over the rail and the opposite foot on deck. The tail camera shows the lower edge of the shorts against the board. The underside and overhead views show the submerged paddle stroke clearing the rail. Reproduce the isolated camera views with `node scripts/review-rider.mjs` and a Playwright Chromium installation.

The ankle cameras follow the left and right feet at the same simulation ticks as the gameplay replay. Use `--ankles` with the rider review script for stills or `--motion` for the 30 fps frame sequence. The rig adds a calf twist and a half-bend joint on each side. Regression tests measure the area enclosed by material rings through the ankles, check adjacent rotation keys, and check the transition back to the seated feet.

The bow and tail inspection cameras follow the pelvis during recovery. Run `node scripts/review-rider.mjs --hips` for the right-hand break and add `--left` for the mirrored route. At tick 720, the 95th percentile of waistband edge stretch fell from 47% to 14% relative to the standing mesh. The rig uses separate rotation controls for the pelvis and thighs, with corrective shapes for the compressed front hip and back of the knee. The rider shifts weight to the lead foot before stepping over the rail.

The tissue review uses the exported joint weights. The ribcage expands during inhalation, each pectoral follows its shoulder during a stroke, and each glute responds to hip extension and seated load. A damped spring follows the acceleration of each attachment during the pop-up. The baker stores the result in the GLB. Run `node scripts/review-rider.mjs --tissue` for the weight map and real-time frame sequence. The first fourteen seconds match the ride clock. A seven-second seated breathing loop follows.

## Executed checks

- The 60 Hz simulation tests cover catch timing, paddle power, rail turns, recovery, mirrored directions, framerate independence and the next wave set. The full suite also exercises preferences and prototype preservation.
- The character tests compare the skinned surface of the exported GLB with triangles of the rendered longboard between animation keys. Separate checks track the rear and center seam of the shorts through both idle loops, entering and interrupting strokes, ankle drift, loop seams and frozen photo frames. Twenty-four fabric samples stay within 2.5 mm of the deck through both idle loops and span more than 28 cm across the deck and 12 cm along it. The recovery test checks for thigh triangles crossing the waistband and limits fabric stretch on both breaks.
- The tissue test compares the same mesh with the five new controls animated and at rest, with identical limb poses and corrective shapes. During the seated cycle, strongly weighted chest vertices travel 18-20 mm relative to the original skeleton and gluteal vertices about 5 mm. Gluteal excursion during the flutter kick is approximately 8 mm. Blender imported all five named vertex groups. Triangle checks sampled 162 frames per break for chest-to-arm and glute-to-limb crossings.
- Both gameplay recordings include the stereo game mix with the Studio score and reactive water effects.
- Both deterministic recorded routes contain a catch, a pop-up, two steering reversals, a kick-out, recovery and a return to the lineup. The recorded scripts each completed one ride. The corresponding simulation trace measured 27.59 m down the line.
- Playwright opened the self-contained production HTML directly from disk with networking disabled. The desktop path exercised actual keyboard controls, audio activation, lighting and settings persistence, pause, photo export and Drift.
- Chromium's touch emulation at 390 × 844 exercised the hold-to-paddle button, a catch, and a tap-to-exit. Hardware touch devices, Safari, Firefox and physical gamepads still require separate testing.
- A 1280 × 720 desktop capture run measured a median frame interval of 16.7 ms and a 95th percentile of 16.8 ms on this host. These values describe the recorded run.

Reproduce with `npm test`, `npm run replay`, `npm run build`, and `npm run review -- --record`. The browser review reports console and shader errors as failures.
