# AFTERTIDE — Production reboot

**Status:** specification, not a finished game. **Source of truth:** this repository. **Priority:** real surfing, extraordinary visual identity, endless calm exploration, reliable delivery. The current Canvas 2D reconstruction is a disposable reference, not the production rendering architecture.

## Binding execution order — supersedes conflicting milestone descriptions below

This revision makes the production plan a **surf-first, art-gated rebuild**, not a feature expansion of the reconstructed Canvas prototype. The prototype remains in git history. No implementation or deployment is authorized by this documentation change alone.

| Gate | Deliverable | Proof before proceeding |
| --- | --- | --- |
| G0: repository | Reproducible TypeScript/Vite scaffold, locked dependencies, CI, documented run/test/capture commands | Remote branch and exact commit verified before substantial development; clean remote checkout builds |
| G1: surf and art laboratory | One authored reef break, actual moving wave face, readable 3D rider/board; three competing in-engine style studies at the same daylight seed and camera | Actual screenshots and full-motion clips; compare camera, pixel density and palette; choose one cohesive direction; demonstrate board contact and initial catch |
| G2: polished vertical slice | Genuine paddle/catch/pop-up/trim/carve/kick-out/recovery, final daylight art, convincing foam and camera | Recorded complete rides in both directions, touch/keyboard play, matched before/after captures, deterministic tests; every core scorecard category ≥3/4; no major defects |
| G3: endless world | Seeded terrain/bathymetry, coherent break types, bounded streaming | Repeatable generation, continuous region transitions, diverse actual captures and endurance tests |
| G4: atmosphere and release | Independently art-directed dusk/night, ambience, minimal UI, photo mode and accessibility | Full visual matrix, real device/browser evidence, performance metrics, CI, verified remote source and handoff |

G1–G2 are the next implementation scope; no journals, cosmetics, extra biomes, feature sprawl or release claims before the slice passes review. Daylight is the art baseline; sunset and night are later adaptations, not competing production styles. All earlier scorecards and QA details remain supporting requirements; this table resolves any overlap in sequence or terminology.

**Hard rejection criteria:** the board travels indefinitely on flat water under a boost key; the surfer is a blob or static icon; the wave is a scrolling texture rather than a moving face; foam does not follow the breaking crest; terrain repeats simple shapes; pixel scale flickers; the camera obscures the rider's line; screenshots are mockups rather than actual gameplay; source is missing from the remote; or visual claims lack reviewed evidence.

**Time and delivery discipline:** work in short, measurable iterations. Every implementation iteration must leave a remotely verified commit or a documented blocker, and report concrete changes and evidence rather than elapsed effort. If a preview or test tool fails, record the failure and use an available alternative; do not repeatedly run a nonfunctional check or claim a passed gate. Never use an ephemeral deployment as the only copy of source. Do not claim completion until the agreed acceptance evidence is available.

## 0. Reboot mandate — prove the experience before building the world

The existing prototype is a reference only, not a visual or gameplay baseline. A complete feature checklist cannot compensate for unattractive water, an unreadable surfer, or a ride that behaves like a boat. The next build must earn its scope through a playable, screenshot-reviewed vertical slice. Aim for exceptional commercial-game art direction without claiming AAA production quality or using feature count as evidence.

### The first thirty seconds

The initial playable frame is a carefully composed coastal break: a diagonal swell approaching a reef, transparent blue-green shallows, dark depth beyond the shoulder, white foam following the breaking lip, and a clearly recognizable surfer waiting on a board. The camera is already in the world, not behind a dashboard. The player can paddle toward a suitable swell, catch it, see the rider stand, descend the wave face and turn along the shoulder. The ride carries momentum; a turn produces rail spray, not an arbitrary particle effect. On exit, the camera settles and the sea remains alive. No forced tutorial modal, progress bar, score, or advertising interrupts this sequence.

### Art direction lock

Produce three original competing style studies **in the running renderer** before selecting the production look. Use the same authored break, rider pose, camera and lighting so comparisons are meaningful:

| Study | Direction | What to judge |
|---|---|---|
| A | Luminous tropical water, deep teal, pale mint foam, sunlit sandstone, restrained pixel clusters | Color hierarchy, transparent shallows, clean surf silhouette |
| B | Rich indigo ocean, jade reef, warm sunlit headland, more dramatic wave geometry | Dimensional wave face, motion readability, contrast without muddy shadows |
| C | Golden-hour coastal painting, peach highlights, violet depths, limited warm accents | Atmospheric depth, coherent light, rider readability without excessive bloom |

