# [![Aftertide — an endless Pacific surfing game](docs/media/aftertide-cover.jpg)](https://dovvnloading.github.io/aesthetic-pixels/)

<p align="center"><strong>A longboard, two red flags, and all afternoon.</strong><br>
Surf an endless Pacific point break in your browser.</p>

<p align="center">
  <a href="https://dovvnloading.github.io/aesthetic-pixels/"><img src="src/art/interface/wave.webp" width="24" alt=""> <strong>Play Aftertide</strong></a>
  &nbsp; · &nbsp;
  <a href="https://dovvnloading.github.io/aesthetic-pixels/?drift=1&amp;light=dusk"><img src="src/art/interface/drift.webp" width="22" alt=""> Drift at sunset</a>
</p>

## <img src="src/art/interface/flag.webp" width="34" alt=""> Thread the flags

The first pair of buoys sits just off the lighthouse. Hold your line through the gap, then lean onto the other rail as the next pair comes into view. Each clean pass adds to your streak. A miss resets the count and the swell carries you on.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/plover-point.jpg">
  <img src="docs/media/plover-point.gif" width="100%" alt="A surfer in a red rashguard leans across the sunlit wave, passes between two flagged buoys and banks back up the face.">
</picture>

Choose your surfer on shore. In **Surf settings**, you can switch the break from right to left, widen the gates or steady the camera. Choose **Drift mode** to let the board find its own way through the flags. Your first steering input takes over.

## <img src="src/art/interface/moon.webp" width="30" alt=""> Stay past sundown

In moonlight, watch the water just behind the tail. Where the rail cuts through a patch of plankton, the wake lights up electric blue. A few board lengths later you're back in silver water. [Ride Plover Point by moonlight →](https://dovvnloading.github.io/aesthetic-pixels/?play=1&light=moon)

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/moonlight.jpg">
  <img src="docs/media/moonlight.gif" width="100%" alt="On the left-hand break, a surfer in a yellow jersey crosses a luminous blue crest. The lighthouse shines across the water.">
</picture>

## <img src="src/art/interface/music.webp" width="26" alt=""> On the stereo

Four instrumentals rotate on the water, from the garage guitar of *Outside Line* to the electric cumbia of *Cambio de Mano*. Turn **Audio** on, then ease the **Music** fader down until you can pick out the distant reef break behind the hiss of your rail.

[Outside Line (MP3)](src/audio/assets/outside-line.mp3) · [Rip Current Relay (MP3)](src/audio/assets/rip-current-relay.mp3) · [Cut the Engine (MP3)](src/audio/assets/cut-the-engine.mp3) · [Cambio de Mano (MP3)](src/audio/assets/cambio-de-mano.mp3)

## <img src="src/art/interface/help.webp" width="30" alt=""> Your first ride

| Playing with | How to steer |
| --- | --- |
| **Keyboard** | Hold <kbd>A</kbd> / <kbd>D</kbd> or <kbd>←</kbd> / <kbd>→</kbd> to carve. Tap to nudge the board. |
| **Mouse** | Press and hold on either side of the water. Drag across the screen to change rails. |
| **Touch** | Use the two rail buttons or press and drag on the water. |
| **Controller** | Steer with the left stick or D-pad. **A** starts a ride and **Start** pauses it. |

Hold <kbd>Space</kbd>, the **Nose ride** button or the controller’s right trigger to cross-step toward the nose. A steady line on the green face supports a hang five. When the nose dips and the water gets louder, release to step back onto the tail and regain your turn.

<kbd>Esc</kbd> pauses the ride and shows your distance and best gate streak. <kbd>M</kbd> toggles sound. <kbd>H</kbd> brings up the controls.

### <img src="src/art/interface/photo.webp" width="28" alt=""> Take a postcard home

Press <kbd>P</kbd> mid-carve to freeze the spray. Adjust the lens, then choose **Save photo** to keep a clean PNG of the ride.

---

<details>
<summary><strong>Run locally, play offline or check a change</strong></summary>

Use Node.js 24 and npm. From the repository root, start the development server and open the local URL it prints.

```sh
npm ci
npm run dev
```

For an offline copy, run `npm run build` and open `dist/index.html` in a WebGL2-capable browser. The game art, models, fonts and soundtrack travel with the HTML file. A successful [verification run](https://github.com/dovvnloading/aesthetic-pixels/actions/workflows/verify.yml) also publishes the **Aftertide-Plover-Point** download.

To check a change locally, run the simulation tests, build the game and drive the standalone build through its player controls.

```sh
npm test
npm run build
npx playwright install chromium
npm run review
npm run review:playability
```

Set `CAPTURE_DIR` to choose where the browser reviews save their evidence.

</details>

<details>
<summary><strong>Art, sound and credits</strong></summary>

Three.js renders the moving water, longboard and articulated surfers. The team used GPT Image for the coastal paintings and printed interface art, Meshy for the surfer rigs, Suno Studio for the four instrumentals and ElevenLabs for the coastal sound effects. [Art and audio notes](docs/art-direction.md) · [Original pixel prototype](prototype/) · [AGPL-3.0 license](LICENSE)

</details>
