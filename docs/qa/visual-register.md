# AFTERTIDE — verification notes

## Scope

One authored, replayable surf break with mirrored wave directions. The original prototype and AGPL license are preserved. The game opens directly into play; `?shore=1` opens its optional resting menu.

## Automated checks

`npm test` runs 25 behavior tests covering moving-wave propagation, catch timing, board contact, carving and momentum, kick-out, broken-lip recovery, mirrored breaks, fixed-step consistency at 30/60/144 Hz, finite boundaries, invalid inputs, corrupt preferences, and prototype preservation.

`npm run build` type-checks and builds the production application. [GitHub Actions](https://github.com/dovvnloading/aesthetic-pixels/actions/workflows/verify.yml) repeats the tests and production build in a fresh checkout for every pushed source revision.

`npm run replay` generates `ride-trace.json`: exact inputs, source hashes, state transitions and trajectories. It is simulation evidence, not a gameplay video. The right and mirrored left scripts complete paddle → catch → pop-up → linked turns → kick-out → recovery → float, with identical mirrored outcomes.

## Browser evidence and limits

### Current game redesign

The private deployment serves source revision `bf9fe75d9308b96dbd2a17f0d9d13f2a1b858846`. Its [GitHub Actions run passed](https://github.com/dovvnloading/aesthetic-pixels/actions/runs/46426817378).

- [Default daylight gameplay](captures/game-redesign.jpg): immediate entry on the board, island settlement, jetty, compact HUD, and paddle prompt.
- [Riding view](captures/game-redesign-ride.jpg): the real game frozen at simulation tick 480, showing the standing rider and steer/trim controls.

The redesigned game loaded in connected Chrome without reported console errors or warnings. Opening the game menu and changing the saved light preference to Daylight were exercised. These are actual browser captures of the deployed canvas and interface; no image mockup was substituted for gameplay.

### Earlier interaction checks

Earlier Chrome sessions exercised start, paddling, pause/resume focus, lineup reset, persistent settings, lighting, photo mode and the responsive controls. Actual canvas recordings completed 840 simulation ticks in both directions and returned to float after one ride. The Browser connector cannot download blob URLs and explicitly denied the portable data-URL alternative under its HTTP/HTTPS-only policy. No downloaded video artifact is claimed and no retrieval workaround was attempted.

Still captures other than `game-redesign*.jpg` belong to the previous visual iteration. The current game presentation replaces that title screen, HUD and coast composition. Tests of the surf model are useful behavioral checks; they do not establish artistic quality.

Physical iOS/Android, Safari/Firefox, a physical gamepad, physical audio listening, completed image/video file transfers, long interactive sessions and representative GPU performance have not been certified. The connected browser's irregular remote timing is not a hardware benchmark.
