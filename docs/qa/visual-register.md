# Plover Point verification

## Endless surfing

### Spilling swells

The reported frame and the new daylight capture show the production gameplay camera at 16 m with the same crop. Two crossing swell trains move shoreward. The sharper leading slopes carry broken, aerated crests and slower surface films drain behind them. This geometry also drives the board and buoys. [Compare the 16 m frames](plover-point/spilling-swell-comparison.jpg)

The 20.2-second continuous keyboard ride was recorded from the standalone build at 1440 x 810 with the stereo game mix. It shows the board climbing a foaming face, turning across the shoulder and settling into the trough between sets. Playback follows the original gameplay clock. [Watch the ride](plover-point/spilling-surf.mp4)

The new rendering regression isolates the crest material at the same instant on each break. More than 67,000 of 360,000 pixels changed when that material was removed in the local desktop check. Translating the same frame by the 2,048 m ocean origin produced a mean channel difference below 0.06 on the 0-255 scale. The simulation also checks crest travel and slope continuity. On both rails the board and rider stayed in frame through 680 simulated seconds per break.

At 1280 x 720, desktop Chrome on an RTX 3060 Ti recorded a 16.7 ms median frame interval and a 16.8 ms 95th percentile. Median GPU time measured 2.57 ms over 64 samples, compared with 1.99 ms for the previous branch build in the same session. Mobile controls and framing were checked in Chromium touch emulation.

### Earlier surface pass

The same keyboard carve was captured from the production gameplay camera in daylight, golden hour and moonlight. The seventeen-second film runs at 30 frames per second. Each comparison pairs identical simulation ticks, inputs and camera settings. [Watch the water at normal speed](plover-point/ocean-surface.mp4) · [Compare the matched frames](plover-point/ocean-surface-comparison.jpg)

The locked-camera check advances the material clock, removes the reflected rider and the direct highlights in separate draws, and moves the ocean origin by 2,048 metres. It measures the resulting foreground pixels in all three lights. On both tested renderers the mean channel difference across the origin change stayed below 0.08 on the 0–255 scale. Run `node scripts/review-surface.mjs` with Playwright Chromium. The live control check also steered through the origin and continued to the next gate.

At 1280 × 720 in desktop Chrome on an RTX 3060 Ti, both builds had a 16.7 ms median frame interval and a 16.8 ms 95th percentile during Drift. The median GPU time for a complete frame increased from 3.13 to 4.21 ms over 64 timer samples per build. Portrait and landscape touch checks used browser emulation.

### Offshore breakers and the course

The offshore whitecaps use brush shapes from the original GPT-painted reef. Individual breakers arrive, peel and dissolve on the game clock. The fixed-camera check samples the former painted crests and adjacent open water in all three lighting modes. It also checks the headland for movement and redraws the same frozen frame. Run `node scripts/review-whitecaps.mjs` after installing Playwright Chromium. [Watch the distant breakers at normal speed](plover-point/distant-breakers.mp4)

The release starts with the rider standing on the board. The first pair of flags is 24 m ahead. Left and right steer in screen space on either break. Distance, gate count and the chain of consecutive gates are visible during play.

| Check | Result |
| --- | --- |
| One hour of simulated play with hands off | 23,796.3 m, 379 gates made and 282 missed. The run continued through 11 ocean-origin changes. |
| One hour of simulated Drift on the opposite break | 24,133.2 m and all 670 gates made in a single run. |
| Miss and recover with the keyboard | Three consecutive misses, then a successful fifth gate. Only a deliberate New run returned distance to zero. |
| Cross the first ocean-origin change in the browser | Between 2,047.31 m and 2,048.54 m the rider, foam trail and next pair stayed in view. Drift carried its 57-gate streak through the crossing and made gate 58. |
| Hold and reverse both rails | The 30, 60 and 144 fps simulations produced identical trajectories and gate counts. |
| Hull and camera | In 680 simulated seconds per break, the sampled center deck stayed at least 1.14 cm above the rendered water, with the keel in contact. Both ends of the board and the rider's upper body stayed in frame at desktop, portrait and landscape aspect ratios. |

The normal-speed clip shows the actual title button, a pass through the first pair, a left turn that misses the second, and a right turn to make the third. The clip uses the gameplay camera and records one frame per 1/30 s. [Play the keyboard run](plover-point/endless-surf.mp4)