Select a single winner using actual captures and a short ride. Do not combine every attractive element into an inconsistent style. Use original meshes, textures and shaders; document any external asset licenses. Keep final palette values and pixel density in versioned art-direction configuration.

**Scene construction:** one designed reef/point break with an asymmetric shoreline, offshore channel, angled crest, distinct wave shoulder, small land silhouette, and deliberate negative space. Establish a foreground/midground/background value hierarchy. Use the shoreline and wave diagonals to guide attention toward the rider, not a centered circular island. Avoid evenly tiled scenery or scenery covering the line of travel. The rider, board, shadow, wave face and foam must read as separate forms even on a small screen. The standing rider needs an unmistakable human silhouette, asymmetrical surfing stance, bent knees, extended arms and coherent board alignment.

**Water:** express swell direction through geometry and lighting, not wallpaper stripes. Distinguish the smooth unbroken face, luminous curling lip, advancing whitewater, dissipating foam and glassy channel. Foamy water has connected clusters and irregular negative space; foam follows breaking events and advects with the wave. Underwater reef shapes and depth affect the water palette; no detached glowing outlines or uniform noise. Keep the horizonless camera composition calm, with a limited number of strong highlights. Day, dusk and night require independently tuned contrast and lighting, not color-filter presets.

**Camera and pixels:** compare near-overhead and oblique views (approximately 55, 65 and 75 degrees below horizontal) at two zoom levels. Pick the view in which the surfer and actual wave slope are both clearest. Evaluate at 1920×1080 and 390×844 before locking camera. Use an integer-scaled world raster where practical, a crisp native-resolution HUD, stable pixel alignment, and non-jarring camera damping. A pixelated image is not automatically pixel art. Favor designed shapes, clusters and controlled edges over indiscriminate quantization.

### Surf lab: measurable behavior

Implement one known break and expose deterministic scenarios before introducing endless generation. Treat these as initial tuning hypotheses, not measured or verified real-world performance:

- A suitable swell approaches, steepens and breaks progressively along a shoulder. The crest, face and whitewater share the same simulation coordinates.
- From floating, the player paddles and aligns; catch assistance may widen the valid window but must not teleport the board or catch flat water. Pop-up follows an actual catch.
- The wave transports the board; steering changes the line across the face. A descent accelerates, a climb trades speed for elevation, a rail turn changes heading without instant velocity reversal. The rider can trim, carve and kick out. Missing a wave is safe and recovery is gentle.
- The board remains in contact with the sampled surface; the rider pose communicates the current state and banking direction. Spray origin follows the rail and lip. Whitewater dissipates and slows the rider.
- Replay the same input stream at different display frame rates. Compare state sequence, board path and speed within defined simulation tolerances. Record a complete uninterrupted ride including catch, two direction changes, exit and recovery.
- Before further expansion, tune using actual play, not just automated tests. Log input latency, catch success, ride duration, failures and usability observations; establish measured baselines before setting final targets.

### Visual QA workflow and release veto

Each iteration must include **capture → inspect → defect log → correction → recapture**. Screenshot existence alone is not a visual review. Use fixed seeds and camera setups for comparison; also inspect live motion. Place evidence under a versioned QA record or CI artifact linked to the exact remote commit.

| Gate | Required evidence | Automatic rejection |
|---|---|---|
| V0: art studies | Three in-engine style frames, palette and camera comparison, one winner with rationale | Mockups substituted for gameplay; no readable rider or wave |
| V1: surf feel | Continuous clip from paddle to ride to exit, debug trace, fixed-seed replay | Boat-like movement, detached rider, artificial catch, steering unrelated to wave |
| V2: visual slice | Matched before/after captures for midday, dusk and night; desktop and phone; reviewer defect log | Repeating stripes, incoherent foam, flat or muddy water, generic UI, poor silhouette, severe shimmer |
| V3: procedural expansion | Seeded coast/reef/region captures, continuous crossing clip, streaming/resource measurements | Obvious chunk boundaries, repeated circular islands, abrupt palette changes, inaccessible breaks |
| V4: release candidate | Full QA matrix, actual browser/device tests, CI and verified remote commit | Any unresolved major visual or gameplay defect, unverified source delivery, missing evidence |

