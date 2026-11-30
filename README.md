# AFTERTIDE

A small surfing game around a handcrafted island. Open it and you're already on the water.

**[Play AFTERTIDE](https://aftertide-coastal-surf.lagging.chatgpt.site)** · [Rebuild branch](https://github.com/dovvnloading/aesthetic-pixels/tree/feat/aftertide-cozy-rebuild)

![Daylight gameplay beside the surf hut and timber jetty](docs/qa/captures/game-redesign.jpg)

This rebuild replaces the original flat-water Canvas prototype with a Three.js world and a fixed-step surfing simulation. The original remains intact in `prototype/`. The repository's AGPL-3.0 license is preserved.

## Play

Hold **Space** to paddle toward the incoming swell. Your surfer catches it and stands up; steer along the face and carve between the crest and trough. Press **R** for the next wave. **Drift** follows the swell automatically. The hosted review build is private to its owner.

| Control | Action |
| --- | --- |
| Space / W / Up | Paddle |
| A / D or Left / Right | Steer and carve |
| W / S while riding | Climb or descend the wave face |
| S while paddling | Face seaward for a paddle-out |
| E | Kick out |
| R | Return to the lineup |
| Escape | Pause / close a menu |
| P | Photo mode |
| M | Toggle ocean sound |
| H | Surf guide |

On a touch screen, use the steering and Paddle buttons, or drag the ocean horizontally to steer and vertically to trim. **Drift** follows the swell and returns gently after each ride. Gamepads support the left stick, primary button to paddle, and secondary button to exit; physical gamepad testing is not yet recorded.

The game menu offers Daylight, Sunset, and Moonlight. Photo mode freezes the simulation, hides the interface, and saves the actual rendered scene as a PNG. Audio starts only after a user interaction. Comfort settings are saved locally and recover safely from unavailable or corrupt browser storage.

## Develop

Requires Node **24 LTS** and npm. The lockfile pins the dependency graph.

```sh
npm ci
npm run dev
```

Open the URL Vite reports. For a production build:

```sh
npm run check
npm test
npm run replay
npm run build
npm run preview
```

`npm run replay` regenerates the deterministic right-hand, left-hand, and missed-shoulder trajectories in `docs/qa/ride-trace.json`. GitHub Actions runs the test suite and production build on pushes and pull requests.

## Architecture

- `src/sim/`: fixed 60 Hz board dynamics, wave-relative state transitions, and shared CPU/GPU wave definitions.
- `src/render/`: original coast, articulated rider, surface-aligned board, bounded spray, three lighting palettes, and integer-scaled pixel rendering.
- `src/audio/`: locally synthesized stereo surf, shore wash, wind, quiet gulls, and sparse warm tones.
- `src/main.ts`: input, fixed-step scheduling, interpolation, menus, pause, comfort preferences, touch controls, and photography.
- `tests/`: deterministic surf behavior, display-rate independence, bounded recovery, and corrupted-save recovery.
- `docs/qa/`: source-linked visual captures, replay evidence, and the verification register.

The ocean's displaced geometry and board use the same analytic wave field. This is a forgiving, stylized surfing model rather than a fluid solver. The wave supplies ride energy; holding Paddle on flat water cannot create a powered ride.

## Review and captures

The default experience contains one replayable authored break with mirrored surfing directions. The repository's wider procedural-world milestones remain separate from this slice. See [the QA register](docs/qa/visual-register.md) for observed results, visual revisions, and untested platforms.

The gameplay captures above and in the QA register were taken from the deployed game at source revision `bf9fe75d9308b96dbd2a17f0d9d13f2a1b858846`.

Deterministic browser views use query parameters, for example:

```text
?tick=0&study=a&light=day
?tick=480&camera=38&zoom=1
?tick=420&clean=1&light=moon
?shore=1
?lab=1
```

`tick` freezes the fixed simulation at that tick. `study=a|b|c` compares the same scene under three daylight art directions. `clean=1` hides the interface. The development lab reports runtime state and supports reproducible ride recordings from the real canvas. Recording creates an ordinary browser download; files up to 8 MB also receive a portable data-URL link. No recording is uploaded automatically.

## Credits and license

World geometry, surfer animation, shaders, interface iconography, and procedural audio were authored for AFTERTIDE. Fredoka and Nunito are bundled through Fontsource under their SIL Open Font Licenses. Three.js, Vite, TypeScript, and their dependencies retain their respective licenses. No stock illustrations or image mockups are used as gameplay.

AFTERTIDE is licensed under [AGPL-3.0](LICENSE). The settings panel links to the complete source.