The fast-carve comparison follows the same steering inputs and gameplay camera before and after the posture change. At 8.47 m/s the previous pose extended the rib cage 16.8° backward relative to the pelvis. The revised pose has 5.7° of forward flexion. A rig test samples repeated steering reversals on both breaks and checks pelvic tilt, spinal flexion and each planted ankle. [Compare the turn at normal speed](plover-point/fast-carve-posture.mp4)

The offline browser suite exercises mouse and keyboard input, emulated touch in both orientations and a simulated standard gamepad. It checks the actual interface, pointer cancellation, focus loss, Drift takeover, pause, settings persistence and PNG photo export. Physical touch and controller hardware were outside this pass. [Desktop gameplay](plover-point/endless.jpg) · [Portrait gameplay](plover-point/endless-portrait.jpg) · [Title screen](plover-point/endless-shore.jpg)

## Earlier finite-break studies

The following playtests and recordings document the finite-break design and character work through commit `56cbdcd`. Its fixed choreography remains accessible in the animation lab.

### Finite-break playability

The keyboard recording starts at the shore button, follows both turns through a complete change of direction, then shows a second catch. Captions mark the actual input events. The production UI and camera are visible throughout. Playback runs at one second per second of game time. [Watch the continuous run](plover-point/playability.mp4)

| Check | Previous build | Revised build |
| --- | --- | --- |
| Wait for six seconds, then paddle | After another 24 seconds the board was 31.45 m shoreward with zero catches. The hint still said to paddle. | Resting through the first crest and tapping Paddle caught the following set through the production UI. |
| Delayed catches across both breaks | 79 of 128 cases caught within 45 seconds of paddling. | All 128 caught within 15.87 seconds. The sweep combines eight start delays, four paddle angles and both Easy Catches settings. |
| Two seconds of left rail on the right break | Down-line velocity reached −0.04 m/s. | Down-line velocity reached −2.93 m/s. Releasing carried the reverse course. Holding the opposite rail sent the board back onto the open shoulder. |
| Ride straight from the first assisted catch | 9.73 s on the right break and 7.00 s on the left. | 24.03 s and 160 m on either break before the wave lost power. |

The delayed-start example and the video use browser input. The 128-case sweep and the matched velocity and distance figures use the fixed-step simulation. The signed turn also has a camera check that compares the projected nose and tail on desktop and both phone orientations.

Ten browser scenarios play through the normal start button, rail controls, exits and subsequent catches with keyboard, mouse, portrait and landscape touch emulation and the standard Gamepad API. They exercise two-finger steering and trim, pointer cancellation, focus loss while steering, controller disconnect, a natural finish and Drift takeover. A mouse-only check interrupts a pop-up with hints hidden, cancels the queued wave, rests and then catches another set. Run `npm run build` followed by `npm run review:playability`. Add `-- --film` for one frame per 1/30 s and the input timestamps. Physical touchscreen and controller feel still need hardware testing.

### Finite-break gameplay captures

The screenshots and recordings below come from the running WebGL game at the time of each study. The board comparison and close-ups document the individual hull and skinning corrections.

| Scene | Capture |
| --- | --- |
| Shore | [Desktop](plover-point/shore.jpg) · [Portrait](plover-point/portrait-shore.jpg) |
| Seated lineup | [Desktop](plover-point/lineup.jpg) · [Portrait](plover-point/portrait-lineup.jpg) |
| Paddle | [Prone pose](plover-point/paddle.jpg) |
| Matched ride | [Daylight](plover-point/day.jpg) · [Sunset](plover-point/dusk.jpg) · [Moonlight](plover-point/moon.jpg) |
| Marked carve silhouette | [Same camera and pose before and after](plover-point/carve-profile.jpg) |
| Gluteal shape under load | [Matched textured carve and neutral side profiles](plover-point/glute-carve.jpg) · [Complete carve at 60 fps](plover-point/glute-carve.mp4) |
| Gameplay camera on the second return | [Two waves at 1:01](plover-point/camera-return.jpg) · [Passing crest at normal speed](plover-point/lineup-camera.mp4) |
| Leg anatomy | [Thirteen poses from three angles](plover-point/leg-pose-review.jpg) and [synchronized nose and tail views at normal speed](plover-point/leg-motion.mp4) |
| Seat contact | [Gameplay comparison and inspection cameras](plover-point/seated-contact.jpg) |
| Ankle deformation | [Before and after](plover-point/ankle-comparison.jpg) and [tracked close-ups through a full ride](plover-point/ankle-motion.mp4) |
| Return to the lineup at 00:12 | [Current gameplay camera at normal speed, 60 fps](plover-point/lineup-transition.mp4) and [earlier hip correction at half speed](plover-point/hip-motion.mp4) |
| Chest and gluteal skinning | [Imported skin weights](plover-point/body-weights.jpg) and [textured motion through a ride and a breathing cycle](plover-point/body-motion.mp4) |
| Pop-up | [Default gameplay camera at normal speed, 60 fps](plover-point/pop-up.mp4) |
| Wrist deformation | [Left and right wrists through the ride at normal speed](plover-point/wrist-motion.mp4) |
| Board on the water | [Matched before and after, 1x gameplay](plover-point/board-motion.mp4) |
| Moving contacts | [Board and rider close-ups](plover-point/board-contact.jpg) |
| Character animation | [14-second close-up with stereo game audio](plover-point/surfer-motion.mp4), cropped from a 2048 × 1152 gameplay recording. |
| Complete rides | [Right-hand break](plover-point/right-ride.webm) · [Left-hand break](plover-point/left-ride.webm) |
| Previous build | [Island renderer](captures/game-redesign-ride.jpg) |