For V0–V2, assess each dimension on a 0–4 rubric: 0 absent/broken; 1 major defects; 2 functional prototype; 3 coherent and polished; 4 distinctive, consistently excellent. Dimensions: wave shape and depth, coherent foam, recognizable rider and board, surf behavior, composition, palette and light, intentional pixel art, animation/camera, minimal interface, and mobile readability. Require every dimension at least 3 and no critical/major defects before procedural expansion. Record evidence and rationale rather than inventing scores. User review is a separate approval step; internal review is not user sign-off.

### Delivery discipline

Before any lengthy implementation, verify that a remote branch accepts writes. Push the smallest runnable slice first and confirm its exact SHA on GitHub. Preserve the current prototype and license. Keep each visual/physics iteration in a traceable commit, and verify remote state after each write. If browser capture, builds, repository access or runtime access is missing, mark the associated gate **blocked** and do not claim completion. No private preview substitutes for source code. Do not broaden scope while a core gate remains failed.

The next authorized implementation should stop at the first reviewable surf-lab and art-direction gate, rather than prematurely expanding into a full game. A plan-only revision does not authorize restarting development.

## 1. Creative direction and non-negotiables

Create an original, top-down/oblique pixel-3D surfing game that feels like a living coastal painting. The water is the protagonist. The player reads swells, catches a moving wave, trims across its face, carves, climbs toward the lip, drops back down and exits naturally. Paddling and floating between rides should also feel peaceful. No compulsory objectives, combat, timers, survival meters, grind, or intrusive scores. No generic dashboard aesthetic.

Visual benchmark: a polished premium indie game with high-end art direction, not an unsupported AAA quality claim. Develop original style frames based on coastal aerial photography, surf illustration, carefully clustered pixel art and painterly lighting. Study actual surfing for posture and wave behavior. Do not copy protected assets. Establish a distinct color script, world scale, character proportions, foam vocabulary and consistent pixel grid before expanding content.

**Reject immediately:** repeating sine stripes as the ocean, circular islands, boat-like automatic movement, blobs for a surfer, random visual noise, blurry upscaling, disconnected foam, generic glass cards, ugly placeholder assets in release screenshots, and claiming quality based on feature count.

## 2. Actual surfing simulation

Use a fixed 60 Hz simulation with interpolation for rendering. Express positions and speeds in world meters and seconds. Keep world, camera and screen coordinates separate.

- Model directional swell groups with wavelength, period, amplitude, phase and travel direction. Use a smooth height field for open water and a separate breaking-wave model for shore and reef breaks. Sample height, normal, local water velocity and the wave-face tangent.
- Generate bathymetry that refracts and shoals swells, then triggers breaking as wave height approaches local depth. Model a traveling peak, shoulder, crest, face, lip, pocket and dissipating whitewater. Prioritize visually legible, stable wave behavior over expensive fluid simulation.
- Implement states: float, paddle, approach, catch, pop-up, ride, kick-out, gentle wipeout and recovery. Catching requires aligning with a suitable moving swell and matching speed within a generous window. Optional auto-catch assistance preserves cozy accessibility.
- During rides, project velocity onto the wave face. Gravity down the slope, rail direction, wave advection, drag and controllable pump impulses produce acceleration. No unlimited speed boost. Use lean, yaw and smooth rail engagement; preserve momentum through turns. Climbing the face trades speed for height, descending restores speed. Whitewater reduces speed; a successful kick-out returns to floating.
- Give riders readable crouch, lean, extension, paddle and recovery animations. Board pitch/roll follows surface and rider weight; contact shadows and spray follow actual board position and rail forces.
- Inputs: keyboard and gamepad, touch drag/virtual analog with dead zone. Separate paddle/trim/pump from steering. Tune camera look-ahead, turn acceleration and assistance for readability. Support reduced-motion, configurable sensitivity and a relaxed auto-ride mode.
- Instrument state transitions, slope, velocity, wave-relative speed, contact and frame time in a development-only overlay. Add deterministic tests for catch eligibility, state transitions, energy bounds, steering response, recovery, timestep independence and seeded replay.

**First gameplay gate:** a playable single-break sandbox. A player must visibly catch a moving crest, travel along its face, change line and speed, then exit. Record a continuous ride from paddle to recovery. If it looks or feels like a boat, fix the model before adding world features.

## 3. Ocean rendering and art pipeline

