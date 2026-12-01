# Aftertide · Plover Point

Ride an endless Pacific swell beneath the lighthouse. The wave carries you forward from the moment you select **Start surfing**. Carve through the flagged buoys to build a streak, or follow your own line. Passing outside a pair breaks the streak and the ride continues.

![An endless ride at Plover Point](docs/qa/plover-point/endless.jpg)

## Play

Build once with Node 24 and npm.

```sh
npm ci
npm run build
```

Open **dist/index.html** in a WebGL2-capable browser. The game includes its coastal paintings, animated surfer, soundtrack and water sounds and runs offline. Branch builds also publish a downloadable **Aftertide-Plover-Point** artifact in GitHub Actions.

| Input | Action |
| --- | --- |
| Start surfing, Space or Enter | Begin on the wave |
| A / D or left / right arrow | Hold to turn, tap to adjust, release to settle onto the new line |
| Mouse or touch | Hold either side of the water or drag across it. Phones also have dedicated left and right buttons |
| Standard controller | A to start, left stick or D-pad to steer, Start to pause |
| Esc, P, M, H | Pause, take a photo, toggle sound or open the controls |

New pairs appear as you surf. Roomy gates are enabled by default. A clean pass counts one gate and gives the board a small lift in speed. Distance keeps accumulating with or without gates. The pause menu shows your best manually steered streak and lets you begin a new run.

**Drift mode** follows the flags automatically. Steer at any point to take over. The game saves your lighting, sound, preferred break, gate width and camera settings on this browser. Photo mode freezes the water and rider together and exports a clean PNG.

## Development and review

```sh
npm run dev
npm test
npm run build
npx playwright install chromium
npm run review
npm run review:playability
```

The browser tests start the standalone game offline from the title screen and use its shipping controls. The suite includes three consecutive misses followed by a successful gate, both breaks, touch cancellation, controller disconnect, Drift takeover, focus loss and pause. Add `-- --film` to the playability command to export the desktop input timestamps and 30 fps frames. Add `-- --distance` to follow the rendered game through the first 2,048 m ocean-origin change. Set `BROWSER_CHANNEL=chrome` to use an installed browser and `CAPTURE_DIR` to choose where evidence is saved.

Use `?play=1` for immediate play, `?drift=1` for automatic surfing, or `?tick=424&light=dusk&clean=1` for a reproducible photo. The original finite-break choreography is available in the animation lab at `?lab=1`. Run `npm run replay` for its deterministic traces. The original pixel prototype is in `prototype/`.

## Art and gameplay

The chase camera looks along the course. The longboard samples the changing water under both rails and the rider shifts her weight through her hips, shoulders and arms. A floating origin keeps the board, wake, foam and upcoming buoys close enough for precise rendering on long runs. [Watch an uninterrupted keyboard run at normal speed](docs/qa/plover-point/endless-surf.mp4)

In Moonlight, breaking crests and the longboard wake glow blue-green as they pass through patches of plankton. [Watch a night carve at normal speed](docs/qa/plover-point/bioluminescent-surf.mp4)

The coastal paintings, buoy and water textures were made with GPT Image. The surfer uses a GPT Image reference, a Meshy rig and thirteen editable animation clips. The soundtrack rotates through four Suno Studio instrumentals spanning surf garage, drum-and-bass ska-punk, two-step and electric cumbia. ElevenLabs recordings layer reef breaks, intermittent headland wind and distant gull calls with the close board sounds. [Art sources](docs/art-direction.md) · [Animated character GLB](src/art/plover-surfer.glb) · [Gameplay verification](docs/qa/visual-register.md)

The game is distributed under the AGPL-3.0 license. Three.js is MIT licensed. DM Sans and Instrument Serif use the SIL Open Font License. [License](LICENSE)