## Visual corrections

| Observation | Change | Check |
| --- | --- | --- |
| The seated illustration ended at the shorts and read as a missing lower body. | Replaced the illustrated rider with a full-body skinned model. The far leg extends along the deck. The near knee bends so both feet read against the board in either break direction. | Fixed tick 0 at 1440 × 900 and 390 × 844. Recovery at the end of both recordings. |
| A portrait control hint covered the seated rider and the menu extended beyond the edge. | Moved the hint below the board and session state above it. Condensed the lighting control during play. | Inspected portrait lineup capture with touch controls visible. |
| Texture projection produced stretched vertical marks on steep faces. | Limited projected refraction and added world-space painted surface detail. The lip geometry follows the reef's changing crest. | Compared the initial and revised daylight ride, then reviewed the moving sequence. |
| The board covered parts of the standing rider's feet. | The board follows the simulated heading, pitch and bank. The leg rig places each foot on the deck through the standing and carving poses. | Inspected both planted feet during mid-ride. |

The seated surfer rests one calf over the rail and the opposite foot on deck. The tail camera shows where the seat bears on the board. The underside and overhead views show the submerged paddle stroke clearing the rail. Reproduce the isolated camera views with `node scripts/review-rider.mjs` and a Playwright Chromium installation.

The ankle cameras follow the left and right feet at the same simulation ticks as the gameplay replay. Use `--ankles` with the rider review script for stills or `--motion` for the 30 fps frame sequence. The rig adds a calf twist and a half-bend joint on each side. Regression tests measure the area enclosed by material rings through the ankles, check adjacent rotation keys, and check the transition back to the seated feet.

The bow and tail inspection cameras follow the pelvis during recovery. Run `node scripts/review-rider.mjs --hips` for the right-hand break and add `--left` for the mirrored route. At tick 720, the 95th percentile of waistband edge stretch fell from 47% to 14% relative to the standing mesh. The rig uses separate rotation controls for the pelvis and thighs, with corrective shapes for the compressed front hip and back of the knee. The rider shifts weight to the lead foot before stepping over the rail.

The chest and upper glutes move in their attachment frames. The ribcage carries inhalation, the shoulder blades rotate with reach, and the lower glute surface compresses on the deck. A damped spring responds to the acceleration of each attachment in board space. The baker stores that motion in the GLB. Run `node scripts/review-rider.mjs --tissue` for the weight map, fourteen-second ride and seven-second breathing loop.

The wrist pivots sit inside the narrowest part of the mesh. Forearm roll, wrist flexion and the heel of each palm distribute rotation across successive rings. The planted palm follows the camber after the hips take the load. Use `--wrists` for paired close-ups and `--gameplay` to render the pop-up and return through the default camera, one frame per simulation tick. The pop-up runs from 00:03.25 to 00:04.85 and the return from 00:10.40 to 00:13.60. Both recordings run at 60 fps. A 1.6× inset enlarges the rider from the same frame.

The board comparison shows a passing swell in the lineup, followed by the same paddle, turns and kick-out on both builds. Both panels use the same fixed crop of the gameplay camera. Run `node scripts/review-rider.mjs --hull` for the ride and add `--lineup` for the seated swell. Each exported frame advances the simulation by two ticks at 60 Hz. Play the sequence at 30 fps.

Ten samples across the length and width of the board apply buoyancy and damping according to local immersion and water velocity. Pressure falls away as each rail lifts clear. Alternating strokes load opposite rails, the feet briefly compress the hull into the face on landing, and the fin carries residual turning speed into recovery. The replay trace records the deepest sampled hull point and the freeboard along the middle of the deck against the nearby water triangles.