Use TypeScript + Vite + Three.js/WebGL2 with a custom rendering pipeline. Keep React, if used, confined to overlays; do not rerender UI every game tick. Preserve an accessible unsupported-GPU state rather than silently substituting a lower-quality game.

- Camera: near-top-down orthographic, explore 50–65 degrees downward. Keep rider and upcoming wave simultaneously visible. Use slow damped follow and modest directional look-ahead. Select angle and zoom using real style captures.
- Render opaque water with layered depth color, bathymetric attenuation, restrained surface normals, Fresnel reflectance, stylized directional specular highlights, shallows/caustics, deep-water gradients and wave-linked foam. The actual wave displacement drives shading and rider contact. Avoid unrelated screen-space texture sliding over the wave geometry.
- Breaking crests need a recognizable bright lip, readable steep face, dark trough, asymmetric shoulder and foam rolling behind the advancing break. Generate coherent foam fields in world space; advect, stretch and fade them with flow. Spawn small localized spray particles at breaking lips and engaged rails. No evenly distributed confetti.
- Render the world to a controlled low-resolution target, then upscale with nearest sampling and integer scaling where possible. Test a range of base pixel densities; choose one that retains expressive silhouettes on mobile and large displays. Quantize shading selectively, use stable world-space dither where appropriate, and control temporal shimmer. Render text/UI at native resolution.
- Use palette families rather than global hue filters: clear midday turquoise and blue, warm sunlit shallows, peach/violet dusk, silver moonlit waters, foggy morning and subdued storm light. Establish consistent luminance separation between surfer, crest, reef and shoreline. Transition lighting gradually; keep night playable.
- Create original low-poly/pixel-compatible surfer, board, palms, rocks, reefs, coastal trees, birds and marine life with strong silhouettes. Use intentional highlights and contact shadows. Avoid asset-library collage. Establish art specs for dimensions, pixel scale, material response and animation.
- Postprocessing: subtle atmospheric scattering, limited bloom on bright highlights, optional vignette, restrained color grading. No heavy chromatic aberration, smeared DOF, aggressive film grain or effects masking poor underlying art.

### Visual development deliverables

Commit reference notes and original style studies, a palette sheet, surfer silhouette tests, wave cross-section/foam diagrams, and matched-angle captures. Choose one coherent visual direction instead of mixing unrelated aesthetics. Compare a clear midday ride, sunset ride and night ride at the same composition. Review at native screen size and pixel zoom. Lock the core ocean, character and camera before generating multiple biomes.

## 4. Endless procedural world

- Deterministic seeded generator: world coordinates, integer hash, hierarchical regions and spatially stable chunks. Stream a bounded ring ahead of the rider, recycle behind, and rebase local rendering coordinates to prevent floating-point drift. Use one shared environmental field for wave orientation, bathymetry, shore contours and color.
- Coastlines: irregular headlands, coves, beaches, reef shelves, rock outcrops, sandbars, channels and island chains. Build layered contours from correlated noise, erosion-inspired shaping and constraints; derive beach width from slope. Prevent harsh chunk seams, perfect circles, evenly spaced decorations and abrupt shore color boundaries.
- Curate region grammar: sheltered lagoon, tropical reef, rugged point break, temperate coastal forest, open-ocean swells and moonlit shoals. Treat regions as combinations of geography, wave behavior, color and ecology, not simply palette swaps. Blend transitions over distance.
- Place vegetation by terrain suitability with clustered distributions, minimum spacing and canopy variation. Place wildlife in plausible habitat, animate in groups where appropriate, and avoid crossing land. Keep moments rare enough to feel special.
- Ensure a recurring supply of catchable waves and safe exit routes. Never strand the player in dead water or an impassable generated coastline. Build seeded regression cases for difficult terrain, region transitions and long trips.
- Persist seed, preferences, unlocked cosmetic boards and optional discovery journal locally. Save versioned records and recover from invalid data. Do not require an account or backend for the core game.

## 5. Sound, interface and comfort

Compose layered generative sea ambience: swell rhythm, shore break, wind, occasional distant birds, board hiss and dynamically filtered surf spray. Mix based on ride state and environmental proximity; avoid harsh loops and clipping. Audio begins only after user interaction, with mute and volume controls.

