# Plover Point verification

## Gameplay captures

The screenshots and recordings below come from the running WebGL game. The source and captures ship together in this revision.

| Scene | Capture |
| --- | --- |
| Shore | [Desktop](plover-point/shore.jpg) · [Portrait](plover-point/portrait-shore.jpg) |
| Seated lineup | [Desktop](plover-point/lineup.jpg) · [Portrait](plover-point/portrait-lineup.jpg) |
| Paddle | [Prone pose](plover-point/paddle.jpg) |
| Matched ride | [Daylight](plover-point/day.jpg) · [Sunset](plover-point/dusk.jpg) · [Moonlight](plover-point/moon.jpg) |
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

## Executed checks

- The 60 Hz simulation tests cover catch timing, paddle power, rail turns, recovery, mirrored directions, framerate independence and the next wave set. The full suite also exercises preferences and prototype preservation.
- The character tests load the exported GLB, measure sole clearance during transitions and check ankle drift through both carving blends. They also check the loop seams, frozen photo frames and leg skin weights.
- Both gameplay recordings include the stereo game mix with the Studio score and reactive water effects.
- Both deterministic recorded routes contain a catch, a pop-up, two steering reversals, a kick-out, recovery and a return to the lineup. The recorded scripts each completed one ride. The corresponding simulation trace measured 27.59 m down the line.
- Playwright opened the self-contained production HTML directly from disk with networking disabled. The desktop path exercised actual keyboard controls, audio activation, lighting and settings persistence, pause, photo export and Drift.
- Chromium's touch emulation at 390 × 844 exercised the hold-to-paddle button, a catch, and a tap-to-exit. Hardware touch devices, Safari, Firefox and physical gamepads still require separate testing.
- A 1280 × 720 desktop capture run measured a median frame interval of 16.7 ms and a 95th percentile of 16.8 ms on this host. These values describe the recorded run.

Reproduce with `npm test`, `npm run replay`, `npm run build`, and `npm run review -- --record`. The browser review reports console and shader errors as failures.
