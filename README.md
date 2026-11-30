# Aftertide · Plover Point

A quiet surfing game set beneath a Pacific lighthouse. Paddle into the moving reef break, climb and descend its face, carve across the shoulder, and kick out. Drift mode surfs for you.

![Plover Point in the running game](docs/qa/plover-point/shore.jpg)

## Play

Build once with Node 24 and npm.

```sh
npm ci
npm run build
```

Open **dist/index.html** in a WebGL2-capable browser. The 3D surfer, coastal paintings, soundtrack and water sounds are embedded and play offline. Each successful branch build also provides the downloadable **Aftertide-Plover-Point** artifact in GitHub Actions.

| Input | Action |
| --- | --- |
| Space | Paddle out. Tap again to rest. During the return, tap to queue the next wave |
| A / D or Left / Right | Hold to carve. Release to carry the chosen heading |
| W / S or Up / Down | Climb toward the lip or drop down the face. In the lineup, hold W for strokes or S while paddling to head out to sea |
| E | Kick out, including during the pop-up |
| R | Return to the lineup and wait for the next set |
| Esc | Pause or close a menu |
| P / M / H | Photo mode, sound, or surf guide |

Click **Paddle out** to start stroking. On the right-hand break, hold A to cut back toward the foam and D to turn onto the open shoulder. These directions mirror on the left-hand break. The foam trail follows the actual path of the tail. Each new set varies the crest height and shoulder.

With a mouse, drag across the water to carve or vertically to climb and drop. On touchscreens, use the two rail arrows with Climb or Drop, or drag on the water. With a standard controller, A paddles or queues a wave, the left stick or D-pad carves and trims, B kicks out, and Start pauses. **Next wave** brings you back outside after either a kick-out or a natural finish. Drift surfs successive sets automatically. A steering input takes control.

The swell report samples the reef at the board's position. Daylight, sunset, and moonlight have individual environment paintings. Photo mode freezes the ride and saves a clean PNG. Comfort settings, volume, lighting, and preferred break direction are stored locally.

## Development and review

```sh
npm run dev
npm test
npm run replay
npm run build
npx playwright install chromium
npm run review -- --record
npm run review:playability -- --film
```

The browser review opens the standalone release directly from disk. It exercises keyboard and emulated touch input, settings persistence, audio, photo export, offline loading, and the complete ride. The optional recording pass saves both directions. Set `BROWSER_CHANNEL=chrome` to use an installed Chrome browser and `CAPTURE_DIR` to choose an output folder.

Use `?play=1` to start in the lineup, `?drift=1` for automatic surfing, or `?lab=1` for the replay controls. For a repeatable view, use `?tick=435&light=dusk&clean=1`. The source prototype is preserved in `prototype/`.

## Design and evidence

- [Art sources and generation prompts](docs/art-direction.md)
- [Browser checks and gameplay recordings](docs/qa/visual-register.md)
- [Keyboard cutback, release, return carve and second wave at normal speed](docs/qa/plover-point/playability.mp4)
- [Deterministic surf traces](docs/qa/ride-trace.json)
- [AGPL-3.0 license](LICENSE)

The 3D surfer has thirteen editable animation clips on her Meshy rig. She shifts her weight in the lineup, paddles with alternating arms, plants her hands to pop up, and bends into each rail turn. [Watch the movement](docs/qa/plover-point/surfer-motion.mp4) · [Animated character GLB](src/art/plover-surfer.glb)

The coastal paintings and foam textures were made with GPT Image. The sound button plays the Suno Studio instrumental and ElevenLabs water effects. The board simulation and the water shaders share the same analytic reef. The longboard samples water along both rails and responds to the swell, paddle strokes and weight transfers. [Watch the board comparison at normal speed](docs/qa/plover-point/board-motion.mp4). Three.js is MIT licensed. DM Sans and Instrument Serif are distributed under the SIL Open Font License.
