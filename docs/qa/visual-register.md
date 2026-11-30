# AFTERTIDE — verification register

This branch implements the first authored break in `PLAN.md`. The original prototype remains in `prototype/`. Wider procedural-world milestones and user art approval remain separate from this slice.

## Source checkpoints

| Checkpoint | Verified remote source | Evidence |
| --- | --- | --- |
| Scaffold | `5b31c951cf498038859ec5eaf59bc42f0d800ee7` | Original preserved; TypeScript/Vite build and CI passed. |
| Integrated game | `713d041a02311854d3c7e5c5d2fb8b5222b8e1e6` | 25 tests passed; [GitHub CI](https://github.com/dovvnloading/aesthetic-pixels/actions/runs/46413139787) passed; private build deployed and opened in Chrome. |
| Visual refinement | `001399ddb3275452957cd378007401beee9dad3b` | [GitHub CI](https://github.com/dovvnloading/aesthetic-pixels/actions/runs/46416518564) passed; desktop, portrait and landscape captures reviewed. |

## Environment and limitations

Node 24.22.3, TypeScript 5.8.3, Vite 6.3.5, Three.js 0.180.0. Connected Chrome with WebGL 2. Initial viewport 1786×854; refinement review at 1786×910, portrait 390×844 and landscape 844×390. Physical GPU/browser version was not identified, so captured frame times are diagnostic samples, not hardware performance certification. The connected browser advanced inconsistently between remote interactions; these recordings are not a reliable wall-clock performance benchmark.

The managed local preview relay was unavailable. A source-synchronized private review build was inspected at its real HTTPS URL instead. No replacement local server or unsupported browser path was used.

Safari, Firefox, physical iOS/Android, a physical gamepad, representative GPU benchmarks, and the production plan's extended endurance matrix remain untested.

## Automated evidence

25 tests cover prototype/license preservation; corrupt/versioned settings; moving waves; float/paddle energy bounds; catch alignment and timing; pop-up; carving, elevation and momentum; kick-out; broken-lip recovery; board contact; mirrored breaks; assistance; finite boundaries; invalid inputs; and identical 30/60/144 Hz simulation schedules.

`npm run replay` regenerates `ride-trace.json`. This artifact contains source hashes, exact controls, state transitions and trajectories, and explicitly identifies itself as simulation evidence rather than a video.

| Scenario | Measured result |
| --- | --- |
| Right-hand linked turns and exit | Paddle → catch → pop-up → two rail changes → kick-out → recovery → float. Ride 5.0667 s / 28.1301 m; no boundary reached. |
| Mirrored left-hand sequence | Identical outcomes and exactly mirrored positions. |
| Missed shoulder / broken lip | Input-driven loss and gentle recovery without a kick-out or boundary trigger. |

## Actual initial browser observations

The shaders compiled without console errors. Space input produced paddling, Drift activated, photo mode hid the controls and froze the simulation, and the sound button entered and left its active state without errors. Save a postcard completed its canvas export handler. The browser download-event bridge did not return a file path during that test, so the completed transfer was not independently verified then.

On `001399d`, the normal Enter the water flow started a fresh session. Escape opened the pause dialog; Back to the water restored canvas focus. Return to the lineup reset the session position, and a held Space input changed the heading to the paddling state. The host's edit toolbar intercepted the bottom-right pause button, which prompted the dock clearance adjustment in the next checkpoint.

The live right-hand recording ran through all 840 ticks, completed one ride, recovered and returned to float. MediaRecorder produced a 1.6 MB file. The connected Browser tool explicitly reported that blob downloads are unsupported, so that first file was not retrieved; no downloadable video artifact is claimed for this checkpoint. A bounded portable data-URL export is included in the next checkpoint for compatibility testing.

## Captured art studies

The initial captures below correspond to `713d041`. Same authored break, seed 719, tick 420, 57-degree camera and default zoom at 1786×854. Study A has the intro overlay; B/C have the photo viewfinder. These are actual gameplay captures, not mockups.

- `captures/study-a-before.jpg` — chosen luminous tropical palette.
- `captures/study-b-before.jpg` — deep jade/indigo comparison.
- `captures/study-c-before.jpg` — muted warm coastal comparison.
- `captures/initial-intro.jpg` — live intro after its original following camera drifted offshore.
- `captures/mobile-before.jpg` — portrait 390×844 at tick 420.
- `captures/ride-before.jpg` — tick 480, 55-degree camera, zoom 1.2.

Selection rationale is in `../art-direction.md`. No quality scores or user sign-off are invented.

Refinement captures correspond to `001399d`, camera 55 degrees, default zoom and study A:

- `captures/intro-review.jpg` — desktop introduction at tick 420, 1786×910.
- `captures/ride-review.jpg` — standing ride at tick 480 with lab diagnostics.
- `captures/mobile-review.jpg` — portrait introduction at tick 420, 390×844.
- `captures/landscape-review.jpg` — compact landscape introduction, 844×390.
- `captures/moving-ride-review.jpg` — actual right-hand replay in motion around 5.7 simulation seconds.
- `captures/recovery-review.jpg` — same recording during recovery around 11.4 simulation seconds.

The title grouping and fixed desktop framing are resolved in these captures. Review still found an ambiguous rider silhouette and missing shoreline in portrait intro; both are addressed by the following focused art pass.

## Defect register

| ID | Severity | Evidence / reproduction | Correction | Verification |
| --- | --- | --- | --- | --- |
| BASE-01 | Major | Original flat-water boost | Shared moving wave field and board dynamics | Automated energy/catch/state tests and replay pass |
| BASE-02 | Major | Original surfer icon | Articulated 3D surfer with state-driven poses | Implemented; silhouette review below |
| VIS-01 | Major | `initial-intro.jpg`; three-line title overlaps footer | Fixed first-line grouping, wider container, restrained sizing | Desktop, portrait and landscape refinement captures pass |
| VIS-02 | Major | Wait in initial intro; coast leaves frame | Fixed intro composition and short slow attract loop | Desktop refinement capture passes; portrait shoreline follow-up pending |
| VIS-03 | Major | `ride-before.jpg`; rider merges into board | Stronger upright pose, navy shirt, larger silhouette | Recapture pending |
| VIS-04 | Moderate | Flat coast and detached water speckles | Eroded meadow, shrub/grass clusters, reef and contour ripple fields | Recapture pending |
| UX-01 | Major | Resume from button then steer | Restore canvas focus; pointer dock actions release focus | Back to the water returns focus to canvas; Space paddles |
| UX-02 | Major | Nested lineup button ignores pointer | Explicit pointer events on the button | Pause-menu lineup reset and subsequent paddling verified |
| UX-03 | Moderate | Drift recovery immediately re-enters paddle | Return after the recovery interval | Source repaired; replay regression pending |
| UX-04 | Moderate | Intro statistics leak into new session | Fresh simulation on entering water | Source repaired |
| UX-05 | Moderate | Touch label update removes icon | Update child spans; vertical drag trims; keyboard-held controls | Source repaired; viewport check pending |
| CAP-01 | Moderate | Paused spray animation | Use simulation-time delta for particles | Source repaired; frozen capture review pending |
| CAP-02 | Moderate | Start lab replay from photo mode | Leave photo mode, clean-capture state and active dialog before replay | Source repaired; type check passes |
| UX-06 | Major | Hosting toolbar overlaps pause/settings in lower-right corner | Reserve 72 px clearance for game and photo controls | Source repaired; deployed pointer regression pending |

## Current release status

Reviewable single-break implementation. Full cross-browser/device QA, representative GPU performance, long physical playtesting and procedural-world endurance are outstanding. User art/surf-feel approval is separate from this internal review.