Use restrained editorial typography, original iconography and a minimal contextual HUD. The ocean fills the screen; controls should fade when not needed. Introduce a short interactive surf tutorial rather than a wall of instructions. Pause, settings and photo mode must work from keyboard and touch. Photo mode hides overlays, allows safe camera adjustments, exports a clean image and restores the prior play state. Respect reduced motion, keyboard navigation, focus visibility, safe areas, contrast, and comfortable touch targets. No unnecessary menu layers.

## 6. Implementation architecture

Suggested structure (adapt only with documented rationale):

- src/sim/: fixed-step clock, wave field, break model, rider/board dynamics, input, camera, replay.
- src/render/: renderer, pixel pipeline, ocean meshes and shaders, foam, lighting, character, effects.
- src/world/: seed, bathymetry, terrain generation, region rules, chunk lifecycle, placement.
- src/audio/: ambient mixer and event-driven surf audio.
- src/ui/: launch, tutorial, settings, minimal HUD, photo and optional journal.
- tests/: physics, deterministic generation, input, persistence, regression seeds and browser smoke tests.
- docs/: art bible, performance budget, architecture decisions, QA matrix, screenshots and evidence.

Separate simulation, generation and GPU resources so each is testable. Use a lockfile, strict TypeScript, linting, automated tests, production build and GitHub Actions. Preserve the repository's AGPL-3.0 license and document asset provenance.

## 7. Milestones and hard gates

| Stage | Deliverable | Exit condition |
|---|---|---|
| 0. Foundation | Preserve baseline, scaffold reproducible project, CI, art bible, style studies | Fresh checkout builds; first branch and commits verified remotely |
| 1. Surf lab | Single authored break, physically meaningful riding, rider and camera | Recorded paddle/catch/carve/exit; controls evaluated; no boat-like movement |
| 2. Visual vertical slice | One exceptional coastal scene, production ocean, foam, character, lighting and UI | Manual screenshot review across three lighting states and two form factors; fix defects before expansion |
| 3. Procedural expansion | Streamed regions, coastline/bathymetry, wildlife, coherent weather | Seeded regression tests, seam review, wave accessibility and bounded resources |
| 4. Cozy finish | Audio, onboarding, relaxed assist, photo mode, settings, persistence | Complete input and accessibility smoke checks; clean onboarding and restart |
| 5. Release candidate | Tuned rendering, performance, endurance, visual QA, docs | All mandatory QA evidence, CI and repository verification; unresolved blockers listed |

Do not jump to Stage 3 because it is easier to add biomes than to perfect Stage 2. Keep each gate reviewable and reversible. If a gate fails, iterate at that gate; do not hide deficiencies behind more features. The user may explicitly revise scope or approve a lower gate, but record that decision.

## 8. Visual QA: mandatory evidence, not assertion

Capture actual running builds, never generated mockups presented as gameplay. Each capture must record commit, seed, location/time, camera, resolution and quality preset. Keep matched before/after views; attach actual PNGs or stable artifact links to the PR. Verify visual issues at full size, not thumbnails alone.

Minimum matrix:
- Desktop 1920x1080 and 2560x1440; smaller laptop 1366x768; portrait 390x844 and landscape 844x390.
- Midday, dusk, moonlight; clear and rough water; close reef, point break, open water and region boundary.
- Float, catch, pop-up, trim, hard carve, lip approach, kick-out, wipeout/recovery.
- Fresh launch, tutorial, play, pause, settings, photo, resume, resize and reload.
- Fixed-seed snapshots at known simulation ticks, plus short motion recordings: a full ride, camera follow, wave crest movement, foam decay, region crossing and lighting transition.

Review composition, wave readability, rider silhouette and board contact, palette harmony, pixel consistency, terrain transitions, water repetition, occlusion, screen edge/UI overlap, particle density, camera jitter, aliasing and temporal shimmer. Log defects with capture, seed, severity, expected behavior, owner/next action and retest evidence. Fix all critical and major visual/gameplay defects before release. Use screenshot diffs as regression aids, not substitutes for art judgment. Establish approved golden images only after human review.

### Performance and functional verification

Targets, not claims: 60 fps on a representative desktop at the default preset and a playable 30 fps fallback on a representative mobile device; report device, browser, actual median and p95 frame times. Adaptive internal resolution and particle/shadow budgets must preserve the art style. Record draw calls, GPU timing if available, resource counts, memory growth and chunk residency. Run a 30-minute streamed session, repeated region crossings, and repeated pause/resume and photo exports; investigate increasing memory/resource counts. Handle WebGL context loss, hidden tabs, orientation changes, audio denial and unsupported hardware gracefully. Test Chromium, Firefox, Safari and mobile where available; explicitly mark untested platforms. Never label inferred mobile compatibility as tested.

