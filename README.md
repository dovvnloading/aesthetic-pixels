# Aftertide

[![The Aftertide title screen. A longboarder rides beneath the painted crest at Plover Point.](docs/media/title-screen.jpg)](https://dovvnloading.github.io/aesthetic-pixels/)

**[Surf Plover Point in your browser](https://dovvnloading.github.io/aesthetic-pixels/)** · [Drift at sunset](https://dovvnloading.github.io/aesthetic-pixels/?drift=1&light=dusk) · [Ride in moonlight](https://dovvnloading.github.io/aesthetic-pixels/?play=1&light=moon)

An endless Pacific break, a longboard, and a lighthouse on the headland. The swell carries you forward. Lean onto a rail to carve across the wave, aim between the buoy flags, then let the board settle beneath you. Miss a pair and the streak resets. The wave keeps going.

![Daylight gameplay at Plover Point. The rider leans into a turn and passes a pair of flagged buoys.](docs/media/plover-point.gif)

## Pick a line

Choose **Female** or **Male** on shore. Your browser remembers your surfer. To switch after a ride, pause and choose **Return to shore**.

Choose **Start surfing** to steer, or **Drift mode** to let the board follow the gates. A steering input takes over from Drift. Under **Surf settings → Surf controls**, you can reverse the break, widen the gates, steady the camera, or hide the steering hints.

| Playing with | How to steer |
| --- | --- |
| Keyboard | Hold **A / D** or **← / →** to carve. Tap for a small correction. |
| Mouse | Hold either side of the water. Drag across the screen to change direction. |
| Touch | Use the two rail buttons, or press and drag on the water. |
| Controller | Use the left stick or D-pad. **A** starts a ride and **Start** pauses it. |

**Esc** opens the pause menu with your distance and best gate streak. **P** freezes the scene so you can frame and save a clean PNG. **M** toggles sound and **H** opens the controls.

## After dark

Switch the time of day to **Moonlight** and watch the water just behind the board. When you cross a patch of plankton, the loaded rail, wake, and breaking crest light up blue-green. A few board lengths later the trail fades back into dark water.

![Moonlit gameplay. A turquoise crest breaks ahead of the rider and a luminous streak follows the board through a turn.](docs/media/moonlight.gif)

## The sound of the break

Enable sound to hear the difference between a distant reef breaking and water hissing against the rail. The soundtrack rotates through four instrumentals, including *Rip Current Relay*, a drum-and-bass and ska-punk track. For a ride with just the coast and the board, open **Surf settings → Sound mixer** and pull **Music** to zero.

![The sound mixer in use. The music and board-effect faders move independently while the master and coastal ambience levels stay fixed.](docs/media/sound-mixer.gif)

**Master** sets the overall level. **Coastal ambience** controls the cove, reef, wind, and distant gulls. **Board effects** controls rail wash and paddle strokes. Changes are audible in the mixer and saved in the browser for the next session.

## Run your own copy

Use Node.js 24 and npm. From the repository root, install dependencies and start the development server.

```sh
npm ci
npm run dev
```

For an offline copy, run `npm run build` and open `dist/index.html` in a WebGL2-capable browser. The artwork, character, fonts, and audio are bundled into that file. You can also download the **Aftertide-Plover-Point** artifact from a successful [verification run](https://github.com/dovvnloading/aesthetic-pixels/actions/workflows/verify.yml).

### Check a change

```sh
npm test
npm run build
npx playwright install chromium
npm run review
npm run review:playability
```

The browser reviews drive the standalone build through its player controls. They cover keyboard and touch steering, controller disconnects, missed gates and recovery, Drift takeover, saved settings, and photo export. Set `CAPTURE_DIR` to direct screenshots and evidence to a folder of your choice.

## Behind Plover Point

The ocean surface, longboard, and articulated rider run in Three.js. The coastal paintings, reef chart, interface illustrations, lettering and instrument artwork were made with GPT Image, the surfer was rigged with Meshy, the music was made in Suno Studio, and the coastal effects were made with ElevenLabs. The original pixel prototype is preserved alongside the current game. [Art and audio notes](docs/art-direction.md) · [Original prototype](prototype/) · [AGPL-3.0 license](LICENSE)