The moving hull drives lateral weight transfer at 60 Hz. The pelvis responds first, then the ribcage and free arm. The shoulder blade adjusts to keep the bearing palm in reach. The feet keep their authored deck positions as the torso moves. On the left-hand return the rear foot reaches the nose before the lead leg swings outside the rail.

## Executed checks

- Upper glute projection in the bind mesh increased by 6.4 cm on the left and 6.6 cm on the right. At 2.40 seconds in the right carve, the lower left and right surfaces retain 95.5% and 96.8% of their own bind depth. The previous build retained 56.3% and 66.8%. The [measurements](glute-profile.json) weight each material patch by triangle area in the moving pelvis frame. Run `node scripts/glute-profile.mjs` for the full paths and `node scripts/review-rider.mjs --glutes` for textured and neutral-material views.

- The camera check plays two waves with the keyboard, returns to the lineup a second time, and measures the visible rashguard in the rendered desktop and portrait frames as the next crest passes. Run `node scripts/review-lineup.mjs --reduced` against the production build. The camera regression also traces the wave between the lens and both ends of the board on mirrored breaks.

- The [hip-to-ankle measurements](leg-anatomy.json) compare 62 closed cross-sections of the exported skin against the same sections in the bind pose. Run `node scripts/leg-anatomy.mjs` to sample the thirteen clips at 120 Hz and the two fourteen-second gameplay routes at 60 Hz. The audit checks for split UV seams, reversed thigh and calf faces, intersections between the two legs, and penetration at the hip and knee folds. Run `node scripts/review-rider.mjs --contour` to inspect the marked right carve at five points around its deepest crouch. Use `--legs` for textured and neutral-material views of every clip.

- Both filmed rides check the skinned waistband and thighs through the return. The tests also compare the live pose with the same pose on the same pitch with its roll response removed. Near the end of the pop-up the hips shift about 4.6 cm and the base of the neck about 11 cm across the board. The wrist, elbow and pelvis are sampled on every return tick to catch abrupt jumps.

- The board tests cover 64 steering and trim schedules across both breaks, with interrupted exits and late catches. The full-ride traces check hull contact at 60 Hz. In the two matched rides the deepest sampled point remained wetted and the lowest center-deck freeboard was −2.6 cm.
- The 60 Hz simulation tests cover catch timing, paddle power, rail turns, recovery, mirrored directions, framerate independence and the next wave set. The full suite also exercises preferences and prototype preservation.
- The character tests compare the skinned surface of the exported GLB with triangles of the rendered longboard between animation keys. Separate checks track the underside of the seated pelvis through both idle loops, entering and interrupting strokes, ankle drift, loop seams and frozen photo frames. Twenty-four surface samples stay within 2.5 mm of the deck through both idle loops and span more than 28 cm across the deck and 12 cm along it. The recovery test checks for thigh triangles crossing the waistband and limits fabric stretch on both breaks.
- The tissue test compares the animated surface with the same limb poses and the tissue controls at rest. Separate tests track the material depth on both sides, the seat contact patch against the deck, and the leading thigh as it passes the waistband. The last check samples the pop-up at 240 Hz through the tuck and foot plant.
- The wrist test tracks six material cross-sections per hand across all thirteen clips, checks adjacent rotation keys, and checks the return to idle. The contact test measures the palm heel and hand against the rendered deck on both breaks.
- In the earlier tissue review, Blender imported the 47-joint skin. Across 162 sampled replay poses on each break, the checked chest and arm triangles and the checked glute and limb triangles stayed clear.
- Both gameplay recordings include the stereo game mix with the Studio score and reactive water effects.
- Both deterministic recorded routes contain a catch, a pop-up, two steering reversals, a kick-out, recovery and a return to the lineup. Each measured 27.12 m of travel on the wave.
- Playwright opened the self-contained production HTML directly from disk with networking disabled. The desktop path exercised actual keyboard controls, audio activation, lighting and settings persistence, pause, photo export and Drift.
- Chromium's touch emulation at 390 × 844 exercised the hold-to-paddle button, a catch, and a tap-to-exit. Hardware touch devices, Safari, Firefox and physical gamepads still require separate testing.
- A 1280 × 720 desktop capture run measured a median frame interval of 16.7 ms and a 95th percentile of 16.8 ms on this host. These values describe the recorded run.

Reproduce with `npm test`, `npm run replay`, `npm run build`, and `npm run review -- --record`. The browser review reports console and shader errors as failures.