## 9. Repository delivery — mandatory

The previous private preview did not establish a reproducible repository delivery. Prevent recurrence:

1. Inspect remote main, preserve existing files/history, and start a named implementation branch (e.g. feat/production-reboot). Do not overwrite history or delete the prototype without a reviewable replacement.
2. Commit scaffolding early, push immediately, and verify the remote commit and branch. Commit every cohesive milestone; push after each gate rather than at the end.
3. Keep source, lockfile, configuration, original assets/provenance, tests, documentation and reproducible run/build instructions in GitHub. Do not commit node_modules, credentials or transient caches.
4. Run checks from a fresh checkout of the remote branch. Publish CI results and capture visual evidence tied to that exact commit. A private workspace, deployment bundle or live URL alone is never completion.
5. Open a PR with a scope summary, test commands/results, actual screenshots/recordings, remaining defects and known limitations. Merge only through the agreed review process. Never force-push main.
6. At handoff provide repository/branch/PR/commit links, verified remote SHA, instructions, preview (if available), what was and was not tested. Distinguish a prototype, vertical slice, release candidate and finished release honestly.
7. If repository writes, runtime, browser or deployment tools are unavailable, disclose that immediately. Do not claim a push, visual QA, build or deployment that was not verified. Do not continue consuming substantial time on ephemeral changes that cannot be delivered.

## 10. Definition of done

A fresh checkout builds and runs; the core experience unmistakably resembles surfing; the ocean and rider have a distinctive, coherent visual identity; the world streams deterministically without obvious repetition or seams; movement is calm yet skillful; the interface and audio support immersion; visual and functional gates are documented with real evidence; source and verified commits exist on GitHub; known limitations are explicit.

No feature count, speculative description, private preview or claim of maximal effort substitutes for these conditions.

**Immediate next implementation task:** Stage 0, then the single-break surf lab. No further feature breadth until the surf feel and a genuinely beautiful vertical slice pass their gates.

## 11. Production quality contract — art and gameplay before breadth

The target is a premium, visually distinctive, immediately recognizable surfing experience. High-end presentation is an aspiration, not a certification or a substitute for review. The previous reconstruction is not an approved style reference. Begin with a genuinely new visual direction and retain only demonstrably useful behavior.

### A. Establish the visual target before building more content

Create three original art-direction studies of the **same** surf break and camera composition:
- **Aerial coastal diorama:** luminous turquoise over visible reef structure, sculpted wave faces, tightly controlled pixel clusters, detailed low-poly silhouettes.
- **Painterly Pacific dusk:** warm oblique light, violet-blue troughs, peach highlights, long shadows, cohesive color scripting and restrained atmospheric haze.
- **Moonlit glass:** near-black deep ocean, silver wave lips, cool reflected light and readable shore silhouettes without excessive neon or bloom.

For each study, specify the camera projection, internal render resolution, world meters per pixel at the focal plane, wave height relative to the rider, shadow direction, highlight/foam treatment and palette. Select one consistent art language, then adapt it to lighting variations; do not combine three incompatible visual styles. Distinguish reference art from actual gameplay captures. The approved in-engine vertical slice must reproduce the intended visual language without depending on composited mockups.

Composition requirements: keep the rider in the middle third of the screen under normal play, maintain useful space ahead along the wave, separate the foam band from the board silhouette, and let major shore forms frame rather than crowd the ride. Make depth readable through wave form, bathymetry, occlusion and lighting, not random texture density. Test low internal resolutions at 1x and enlarged nearest-neighbor scale. Compare captures with effects off to confirm that underlying shapes and colors already work.

### B. Design surfing around the moving wave, not an endless runner

Create a canonical right-hand point break and mirrored left-hand break with an authored bathymetry profile. The initial test level has one reliably catchable shoulder, a visible breaking pocket, enough unbroken face for several linked turns, and a calm paddle-out channel.

Implement explicit wave-relative coordinates: along-crest distance, signed cross-face position and crest phase. Query surface height, gradient, local water motion and break state from shared simulation/rendering parameters. Steering and carving must change the player's path relative to the advancing crest. Remaining on the face must require appropriate speed and positioning; leaving the face must produce recognizable loss of ride energy. Keep assisted catching and trimming available without changing the visual meaning of surfing.

Required recorded demonstrations:
1. From floating, paddle into a swell, visibly accelerate with it, pop up, and settle into trim.
2. Traverse an unbroken face laterally while the crest itself moves shoreward.
3. Drop toward the trough, bank through a bottom turn, climb the face and redirect down the line.
4. Approach the closing section, deliberately kick out, and resume paddling.
5. Lose the wave or enter whitewater and recover gently without a punishment screen.
6. Repeat on a mirrored break and with touch controls.

Use a world-space debug view and a wave-relative trajectory plot to diagnose each demonstration. A successful recorded sequence must show that the board banks into the turn, the surfer's pose reacts, the rail contact produces localized spray, and wave geometry and board motion remain synchronized. Holding a direction or boost key must not create indefinite powered travel across flat water. All six demonstrations are release gates, not claims to make before execution.

### C. Review scorecard

Grade each dimension from 0 (absent/broken), 1 (prototype), 2 (functional but visibly unfinished), 3 (coherent and polished), to 4 (exceptional within the chosen art direction). Record an evidence link and a concrete rationale per grade. Self-review is useful for defect discovery but is not equivalent to independent approval.

| Dimension | Evidence required |
|---|---|
| Ocean form and depth | Still images and moving footage show distinct swell, face, crest, trough, breaking section and convincing shallow/deep transitions. |
| Foam, spray and lighting | Matched captures show coherent world-space motion, localized interaction, controlled highlights and no distracting temporal artifacts. |
| Surfer and board | Close-up and normal-play footage show a recognizable human silhouette, purposeful animation, readable board orientation and credible contact. |
| Surf feel | Complete recorded ride, input trace and wave-relative trajectory demonstrate the six behaviors in section 11B. |
| Composition and palette | Same seed and framing across lighting states, desktop and mobile; deliberate value separation and consistent pixel treatment. |
| Procedural scenery | Matched captures across multiple seeds and boundaries; distinct shoreline silhouettes, natural clustering, no visible seams. |
| UX and cozy atmosphere | First-session walkthrough, HUD-off view, audio/comfort options and touch/keyboard navigation checks. |
| Runtime stability | Fresh remote checkout, passing automated checks, browser logs, performance captures and endurance results. |

The vertical slice cannot advance until the first five dimensions individually reach at least 3 in documented review, all six surf behaviors are demonstrated in the relevant build, and no critical or major defect remains. The full release additionally requires every dimension to reach at least 3 and every mandatory matrix entry to be tested or explicitly recorded as an agreed limitation. These thresholds are planning targets; do not fabricate scores or claim that they have been reached. A high average cannot hide a failed category.

### D. Iteration and evidence protocol

Every visual pass follows this loop: capture the current build → identify specific defects → prioritize the highest-impact three → implement focused changes → run tests → recapture identical views and inspect motion → document remaining issues → commit and verify remotely. Repeat only while there is demonstrable progress and a deliverable workspace. Prefer a few excellent improvements over dozens of superficial additions. Do not spend lengthy sessions generating unreviewed features or repeatedly checking a broken preview service.

Create `docs/qa/visual-register.md` at Stage 0 with columns for defect ID, severity, screenshot or clip, seed/tick, commit, reproduction, expected result, implementation change and verification. Store representative approved images and small clips in the repository or stable linked artifacts, with provenance. Use deterministic capture controls for seed, tick, camera and lighting. Keep QA evidence linked to the source revision rather than a mutable preview URL.

Stage 0 must also establish a reproducible local command set for install, development, test, production build and screenshot capture; add CI; verify the first implementation commit on the remote; and record the actual available browser and GPU testing capabilities. If live rendering cannot be inspected, stop at a source-verified implementation milestone and disclose the missing visual gate rather than labeling it polished.

### E. Scope control and delivery checkpoint

The next implementation is a single beautiful, playable break — not another broad feature-list prototype. No additional regions, collectibles, cosmetics or expansive settings until the surfing and visual gates are met. Keep the current prototype intact until a reviewable replacement exists. Work in a branch, with the first source commit and remote verification at scaffolding, followed by small verified milestones. Every handoff identifies the current remote SHA and distinguishes implemented, tested, visually reviewed and pending work. No unsupported completion claims.
